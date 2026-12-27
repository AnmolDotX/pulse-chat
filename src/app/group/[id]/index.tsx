import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { FlashList } from "@shopify/flash-list";
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import * as Sharing from "expo-sharing";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView } from "react-native-safe-area-context";
import { GroupMessageInfoSheet } from "@/components/GroupMessageInfoSheet";
import { TypingDotsBubble } from "@/components/TypingDotsBubble";
import { VoiceNoteBubble } from "@/components/VoiceNoteBubble";
import { useTypingEmitter } from "@/hooks/useTypingEmitter";
import { HapticsManager } from "@/core/haptics/HapticsManager";
import {
  formatBytes,
  formatSpeed,
  isAudioFile,
  isImageFile,
  parseFileMessageContent,
} from "@/core/networking/protocol/files";
import { useAppStore } from "@/core/state/appStore";
import { useConnectionStore } from "@/core/state/connectionStore";
import { useDiscoveryStore } from "@/core/state/discoveryStore";
import { useGroupStore } from "@/core/state/groupStore";
import { useTypingStore } from "@/core/state/typingStore";
import { GroupFileTransferService } from "@/core/sync/GroupFileTransferService";
import { GroupMessagingService } from "@/core/sync/GroupMessagingService";
import { GroupSyncCoordinator } from "@/core/sync/GroupSyncCoordinator";
import type {
  GroupFileAssetRecord,
  GroupMemberRecord,
  GroupMessageRecord,
  GroupReceiptSummary,
} from "@/core/types/models";
import { useTheme } from "@/theme/useTheme";

const EMPTY_MEMBERS: GroupMemberRecord[] = [];
const EMPTY_MESSAGES: GroupMessageRecord[] = [];
const EMPTY_RECEIPTS: Record<string, GroupReceiptSummary> = {};
const EMPTY_ASSETS: Record<string, GroupFileAssetRecord> = {};
const EMPTY_TYPING_MAP: Record<string, boolean> = {};
const keyExtractor = (item: GroupMessageRecord) => item.id;
const GROUP_COLLAPSE_WINDOW_MS = 120_000;

function formatClock(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatRecordingTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export default function GroupThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();

  const [draft, setDraft] = useState("");
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [selectedInfoMsg, setSelectedInfoMsg] =
    useState<GroupMessageRecord | null>(null);
  const [previewImage, setPreviewImage] = useState<{
    uri: string;
    name: string;
  } | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [startingRecording, setStartingRecording] = useState(false);

  const listRef = useRef<any>(null);
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(audioRecorder);
  const isRecording = recorderState.isRecording;
  const isRecordingRef = useRef(false);

  useEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);

  useEffect(() => {
    if (!isRecording) {
      setRecordingSec(0);
      return;
    }
    const timer = setInterval(() => setRecordingSec((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [isRecording]);

  useEffect(() => {
    return () => {
      if (isRecordingRef.current) {
        void audioRecorder.stop().catch(() => undefined);
      }
    };
  }, [audioRecorder]);

  const selfId = useAppStore((s) => s.profile?.id);
  const groupSummary = useGroupStore((s) =>
    s.groups.find((g) => g.group.id === id)
  );
  const members = useGroupStore((s) =>
    id ? (s.membersByGroup[id] ?? EMPTY_MEMBERS) : EMPTY_MEMBERS
  );
  const messages = useGroupStore((s) =>
    id ? (s.messagesByGroup[id] ?? EMPTY_MESSAGES) : EMPTY_MESSAGES
  );
  const receiptSummaries = useGroupStore((s) =>
    id ? (s.receiptSummaryByGroup[id] ?? EMPTY_RECEIPTS) : EMPTY_RECEIPTS
  );
  const assets = useGroupStore((s) =>
    id ? (s.assetsByGroup[id] ?? EMPTY_ASSETS) : EMPTY_ASSETS
  );
  const speedByFileId = useGroupStore((s) => s.speedByFileId);

  const setActiveGroupId = useGroupStore((s) => s.setActiveGroupId);
  const loadGroupDetail = useGroupStore((s) => s.loadGroupDetail);
  const refreshGroups = useGroupStore((s) => s.refreshGroups);

  const activeSessions = useConnectionStore((s) => s.activeSessions);
  const userIdToEndpoint = useConnectionStore((s) => s.userIdToEndpoint);
  const inRangePeerEndpoints = useDiscoveryStore((s) => s.inRangePeerEndpoints);
  const typingMap = useTypingStore((s) =>
    id ? (s.groupTyping[id] ?? EMPTY_TYPING_MAP) : EMPTY_TYPING_MAP
  );

  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      setActiveGroupId(id);
      void refreshGroups();
      void loadGroupDetail(id);
      void GroupMessagingService.markGroupRead(id);
      return () => {
        setActiveGroupId(null);
      };
    }, [id, loadGroupDetail, refreshGroups, setActiveGroupId])
  );

  useEffect(() => {
    if (!id || messages.length === 0) return;
    const timer = setTimeout(() => {
      listRef.current?.scrollToEnd?.({ animated: true });
    }, 80);
    return () => clearTimeout(timer);
  }, [id, messages.length]);

  const memberById = useMemo(
    () => new Map(members.map((m) => [m.userId, m])),
    [members]
  );

  const activeMembers = useMemo(
    () => members.filter((m) => m.state === "ACTIVE"),
    [members]
  );

  const nearbyCount = useMemo(() => {
    return activeMembers.filter((m) => {
      if (m.userId === selfId) return false;
      const ep = userIdToEndpoint[m.userId];
      const connected = Boolean(ep && activeSessions[ep]?.handshakeComplete);
      const inRange = Boolean(inRangePeerEndpoints[m.userId]);
      return connected || inRange;
    }).length;
  }, [
    activeMembers,
    selfId,
    userIdToEndpoint,
    activeSessions,
    inRangePeerEndpoints,
  ]);

  const hasKeyWarning = useMemo(
    () => activeMembers.some((m) => m.keyMismatchWarning),
    [activeMembers]
  );

  const group = groupSummary?.group;
  const isReadOnly =
    group?.localStatus === "LEFT" || group?.localStatus === "REMOVED";

  const typingLabel = useMemo(() => {
    const names = Object.keys(typingMap)
      .filter((uid) => uid !== selfId)
      .map((uid) => memberById.get(uid)?.displayName ?? "Someone");
    if (names.length === 0) return "";
    if (names.length === 1) return `${names[0]} is typing…`;
    if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`;
    return `${names.length} people are typing…`;
  }, [memberById, selfId, typingMap]);

  const { notifyTextChange, notifySent } = useTypingEmitter({
    targetId: id,
    isGroup: true,
    enabled: Boolean(id && !isReadOnly),
  });

  const handleSend = () => {
    if (!id || !draft.trim() || isReadOnly) return;
    const text = draft;
    setDraft("");
    notifySent();
    HapticsManager.light();
    void GroupMessagingService.sendGroupTextMessage(id, text);
  };

  const handleManualSync = () => {
    if (!id || syncing) return;
    setSyncing(true);
    void GroupSyncCoordinator.syncGroupWithConnectedPeers(id).finally(() => {
      setTimeout(() => setSyncing(false), 600);
    });
  };

  const handlePickGallery = async () => {
    setAttachMenuOpen(false);
    if (!id) return;
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          "Permission Needed",
          "Allow photo library access to share images."
        );
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.72,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      await GroupFileTransferService.sendGroupFile(id, {
        uri: asset.uri,
        name: asset.fileName ?? `photo_${Date.now()}.jpg`,
        mimeType: asset.mimeType ?? "image/jpeg",
      });
    } catch (error) {
      Alert.alert(
        "Gallery Error",
        error instanceof Error ? error.message : "Could not send photo."
      );
    }
  };

  const handleOpenCamera = async () => {
    setAttachMenuOpen(false);
    if (!id) return;
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        Alert.alert("Permission Needed", "Allow camera access to take a photo.");
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        quality: 0.72,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      await GroupFileTransferService.sendGroupFile(id, {
        uri: asset.uri,
        name: asset.fileName ?? `camera_${Date.now()}.jpg`,
        mimeType: asset.mimeType ?? "image/jpeg",
      });
    } catch (error) {
      Alert.alert(
        "Camera Error",
        error instanceof Error ? error.message : "Could not take photo."
      );
    }
  };

  const handlePickDocument = async () => {
    setAttachMenuOpen(false);
    if (!id) return;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: false,
        multiple: false,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      await GroupFileTransferService.sendGroupFile(id, {
        uri: asset.uri,
        name: asset.name ?? "file",
        mimeType: asset.mimeType ?? "application/octet-stream",
      });
    } catch (error) {
      Alert.alert(
        "File Error",
        error instanceof Error ? error.message : "Could not attach file."
      );
    }
  };

  const handleStartRecording = async () => {
    if (!id || startingRecording || isRecording) return;
    Keyboard.dismiss();
    setAttachMenuOpen(false);
    setStartingRecording(true);
    try {
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          "Permission Needed",
          "Allow microphone access to record voice notes."
        );
        return;
      }
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
      HapticsManager.medium();
    } catch (error) {
      Alert.alert(
        "Recording Error",
        error instanceof Error ? error.message : "Could not start recording."
      );
    } finally {
      setStartingRecording(false);
    }
  };

  const handleCancelRecording = async () => {
    HapticsManager.light();
    try {
      await audioRecorder.stop();
    } catch {
      // Ignore stop error on cancel
    }
    void setAudioModeAsync({
      allowsRecording: false,
      playsInSilentMode: true,
    }).catch(() => undefined);
    setRecordingSec(0);
  };

  const handleSendRecording = async () => {
    if (!id) return;
    const durationMs = recordingSec * 1000;
    try {
      await audioRecorder.stop();
      const recordedUri = audioRecorder.uri;
      void setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      }).catch(() => undefined);
      setRecordingSec(0);
      if (!recordedUri) {
        Alert.alert("Recording Error", "No audio file was captured.");
        return;
      }
      HapticsManager.success();
      await GroupFileTransferService.sendGroupFile(id, {
        uri: recordedUri,
        name: `voice_${Date.now()}.m4a`,
        mimeType: "audio/mp4",
        durationMs,
      });
    } catch (error) {
      Alert.alert(
        "Send Failed",
        error instanceof Error ? error.message : "Could not send voice note."
      );
    }
  };

  const handleDownloadAsset = (fileId: string) => {
    if (!id) return;
    void GroupFileTransferService.downloadGroupFile(id, fileId).catch(
      (error: unknown) => {
        Alert.alert(
          "Download Unavailable",
          error instanceof Error
            ? error.message
            : "Could not start download right now."
        );
      }
    );
  };

  const renderFileContent = (item: GroupMessageRecord, isOwn: boolean) => {
    const meta = parseFileMessageContent(item.content);
    const fileId = item.fileId ?? meta?.fileId;
    const asset = fileId ? assets[fileId] : undefined;
    const fileName = asset?.fileName ?? meta?.fileName ?? "Attachment";
    const mimeType = asset?.mimeType ?? meta?.mimeType ?? "application/octet-stream";
    const fileSize = asset?.fileSize ?? meta?.fileSize ?? 0;
    const isCompleted =
      asset?.localStatus === "COMPLETED" && Boolean(asset.localUri);
    const isDownloading = asset?.localStatus === "DOWNLOADING";
    const subColor = isOwn
      ? isDark
        ? "rgba(14,15,18,0.62)"
        : "rgba(255,255,255,0.72)"
      : colors.textSecondary;
    const fgColor = isOwn ? colors.accentText : colors.textPrimary;

    if (isCompleted && asset?.localUri) {
      if (isAudioFile(mimeType, fileName)) {
        return (
          <VoiceNoteBubble
            uri={asset.localUri}
            fileSize={fileSize}
            isOwn={isOwn}
            subColor={subColor}
          />
        );
      }
      if (isImageFile(mimeType, fileName)) {
        return (
          <Pressable
            onPress={() =>
              setPreviewImage({ uri: asset.localUri!, name: fileName })
            }
          >
            <Image
              source={{ uri: asset.localUri }}
              style={styles.mediaThumb}
              resizeMode="cover"
            />
          </Pressable>
        );
      }
      return (
        <Pressable
          onPress={() => {
            void Sharing.shareAsync(asset.localUri!).catch(() => undefined);
          }}
          style={styles.fileCardRow}
        >
          <View
            style={[
              styles.fileIconBox,
              {
                backgroundColor: isOwn
                  ? isDark
                    ? "rgba(14,15,18,0.12)"
                    : "rgba(255,255,255,0.18)"
                  : colors.surfaceMuted,
              },
            ]}
          >
            <Ionicons name="document-outline" size={18} color={fgColor} />
          </View>
          <View style={styles.fileMeta}>
            <Text
              style={[styles.fileName, { color: fgColor }]}
              numberOfLines={1}
            >
              {fileName}
            </Text>
            <Text style={[styles.fileSub, { color: subColor }]}>
              {formatBytes(fileSize)} · Tap to open
            </Text>
          </View>
        </Pressable>
      );
    }

    const totalChunks = asset?.totalChunks ?? 1;
    const doneChunks = asset?.transferredChunks ?? 0;
    const pct =
      totalChunks > 0 ? Math.min(100, Math.round((doneChunks / totalChunks) * 100)) : 0;
    const speed = fileId ? speedByFileId[fileId] ?? 0 : 0;

    return (
      <Pressable
        disabled={isDownloading || !fileId}
        onPress={() => {
          if (fileId) handleDownloadAsset(fileId);
        }}
        style={styles.fileCardRow}
      >
        <View
          style={[
            styles.fileIconBox,
            {
              backgroundColor: isOwn
                ? isDark
                  ? "rgba(14,15,18,0.12)"
                  : "rgba(255,255,255,0.18)"
                : colors.surfaceMuted,
            },
          ]}
        >
          <Ionicons
            name={
              isDownloading
                ? "hourglass-outline"
                : isAudioFile(mimeType, fileName)
                  ? "mic-outline"
                  : isImageFile(mimeType, fileName)
                    ? "image-outline"
                    : "arrow-down-outline"
            }
            size={18}
            color={fgColor}
          />
        </View>
        <View style={styles.fileMeta}>
          <Text
            style={[styles.fileName, { color: fgColor }]}
            numberOfLines={1}
          >
            {isAudioFile(mimeType, fileName) ? "Voice note" : fileName}
          </Text>
          <Text style={[styles.fileSub, { color: subColor }]}>
            {isDownloading
              ? `${pct}%${speed > 0 ? ` · ${formatSpeed(speed)}` : ""}`
              : asset?.localStatus === "FAILED"
                ? `${formatBytes(fileSize)} · Tap to retry`
                : `${formatBytes(fileSize)} · Tap to download`}
          </Text>
          {isDownloading ? (
            <View
              style={[
                styles.progressTrack,
                { backgroundColor: colors.surfaceMuted },
              ]}
            >
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${pct}%`,
                    backgroundColor: fgColor,
                  },
                ]}
              />
            </View>
          ) : null}
        </View>
      </Pressable>
    );
  };

  return (
    <SafeAreaView
      edges={["top", "bottom"]}
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      <StatusBar style={isDark ? "light" : "dark"} />

      {/* Header */}
      <View style={styles.header}>
          <Pressable
            onPress={() => router.back()}
            style={({ pressed }) => [
              styles.headerIconBtn,
              { backgroundColor: colors.surface },
              pressed ? styles.pressed : null,
            ]}
          >
            <Ionicons
              name="chevron-back"
              size={20}
              color={colors.textPrimary}
            />
          </Pressable>

          <Pressable
            onPress={() => {
              if (id) router.push(`/group/${id}/info`);
            }}
            style={styles.headerCenter}
          >
            <View
              style={[
                styles.headerAvatar,
                { backgroundColor: colors.surfaceMuted },
              ]}
            >
              <Text style={styles.headerEmoji}>
                {group?.avatarValue ?? "👥"}
              </Text>
            </View>
            <View style={styles.headerMeta}>
              <Text
                style={[styles.headerTitle, { color: colors.textPrimary }]}
                numberOfLines={1}
              >
                {group?.name ?? "Group"}
              </Text>
              <Text
                style={[
                  styles.headerSubtitle,
                  {
                    color: typingLabel
                      ? colors.accent
                      : nearbyCount > 0
                        ? colors.success
                        : colors.textSecondary,
                    fontWeight: typingLabel ? "600" : "400",
                  },
                ]}
                numberOfLines={1}
              >
                {typingLabel
                  ? typingLabel
                  : nearbyCount > 0
                    ? `${nearbyCount} of ${Math.max(0, activeMembers.length - 1)} nearby · Tap for info`
                    : `${activeMembers.length} members · Tap for info`}
              </Text>
            </View>
          </Pressable>

          <Pressable
            onPress={handleManualSync}
            style={({ pressed }) => [
              styles.headerIconBtn,
              { backgroundColor: colors.surface },
              pressed || syncing ? styles.pressed : null,
            ]}
          >
            <Ionicons
              name="sync-outline"
              size={18}
              color={syncing ? colors.textMuted : colors.textPrimary}
            />
          </Pressable>
        </View>

        {/* Status Banners */}
        {isReadOnly ? (
          <View
            style={[styles.banner, { backgroundColor: colors.surfaceMuted }]}
          >
            <Ionicons
              name="archive-outline"
              size={16}
              color={colors.textSecondary}
            />
            <Text style={[styles.bannerText, { color: colors.textSecondary }]}>
              You are no longer in this group. History is kept offline on this
              device.
            </Text>
          </View>
        ) : hasKeyWarning ? (
          <Pressable
            onPress={() => {
              if (id) router.push(`/group/${id}/info`);
            }}
            style={[styles.banner, { backgroundColor: colors.warningSoft }]}
          >
            <Ionicons name="warning" size={16} color={colors.warning} />
            <Text style={[styles.bannerText, { color: colors.warning }]}>
              A member's security key changed. Tap Group Info to review.
            </Text>
          </Pressable>
        ) : null}

        {/* Messages */}
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
        <View style={styles.listWrap}>
          <FlashList
            ref={listRef}
            data={messages}
            keyExtractor={keyExtractor}
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={
              <View style={styles.emptyWrap}>
                <Text
                  style={[styles.emptyTitle, { color: colors.textPrimary }]}
                >
                  Offline group ready
                </Text>
                <Text
                  style={[styles.emptySub, { color: colors.textSecondary }]}
                >
                  Messages, photos, and voice notes sync directly to nearby
                  members and catch up automatically when friends return.
                </Text>
              </View>
            }
            ListFooterComponent={
              typingLabel ? <TypingDotsBubble label={typingLabel} /> : null
            }
            renderItem={({ item, index }) => {
              if (item.messageType === "system") {
                return (
                  <View style={styles.systemWrap}>
                    <View
                      style={[
                        styles.systemPill,
                        { backgroundColor: colors.surfaceMuted },
                      ]}
                    >
                      <Text
                        style={[
                          styles.systemText,
                          { color: colors.textSecondary },
                        ]}
                      >
                        {item.content}
                      </Text>
                    </View>
                  </View>
                );
              }

              const isOwn = item.senderId === selfId;
              const prev = index > 0 ? messages[index - 1] : null;
              const isGrouped =
                Boolean(prev) &&
                prev!.messageType !== "system" &&
                prev!.senderId === item.senderId &&
                Math.abs(item.createdAt - prev!.createdAt) <
                  GROUP_COLLAPSE_WINDOW_MS;

              const sender = memberById.get(item.senderId);
              const summary = receiptSummaries[item.id];
              const total = summary?.totalRecipients ?? 0;
              const delivered = summary?.deliveredCount ?? 0;
              const read = summary?.readCount ?? 0;
              const allRead = total > 0 && read >= total;

              return (
                <View
                  style={[
                    styles.msgRow,
                    isOwn ? styles.msgRowOwn : styles.msgRowPeer,
                    isGrouped ? styles.msgRowTight : styles.msgRowSpaced,
                  ]}
                >
                  {!isOwn ? (
                    <View style={styles.avatarSlot}>
                      {!isGrouped ? (
                        <View
                          style={[
                            styles.senderAvatar,
                            { backgroundColor: colors.surfaceMuted },
                          ]}
                        >
                          <Text style={styles.senderEmoji}>
                            {sender?.avatarValue ?? "👤"}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  ) : null}

                  <Pressable
                    onLongPress={() => setSelectedInfoMsg(item)}
                    style={[
                      styles.bubble,
                      isOwn
                        ? { backgroundColor: colors.accent }
                        : { backgroundColor: colors.surface },
                    ]}
                  >
                    {!isOwn && !isGrouped ? (
                      <Text
                        style={[
                          styles.senderName,
                          { color: colors.textSecondary },
                        ]}
                      >
                        {sender?.displayName ?? "Member"}
                      </Text>
                    ) : null}

                    {item.messageType === "file" ? (
                      renderFileContent(item, isOwn)
                    ) : (
                      <Text
                        style={[
                          styles.bubbleText,
                          {
                            color: isOwn
                              ? colors.accentText
                              : colors.textPrimary,
                          },
                        ]}
                      >
                        {item.content ?? ""}
                      </Text>
                    )}

                    <View style={styles.bubbleMeta}>
                      <Text
                        style={[
                          styles.bubbleTime,
                          {
                            color: isOwn
                              ? isDark
                                ? "rgba(14,15,18,0.58)"
                                : "rgba(255,255,255,0.68)"
                              : colors.textMuted,
                          },
                        ]}
                      >
                        {formatClock(item.createdAt)}
                      </Text>
                      {isOwn ? (
                        <View style={styles.tickGroup}>
                          <Ionicons
                            name={
                              delivered > 0 || allRead
                                ? "checkmark-done"
                                : "checkmark"
                            }
                            size={13}
                            color={
                              allRead
                                ? isDark
                                  ? "#2563EB"
                                  : "#60A5FA"
                                : isDark
                                  ? "rgba(14,15,18,0.58)"
                                  : "rgba(255,255,255,0.68)"
                            }
                          />
                          {total > 1 && delivered > 0 && delivered < total ? (
                            <Text
                              style={[
                                styles.tickCount,
                                {
                                  color: isDark
                                    ? "rgba(14,15,18,0.58)"
                                    : "rgba(255,255,255,0.68)",
                                },
                              ]}
                            >
                              {delivered}/{total}
                            </Text>
                          ) : null}
                        </View>
                      ) : null}
                    </View>
                  </Pressable>
                </View>
              );
            }}
          />
        </View>

        {/* Composer / Recording Bar */}
        {!isReadOnly ? (
          isRecording ? (
            <View style={styles.composerBar}>
              <Pressable
                onPress={() => void handleCancelRecording()}
                style={[
                  styles.roundBtn,
                  { backgroundColor: colors.dangerSoft },
                ]}
              >
                <Ionicons name="trash-outline" size={18} color={colors.danger} />
              </Pressable>
              <View
                style={[
                  styles.recordingPill,
                  { backgroundColor: colors.surface },
                ]}
              >
                <View
                  style={[styles.recDot, { backgroundColor: colors.danger }]}
                />
                <Text
                  style={[styles.recTimer, { color: colors.textPrimary }]}
                >
                  {formatRecordingTimer(recordingSec)}
                </Text>
                <Text
                  style={[styles.recHint, { color: colors.textMuted }]}
                >
                  Recording voice note…
                </Text>
              </View>
              <Pressable
                onPress={() => void handleSendRecording()}
                style={[styles.roundBtn, { backgroundColor: colors.accent }]}
              >
                <Ionicons
                  name="arrow-up"
                  size={19}
                  color={colors.accentText}
                />
              </Pressable>
            </View>
          ) : (
            <View style={styles.composerBar}>
              <Pressable
                onPress={() => {
                  Keyboard.dismiss();
                  setAttachMenuOpen((v) => !v);
                }}
                style={[
                  styles.roundBtn,
                  {
                    backgroundColor: attachMenuOpen
                      ? colors.accent
                      : colors.surface,
                  },
                ]}
              >
                <Ionicons
                  name={attachMenuOpen ? "close" : "add"}
                  size={20}
                  color={
                    attachMenuOpen ? colors.accentText : colors.textPrimary
                  }
                />
              </Pressable>
              <View
                style={[
                  styles.composerInputWrap,
                  { backgroundColor: colors.surface },
                ]}
              >
                <TextInput
                  style={[styles.composerInput, { color: colors.textPrimary }]}
                  value={draft}
                  onChangeText={(text) => {
                    setDraft(text);
                    notifyTextChange(text);
                  }}
                  onFocus={() => {
                    setAttachMenuOpen(false);
                    setTimeout(() => {
                      listRef.current?.scrollToEnd?.({ animated: true });
                    }, 100);
                  }}
                  placeholder="Message group offline…"
                  placeholderTextColor={colors.textMuted}
                  multiline
                  maxLength={8000}
                />
              </View>
              {draft.trim().length > 0 ? (
                <Pressable
                  onPress={handleSend}
                  style={({ pressed }) => [
                    styles.roundBtn,
                    { backgroundColor: colors.accent },
                    pressed ? styles.pressed : null,
                  ]}
                >
                  <Ionicons
                    name="arrow-up"
                    size={19}
                    color={colors.accentText}
                  />
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => void handleStartRecording()}
                  style={({ pressed }) => [
                    styles.roundBtn,
                    { backgroundColor: colors.accent },
                    pressed ? styles.pressed : null,
                  ]}
                >
                  <Ionicons
                    name="mic-outline"
                    size={19}
                    color={colors.accentText}
                  />
                </Pressable>
              )}
            </View>
          )
        ) : null}

        {/* Attachment Tray (below composer, WhatsApp-style) */}
        {!isReadOnly && attachMenuOpen ? (
          <View
            style={[styles.attachTray, { backgroundColor: colors.surface }]}
          >
            <Pressable
              onPress={() => void handlePickGallery()}
              style={styles.attachOption}
            >
              <View
                style={[
                  styles.attachIcon,
                  { backgroundColor: colors.surfaceMuted },
                ]}
              >
                <Ionicons
                  name="images-outline"
                  size={20}
                  color={colors.textPrimary}
                />
              </View>
              <Text
                style={[styles.attachLabel, { color: colors.textSecondary }]}
              >
                Gallery
              </Text>
            </Pressable>

            <Pressable
              onPress={() => void handleOpenCamera()}
              style={styles.attachOption}
            >
              <View
                style={[
                  styles.attachIcon,
                  { backgroundColor: colors.surfaceMuted },
                ]}
              >
                <Ionicons
                  name="camera-outline"
                  size={20}
                  color={colors.textPrimary}
                />
              </View>
              <Text
                style={[styles.attachLabel, { color: colors.textSecondary }]}
              >
                Camera
              </Text>
            </Pressable>

            <Pressable
              onPress={() => void handlePickDocument()}
              style={styles.attachOption}
            >
              <View
                style={[
                  styles.attachIcon,
                  { backgroundColor: colors.surfaceMuted },
                ]}
              >
                <Ionicons
                  name="document-outline"
                  size={20}
                  color={colors.textPrimary}
                />
              </View>
              <Text
                style={[styles.attachLabel, { color: colors.textSecondary }]}
              >
                File
              </Text>
            </Pressable>
          </View>
        ) : null}
      </KeyboardAvoidingView>

      <GroupMessageInfoSheet
        message={selectedInfoMsg}
        members={members}
        onClose={() => setSelectedInfoMsg(null)}
      />

      {/* Tap-outside-to-close fullscreen image lightbox */}
      <Modal
        visible={Boolean(previewImage)}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewImage(null)}
      >
        <Pressable
          style={styles.lightboxBackdrop}
          onPress={() => setPreviewImage(null)}
        >
          {previewImage ? (
            <Image
              source={{ uri: previewImage.uri }}
              style={{
                width: windowWidth - 28,
                height: windowHeight * 0.72,
                borderRadius: 18,
              }}
              resizeMode="contain"
            />
          ) : null}
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  flex: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 10,
    gap: 10,
  },
  headerIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  headerCenter: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  headerAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  headerEmoji: { fontSize: 19 },
  headerMeta: { flex: 1, gap: 1 },
  headerTitle: { fontSize: 16, fontWeight: "800" },
  headerSubtitle: { fontSize: 12 },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 14,
    marginBottom: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
  },
  bannerText: { flex: 1, fontSize: 12, fontWeight: "600", lineHeight: 17 },
  listWrap: { flex: 1 },
  listContent: { paddingHorizontal: 14, paddingTop: 8, paddingBottom: 14 },
  emptyWrap: {
    paddingTop: 64,
    paddingHorizontal: 28,
    alignItems: "center",
    gap: 6,
  },
  emptyTitle: { fontSize: 16, fontWeight: "700" },
  emptySub: { fontSize: 13, lineHeight: 19, textAlign: "center" },
  systemWrap: { alignItems: "center", marginVertical: 8 },
  systemPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  systemText: { fontSize: 12, fontWeight: "600" },
  msgRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  msgRowOwn: { justifyContent: "flex-end" },
  msgRowPeer: { justifyContent: "flex-start" },
  msgRowSpaced: { marginTop: 10 },
  msgRowTight: { marginTop: 3 },
  avatarSlot: { width: 28, alignItems: "center" },
  senderAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  senderEmoji: { fontSize: 14 },
  bubble: {
    maxWidth: "78%",
    borderRadius: 18,
    paddingHorizontal: 13,
    paddingVertical: 9,
    gap: 3,
  },
  senderName: { fontSize: 11, fontWeight: "700", marginBottom: 1 },
  bubbleText: { fontSize: 15, lineHeight: 20 },
  bubbleMeta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 4,
    marginTop: 1,
  },
  bubbleTime: { fontSize: 10, fontVariant: ["tabular-nums"] },
  tickGroup: { flexDirection: "row", alignItems: "center", gap: 2 },
  tickCount: { fontSize: 10, fontVariant: ["tabular-nums"] },
  mediaThumb: { width: 210, height: 180, borderRadius: 12 },
  fileCardRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minWidth: 196,
  },
  fileIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  fileMeta: { flex: 1, gap: 3 },
  fileName: { fontSize: 13.5, fontWeight: "700" },
  fileSub: { fontSize: 11.5, fontVariant: ["tabular-nums"] },
  progressTrack: { height: 4, borderRadius: 2, overflow: "hidden", marginTop: 2 },
  progressFill: { height: "100%", borderRadius: 2 },
  attachTray: {
    flexDirection: "row",
    justifyContent: "space-around",
    marginHorizontal: 12,
    marginBottom: 8,
    paddingVertical: 14,
    borderRadius: 20,
  },
  attachOption: { alignItems: "center", gap: 6 },
  attachIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  attachLabel: { fontSize: 12, fontWeight: "600" },
  composerBar: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 10,
    gap: 8,
  },
  roundBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  composerInputWrap: {
    flex: 1,
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 10,
    minHeight: 44,
    maxHeight: 120,
    justifyContent: "center",
  },
  composerInput: { fontSize: 15, paddingVertical: 0 },
  recordingPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 24,
    paddingHorizontal: 16,
    height: 44,
  },
  recDot: { width: 8, height: 8, borderRadius: 4 },
  recTimer: { fontSize: 14, fontWeight: "700", fontVariant: ["tabular-nums"] },
  recHint: { fontSize: 13 },
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.88)",
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: 0.78 },
});
