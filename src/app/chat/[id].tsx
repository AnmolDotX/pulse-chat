import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentRef,
} from "react";
import {
  Alert,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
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
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { TypingDotsBubble } from "@/components/TypingDotsBubble";
import { VoiceNoteBubble } from "@/components/VoiceNoteBubble";
import { useTypingEmitter } from "@/hooks/useTypingEmitter";
import { HapticsManager } from "@/core/haptics/HapticsManager";
import { NetworkingCoordinator } from "@/core/networking/NetworkingCoordinator";
import {
  formatBytes,
  formatSpeed,
  isAudioFile,
  isImageFile,
  parseFileMessageContent,
} from "@/core/networking/protocol/files";
import { useAppStore } from "@/core/state/appStore";
import { useChatStore } from "@/core/state/chatStore";
import { useConnectionStore } from "@/core/state/connectionStore";
import { useDiscoveryStore } from "@/core/state/discoveryStore";
import { useTransferStore } from "@/core/state/transferStore";
import { useTypingStore } from "@/core/state/typingStore";
import { FileTransferService } from "@/core/sync/FileTransferService";
import { MessagingService } from "@/core/sync/MessagingService";
import type { MessageRecord } from "@/core/types/models";
import { useTheme } from "@/theme/useTheme";
import { isEmojiOnlyMessage } from "@/utils/emoji";

const EMPTY_MESSAGES: MessageRecord[] = [];
const keyExtractor = (item: MessageRecord) => item.id;
const GROUP_COLLAPSE_WINDOW_MS = 120_000;

function formatMessageTime(timestamp: number): string {
  const date = new Date(timestamp);
  return date
    .toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    .toLowerCase();
}

function isDarkHex(hex: string): boolean {
  const clean = hex.replace("#", "");
  if (clean.length < 6) return false;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return false;
  return 0.299 * r + 0.587 * g + 0.114 * b < 128;
}

function formatRecordingTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export default function ChatThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const listRef = useRef<ComponentRef<typeof FlashList<MessageRecord>>>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [contactPickerOpen, setContactPickerOpen] = useState(false);
  const [previewImage, setPreviewImage] = useState<{
    uri: string;
    name: string;
    mimeType: string;
  } | null>(null);
  const [recordingSec, setRecordingSec] = useState(0);
  const [startingRecording, setStartingRecording] = useState(false);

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
    const timer = setInterval(() => {
      setRecordingSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isRecording]);

  useEffect(() => {
    return () => {
      if (isRecordingRef.current) {
        void audioRecorder.stop().catch(() => undefined);
      }
    };
  }, [audioRecorder]);

  const profile = useAppStore((s) => s.profile);
  const selfId = profile?.id;
  const trustedPeers = useConnectionStore((s) => s.trustedPeers);
  const peer = trustedPeers.find((p) => p.id === id);
  const activeEndpointId = useConnectionStore((s) =>
    id ? s.userIdToEndpoint[id] : undefined
  );
  const activeSession = useConnectionStore((s) =>
    activeEndpointId ? s.activeSessions[activeEndpointId] : undefined
  );
  const inRangeEndpointId = useDiscoveryStore((s) =>
    id ? s.inRangePeerEndpoints[id] : undefined
  );
  const outgoingRequestEndpointId = useConnectionStore(
    (s) => s.outgoingRequestEndpointId
  );
  const isReconnecting =
    Boolean(inRangeEndpointId) &&
    outgoingRequestEndpointId === inRangeEndpointId;

  const messages = useChatStore((s) =>
    id ? (s.messagesByPeer[id] ?? EMPTY_MESSAGES) : EMPTY_MESSAGES
  );
  const loadMessagesForPeer = useChatStore((s) => s.loadMessagesForPeer);
  const setActivePeerId = useChatStore((s) => s.setActivePeerId);
  const files = useTransferStore((s) => s.files);
  const speedBytesPerSec = useTransferStore((s) => s.speedBytesPerSec);
  const refreshTransfers = useTransferStore((s) => s.refreshTransfers);

  const isConnected = Boolean(activeSession?.handshakeComplete);
  const isInRange = Boolean(inRangeEndpointId);
  const isPeerTyping = useTypingStore((s) =>
    id ? Boolean(s.directTyping[id]) : false
  );
  const showPeerTyping = isConnected && isPeerTyping;

  const { notifyTextChange, notifySent } = useTypingEmitter({
    targetId: id,
    isGroup: false,
    enabled: Boolean(id && isConnected),
  });

  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      setActivePeerId(id);
      void loadMessagesForPeer(id).then(() =>
        MessagingService.markConversationRead(id)
      );
      void refreshTransfers();
      return () => {
        setActivePeerId(null);
      };
    }, [id, loadMessagesForPeer, refreshTransfers, setActivePeerId])
  );

  useEffect(() => {
    if (messages.length > 0) {
      const timer = setTimeout(() => {
        listRef.current?.scrollToEnd({ animated: true });
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [messages.length]);

  const handleSend = async () => {
    if (!id || !draft.trim() || sending) return;
    const text = draft;
    setDraft("");
    notifySent();
    HapticsManager.light();
    setSending(true);
    try {
      await MessagingService.sendTextMessage(id, text);
    } catch (error) {
      setDraft(text);
      Alert.alert(
        "Send Failed",
        error instanceof Error ? error.message : "Could not save message."
      );
    } finally {
      setSending(false);
    }
  };

  const handlePickGallery = async () => {
    setAttachMenuOpen(false);
    if (!id) return;
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert("Permission Needed", "Allow photo library access to pick images.");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.72,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const fileName =
        asset.fileName ?? `photo_${Date.now()}.jpg`;
      await FileTransferService.sendFileToPeer(id, {
        uri: asset.uri,
        name: fileName,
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
      const fileName =
        asset.fileName ?? `camera_${Date.now()}.jpg`;
      await FileTransferService.sendFileToPeer(id, {
        uri: asset.uri,
        name: fileName,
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
      await FileTransferService.sendFileToPeer(id, {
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

  const handleShareContactCard = async (
    contactName: string,
    contactEmoji: string,
    contactId: string
  ) => {
    setContactPickerOpen(false);
    if (!id) return;
    const shortId = contactId.slice(0, 8).toUpperCase();
    try {
      await MessagingService.sendTextMessage(
        id,
        `Contact: ${contactEmoji} ${contactName} (Pulse ID: ${shortId})`
      );
    } catch (error) {
      Alert.alert(
        "Send Failed",
        error instanceof Error ? error.message : "Could not share contact."
      );
    }
  };

  const handleDeleteMessage = (msg: MessageRecord) => {
    if (!id) return;
    Alert.alert("Delete Message", "Remove this message from your device?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => void MessagingService.deleteMessage(id, msg.id),
      },
    ]);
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
      // Ignore stop errors when discarding
    }
    void setAudioModeAsync({
      allowsRecording: false,
      playsInSilentMode: true,
    }).catch(() => undefined);
    setRecordingSec(0);
  };

  const handleSendRecording = async () => {
    if (!id) return;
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
      await FileTransferService.sendFileToPeer(id, {
        uri: recordedUri,
        name: `voice_${Date.now()}.m4a`,
        mimeType: "audio/mp4",
      });
    } catch (error) {
      Alert.alert(
        "Send Failed",
        error instanceof Error ? error.message : "Could not send voice note."
      );
    }
  };

  const readColor = isDark ? "#2563EB" : "#38BDF8";
  const canSend = draft.trim().length > 0 && !sending;

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      <StatusBar style={isDark ? "light" : "dark"} />

      {/* Header */}
      <View style={[styles.header, { backgroundColor: colors.surface }]}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={10}
          style={({ pressed }) => [
            styles.backBtn,
            pressed ? styles.pressed : null,
          ]}
        >
          <Ionicons name="chevron-back" size={22} color={colors.textPrimary} />
        </Pressable>

        <Pressable
          onPress={() => (id ? router.push(`/peer/${id}`) : undefined)}
          style={({ pressed }) => [
            styles.headerIdentity,
            pressed ? styles.pressed : null,
          ]}
        >
          <View
            style={[styles.headerAvatar, { backgroundColor: colors.accentSoft }]}
          >
            <Text style={styles.headerEmoji}>{peer?.avatarValue ?? "🦊"}</Text>
          </View>
          <View style={styles.headerMeta}>
            <Text
              style={[styles.headerName, { color: colors.textPrimary }]}
              numberOfLines={1}
            >
              {peer?.displayName ?? "Pulse Peer"}
            </Text>
            <Text
              style={[
                styles.headerStatus,
                {
                  color: showPeerTyping
                    ? colors.accent
                    : isConnected || isInRange
                      ? colors.success
                      : colors.textSecondary,
                  fontWeight: showPeerTyping ? "600" : "500",
                },
              ]}
            >
              {showPeerTyping
                ? "typing…"
                : isConnected
                  ? "Connected"
                  : isInRange
                    ? "In range"
                    : "Offline"}
            </Text>
          </View>
        </Pressable>

        {!isConnected && isInRange && inRangeEndpointId ? (
          <Pressable
            onPress={() => {
              if (isReconnecting) return;
              void NetworkingCoordinator.requestConnection(inRangeEndpointId).catch(
                (error: unknown) => {
                  Alert.alert(
                    "Reconnect Failed",
                    error instanceof Error
                      ? error.message
                      : "Could not reconnect. Make sure the peer is nearby."
                  );
                }
              );
            }}
            disabled={isReconnecting}
            style={[
              styles.reconnectChip,
              {
                backgroundColor: colors.accentSoft,
                borderColor: isDark
                  ? "rgba(255, 255, 255, 0.14)"
                  : "rgba(17, 18, 20, 0.12)",
              },
              isReconnecting ? styles.pressed : null,
            ]}
          >
            <Text style={[styles.reconnectText, { color: colors.accent }]}>
              {isReconnecting ? "Reconnecting…" : "Reconnect"}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {!isConnected ? (
        <View
          style={[
            styles.offlineBanner,
            { backgroundColor: colors.surfaceMuted },
          ]}
        >
          <Ionicons
            name="cloud-offline-outline"
            size={14}
            color={colors.textSecondary}
          />
          <Text
            style={[styles.offlineBannerText, { color: colors.textSecondary }]}
          >
            Offline — messages stay queued and sync when you reconnect.
          </Text>
        </View>
      ) : null}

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
                  style={[styles.emptyText, { color: colors.textSecondary }]}
                >
                  Say hello or tap + to share photos and files directly offline.
                </Text>
              </View>
            }
            ListFooterComponent={showPeerTyping ? <TypingDotsBubble /> : null}
            renderItem={({ item, index }) => {
              const isOwn = item.senderId === selfId;
              const prev = index > 0 ? messages[index - 1] : null;
              const isGrouped =
                Boolean(prev) &&
                prev!.senderId === item.senderId &&
                Math.abs(item.createdAt - prev!.createdAt) <
                  GROUP_COLLAPSE_WINDOW_MS;

              const fileMeta =
                item.messageType === "file"
                  ? parseFileMessageContent(item.content)
                  : null;
              const fileRecord = fileMeta
                ? files.find((f) => f.id === fileMeta.fileId)
                : undefined;

              const isImg = fileMeta
                ? isImageFile(fileMeta.mimeType, fileMeta.fileName)
                : false;
              const isAudio = fileMeta
                ? isAudioFile(fileMeta.mimeType, fileMeta.fileName)
                : false;
              const hasLocalImage =
                isImg &&
                Boolean(fileRecord?.localUri) &&
                (fileRecord?.direction === "OUTGOING" ||
                  fileRecord?.transferStatus === "COMPLETED");
              const hasLocalAudio =
                isAudio &&
                Boolean(fileRecord?.localUri) &&
                (fileRecord?.direction === "OUTGOING" ||
                  fileRecord?.transferStatus === "COMPLETED");
              const isEmojiOnly =
                !fileMeta && isEmojiOnlyMessage(item.content);

              const isIncomingOffer =
                fileRecord?.direction === "INCOMING" &&
                fileRecord?.transferStatus === "QUEUED";
              const isTransferring =
                fileRecord?.transferStatus === "TRANSFERRING" ||
                fileRecord?.transferStatus === "PAUSED";
              const isPaused = fileRecord?.transferStatus === "PAUSED";
              const progressPct =
                fileRecord && fileRecord.totalChunks > 0
                  ? Math.min(
                      100,
                      Math.round(
                        (fileRecord.transferredChunks /
                          fileRecord.totalChunks) *
                          100
                      )
                    )
                  : 0;
              const bps = fileRecord
                ? (speedBytesPerSec[fileRecord.id] ?? 0)
                : 0;

              const onCardPress = () => {
                if (!fileRecord?.localUri) return;
                if (
                  fileRecord.direction === "INCOMING" &&
                  fileRecord.transferStatus !== "COMPLETED"
                ) {
                  return;
                }
                if (isImg) {
                  setPreviewImage({
                    uri: fileRecord.localUri,
                    name: fileRecord.fileName,
                    mimeType: fileRecord.mimeType,
                  });
                } else {
                  void Sharing.shareAsync(fileRecord.localUri, {
                    mimeType: fileRecord.mimeType,
                    dialogTitle: fileRecord.fileName,
                  }).catch(() => undefined);
                }
              };

              const darkTextOnOwn = isOwn && isDarkHex(colors.accentText);
              const subColor = isOwn
                ? darkTextOnOwn
                  ? "rgba(14,15,18,0.62)"
                  : "rgba(255,255,255,0.72)"
                : colors.textSecondary;
              const ownIconBg = darkTextOnOwn
                ? "rgba(0,0,0,0.09)"
                : "rgba(255,255,255,0.18)";
              const ownTrackBg = darkTextOnOwn
                ? "rgba(0,0,0,0.14)"
                : "rgba(255,255,255,0.22)";
              const timeText = formatMessageTime(item.createdAt);

              const renderStatusTick = (overrideColor?: string) => {
                if (!isOwn) return null;
                const neutral = overrideColor ?? subColor;
                if (item.status === "PENDING") {
                  return <Ionicons name="checkmark" size={13} color={neutral} />;
                }
                if (item.status === "DELIVERED") {
                  return (
                    <Ionicons name="checkmark-done" size={13} color={neutral} />
                  );
                }
                if (item.status === "READ") {
                  return (
                    <Ionicons
                      name="checkmark-done"
                      size={13}
                      color={overrideColor ? "#60A5FA" : readColor}
                    />
                  );
                }
                return (
                  <Ionicons name="alert-circle" size={13} color="#EF4444" />
                );
              };

              const imageStatusLabel =
                fileRecord?.transferStatus === "QUEUED" &&
                fileRecord.direction === "OUTGOING"
                  ? "Waiting…"
                  : fileRecord?.transferStatus === "CANCELLED"
                    ? "Declined"
                    : fileRecord?.transferStatus === "FAILED"
                      ? "Failed"
                      : null;

              const timeMetaNode = (
                <View style={styles.inlineMeta}>
                  <Text style={[styles.bubbleTime, { color: subColor }]}>
                    {timeText}
                  </Text>
                  {renderStatusTick()}
                </View>
              );

              return (
                <View
                  style={[
                    styles.bubbleRow,
                    isOwn ? styles.bubbleRowOwn : styles.bubbleRowPeer,
                    isGrouped ? styles.bubbleRowTight : styles.bubbleRowSpaced,
                  ]}
                >
                  <Pressable
                    onPress={fileMeta ? onCardPress : undefined}
                    onLongPress={() => handleDeleteMessage(item)}
                    style={[
                      isEmojiOnly
                        ? styles.emojiBubble
                        : [
                            styles.bubble,
                            hasLocalImage ? styles.imageBubble : null,
                            fileMeta && !hasLocalImage && !hasLocalAudio
                              ? styles.fileBubble
                              : null,
                            hasLocalAudio ? styles.voiceBubble : null,
                            isOwn
                              ? [
                                  !isGrouped ? styles.bubbleOwn : null,
                                  !hasLocalImage
                                    ? { backgroundColor: colors.accent }
                                    : null,
                                ]
                              : [
                                  !isGrouped ? styles.bubblePeer : null,
                                  !hasLocalImage
                                    ? { backgroundColor: colors.surface }
                                    : null,
                                ],
                          ],
                    ]}
                  >
                    {fileMeta ? (
                      hasLocalImage && fileRecord ? (
                        <View style={styles.imageWrap}>
                          <Image
                            source={{ uri: fileRecord.localUri }}
                            style={styles.inlineImage}
                            resizeMode="cover"
                          />
                          {isTransferring ? (
                            <View style={styles.imageProgressScrim}>
                              <View style={styles.imageProgressTrack}>
                                <View
                                  style={[
                                    styles.progressFill,
                                    {
                                      width: `${progressPct}%`,
                                      backgroundColor: "#FFFFFF",
                                    },
                                  ]}
                                />
                              </View>
                            </View>
                          ) : null}
                          {imageStatusLabel ? (
                            <View style={styles.imageStatusPill}>
                              <Text style={styles.imageOverlayText}>
                                {imageStatusLabel}
                              </Text>
                            </View>
                          ) : null}
                          <View style={styles.imageTimePill}>
                            <Text style={styles.imageOverlayTime}>
                              {timeText}
                            </Text>
                            {renderStatusTick("rgba(255,255,255,0.92)")}
                          </View>
                        </View>
                      ) : hasLocalAudio && fileRecord ? (
                        <VoiceNoteBubble
                          uri={fileRecord.localUri}
                          fileSize={fileMeta.fileSize}
                          isOwn={isOwn}
                          subColor={subColor}
                          trailingMeta={timeMetaNode}
                          statusLabel={
                            fileRecord.transferStatus === "QUEUED" &&
                            fileRecord.direction === "OUTGOING"
                              ? "Waiting"
                              : fileRecord.transferStatus === "CANCELLED"
                                ? "Declined"
                                : fileRecord.transferStatus === "FAILED"
                                  ? "Failed"
                                  : undefined
                          }
                        />
                      ) : (
                        <View style={styles.fileCard}>
                          <View style={styles.fileHeaderRow}>
                            <View
                              style={[
                                styles.fileIconBox,
                                {
                                  backgroundColor: isOwn
                                    ? ownIconBg
                                    : colors.surfaceMuted,
                                },
                              ]}
                            >
                              <Ionicons
                                name={
                                  isImg
                                    ? "image-outline"
                                    : isAudio
                                      ? "mic-outline"
                                      : "document-outline"
                                }
                                size={18}
                                color={
                                  isOwn ? colors.accentText : colors.textPrimary
                                }
                              />
                            </View>
                            <View style={styles.fileInfo}>
                              <Text
                                style={[
                                  styles.fileName,
                                  {
                                    color: isOwn
                                      ? colors.accentText
                                      : colors.textPrimary,
                                  },
                                ]}
                                numberOfLines={1}
                                ellipsizeMode="middle"
                              >
                                {isAudio ? "Voice note" : fileMeta.fileName}
                              </Text>
                              <Text
                                style={[
                                  styles.fileMetaText,
                                  { color: subColor },
                                ]}
                                numberOfLines={1}
                              >
                                {isImg ? "Photo · " : ""}
                                {formatBytes(fileMeta.fileSize)}
                                {fileRecord?.transferStatus === "COMPLETED"
                                  ? " · Tap to open"
                                  : fileRecord?.transferStatus === "CANCELLED"
                                    ? " · Declined"
                                    : fileRecord?.transferStatus === "FAILED"
                                      ? " · Failed"
                                      : fileRecord?.transferStatus ===
                                            "QUEUED" &&
                                          fileRecord.direction === "OUTGOING"
                                        ? " · Waiting"
                                        : ""}
                              </Text>
                            </View>
                          </View>

                          {isIncomingOffer && fileRecord ? (
                            <View style={styles.offerActions}>
                              <Pressable
                                onPress={() =>
                                  void FileTransferService.declineIncomingOffer(
                                    fileRecord.id
                                  )
                                }
                                style={({ pressed }) => [
                                  styles.offerBtn,
                                  { backgroundColor: colors.surfaceMuted },
                                  pressed ? styles.pressed : null,
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.offerBtnText,
                                    { color: colors.textPrimary },
                                  ]}
                                >
                                  Decline
                                </Text>
                              </Pressable>
                              <Pressable
                                onPress={() =>
                                  void FileTransferService.acceptIncomingOffer(
                                    fileRecord.id
                                  )
                                }
                                style={({ pressed }) => [
                                  styles.offerBtn,
                                  { backgroundColor: colors.accent },
                                  pressed ? styles.pressed : null,
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.offerBtnText,
                                    { color: colors.accentText },
                                  ]}
                                >
                                  Accept
                                </Text>
                              </Pressable>
                            </View>
                          ) : null}

                          {isTransferring && fileRecord ? (
                            <View style={styles.progressSection}>
                              <View
                                style={[
                                  styles.progressTrack,
                                  {
                                    backgroundColor: isOwn
                                      ? ownTrackBg
                                      : colors.surfaceMuted,
                                  },
                                ]}
                              >
                                <View
                                  style={[
                                    styles.progressFill,
                                    {
                                      width: `${progressPct}%`,
                                      backgroundColor: isOwn
                                        ? colors.accentText
                                        : colors.accent,
                                    },
                                  ]}
                                />
                              </View>
                              <View style={styles.progressMetaRow}>
                                <Text
                                  style={[
                                    styles.fileMetaText,
                                    { color: subColor },
                                  ]}
                                >
                                  {isPaused
                                    ? `Paused · ${progressPct}%`
                                    : `${progressPct}%${
                                        bps > 0 ? ` · ${formatSpeed(bps)}` : ""
                                      }`}
                                </Text>
                                <View style={styles.progressChips}>
                                  <Pressable
                                    onPress={() =>
                                      void (isPaused
                                        ? FileTransferService.resumeTransfer(
                                            fileRecord.id
                                          )
                                        : FileTransferService.pauseTransfer(
                                            fileRecord.id
                                          ))
                                    }
                                    hitSlop={6}
                                  >
                                    <Ionicons
                                      name={isPaused ? "play" : "pause"}
                                      size={14}
                                      color={subColor}
                                    />
                                  </Pressable>
                                  <Pressable
                                    onPress={() =>
                                      void FileTransferService.cancelTransfer(
                                        fileRecord.id
                                      )
                                    }
                                    hitSlop={6}
                                  >
                                    <Ionicons
                                      name="close"
                                      size={14}
                                      color={subColor}
                                    />
                                  </Pressable>
                                </View>
                              </View>
                            </View>
                          ) : null}

                          <View style={styles.fileTimeRow}>{timeMetaNode}</View>
                        </View>
                      )
                    ) : isEmojiOnly ? (
                      <View style={styles.emojiWrap}>
                        <Text style={styles.emojiText}>
                          {(item.content ?? "").trim()}
                        </Text>
                        <View style={styles.emojiTimePill}>
                          <Text style={styles.imageOverlayTime}>
                            {timeText}
                          </Text>
                          {renderStatusTick("rgba(255,255,255,0.88)")}
                        </View>
                      </View>
                    ) : (
                      <View style={styles.textInlineWrap}>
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
                        <View style={styles.textTimeInline}>
                          <Text style={[styles.bubbleTime, { color: subColor }]}>
                            {timeText}
                          </Text>
                          {renderStatusTick()}
                        </View>
                      </View>
                    )}
                  </Pressable>
                </View>
              );
            }}
          />
        </View>

        {/* Composer / Recording Bar */}
        {isRecording ? (
          <View
            style={[styles.recordingBar, { backgroundColor: colors.surface }]}
          >
            <Pressable
              onPress={() => void handleCancelRecording()}
              style={({ pressed }) => [
                styles.cancelRecBtn,
                { backgroundColor: colors.dangerSoft },
                pressed ? styles.pressed : null,
              ]}
            >
              <Ionicons name="trash-outline" size={19} color={colors.danger} />
            </Pressable>

            <View style={styles.recordingStatus}>
              <View
                style={[
                  styles.recordingDot,
                  { backgroundColor: colors.danger },
                ]}
              />
              <Text
                style={[styles.recordingLabel, { color: colors.textPrimary }]}
              >
                Recording · {formatRecordingTimer(recordingSec)}
              </Text>
            </View>

            <Pressable
              onPress={() => void handleSendRecording()}
              style={({ pressed }) => [
                styles.sendBtn,
                { backgroundColor: colors.accent },
                pressed ? styles.pressed : null,
              ]}
            >
              <Ionicons name="arrow-up" size={20} color={colors.accentText} />
            </Pressable>
          </View>
        ) : (
          <View style={[styles.composer, { backgroundColor: colors.surface }]}>
            <Pressable
              onPress={() => {
                Keyboard.dismiss();
                setAttachMenuOpen((prev) => !prev);
              }}
              style={({ pressed }) => [
                styles.attachBtn,
                {
                  backgroundColor: attachMenuOpen
                    ? colors.accentSoft
                    : colors.surfaceMuted,
                },
                pressed ? styles.pressed : null,
              ]}
            >
              <Ionicons
                name={attachMenuOpen ? "close" : "add"}
                size={22}
                color={attachMenuOpen ? colors.accent : colors.textPrimary}
              />
            </Pressable>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceMuted,
                  color: colors.textPrimary,
                },
              ]}
              value={draft}
              onChangeText={(text) => {
                setDraft(text);
                notifyTextChange(text);
              }}
              onFocus={() => setAttachMenuOpen(false)}
              placeholder="Message"
              placeholderTextColor={colors.textMuted}
              multiline
              maxLength={4000}
            />
            {draft.trim().length > 0 ? (
              <Pressable
                onPress={() => void handleSend()}
                disabled={!canSend}
                style={({ pressed }) => [
                  styles.sendBtn,
                  {
                    backgroundColor: canSend
                      ? colors.accent
                      : colors.surfaceMuted,
                  },
                  pressed && canSend ? styles.pressed : null,
                ]}
              >
                <Ionicons
                  name="arrow-up"
                  size={20}
                  color={canSend ? colors.accentText : colors.textMuted}
                />
              </Pressable>
            ) : (
              <Pressable
                onPress={() => void handleStartRecording()}
                disabled={startingRecording}
                style={({ pressed }) => [
                  styles.sendBtn,
                  { backgroundColor: colors.accent },
                  pressed || startingRecording ? styles.pressed : null,
                ]}
              >
                <Ionicons name="mic" size={20} color={colors.accentText} />
              </Pressable>
            )}
          </View>
        )}

        {/* Inline WhatsApp-style Attachment Tray below composer */}
        {attachMenuOpen ? (
          <View
            style={[
              styles.inlineAttachTray,
              {
                backgroundColor: colors.surface,
                borderTopColor: colors.surfaceMuted,
              },
            ]}
          >
            <View style={styles.drawerGrid}>
              <Pressable
                onPress={() => void handlePickGallery()}
                style={({ pressed }) => [
                  styles.drawerItem,
                  pressed ? styles.pressed : null,
                ]}
              >
                <View
                  style={[
                    styles.drawerIcon,
                    { backgroundColor: colors.accentSoft },
                  ]}
                >
                  <Ionicons
                    name="images-outline"
                    size={24}
                    color={colors.accent}
                  />
                </View>
                <Text
                  style={[styles.drawerLabel, { color: colors.textPrimary }]}
                >
                  Gallery
                </Text>
                <Text style={[styles.drawerSub, { color: colors.textMuted }]}>
                  Compressed
                </Text>
              </Pressable>

              <Pressable
                onPress={() => void handleOpenCamera()}
                style={({ pressed }) => [
                  styles.drawerItem,
                  pressed ? styles.pressed : null,
                ]}
              >
                <View
                  style={[
                    styles.drawerIcon,
                    { backgroundColor: colors.accentSoft },
                  ]}
                >
                  <Ionicons
                    name="camera-outline"
                    size={24}
                    color={colors.accent}
                  />
                </View>
                <Text
                  style={[styles.drawerLabel, { color: colors.textPrimary }]}
                >
                  Camera
                </Text>
                <Text style={[styles.drawerSub, { color: colors.textMuted }]}>
                  Photo
                </Text>
              </Pressable>

              <Pressable
                onPress={() => void handlePickDocument()}
                style={({ pressed }) => [
                  styles.drawerItem,
                  pressed ? styles.pressed : null,
                ]}
              >
                <View
                  style={[
                    styles.drawerIcon,
                    { backgroundColor: colors.accentSoft },
                  ]}
                >
                  <Ionicons
                    name="document-outline"
                    size={24}
                    color={colors.accent}
                  />
                </View>
                <Text
                  style={[styles.drawerLabel, { color: colors.textPrimary }]}
                >
                  File
                </Text>
                <Text style={[styles.drawerSub, { color: colors.textMuted }]}>
                  Full quality
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  setAttachMenuOpen(false);
                  setContactPickerOpen(true);
                }}
                style={({ pressed }) => [
                  styles.drawerItem,
                  pressed ? styles.pressed : null,
                ]}
              >
                <View
                  style={[
                    styles.drawerIcon,
                    { backgroundColor: colors.accentSoft },
                  ]}
                >
                  <Ionicons
                    name="person-outline"
                    size={24}
                    color={colors.accent}
                  />
                </View>
                <Text
                  style={[styles.drawerLabel, { color: colors.textPrimary }]}
                >
                  Contact
                </Text>
                <Text style={[styles.drawerSub, { color: colors.textMuted }]}>
                  Pulse card
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>

      {/* Pulse Contact Picker Modal */}
      <Modal
        visible={contactPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setContactPickerOpen(false)}
      >
        <Pressable
          style={styles.drawerBackdrop}
          onPress={() => setContactPickerOpen(false)}
        >
          <Pressable
            style={[
              styles.drawerSheet,
              {
                backgroundColor: colors.surface,
                paddingBottom: Math.max(insets.bottom, 16) + 16,
              },
            ]}
            onPress={() => undefined}
          >
            <View
              style={[
                styles.drawerHandle,
                { backgroundColor: colors.surfaceMuted },
              ]}
            />
            <Text style={[styles.drawerTitle, { color: colors.textPrimary }]}>
              Share Contact
            </Text>
            <ScrollView style={styles.contactList}>
              {profile ? (
                <Pressable
                  onPress={() =>
                    void handleShareContactCard(
                      profile.displayName,
                      profile.avatarValue ?? "🦊",
                      profile.id
                    )
                  }
                  style={[
                    styles.contactRow,
                    { backgroundColor: colors.surfaceMuted },
                  ]}
                >
                  <Text style={styles.contactEmoji}>
                    {profile.avatarValue ?? "🦊"}
                  </Text>
                  <View style={styles.flex}>
                    <Text
                      style={[
                        styles.contactName,
                        { color: colors.textPrimary },
                      ]}
                    >
                      {profile.displayName} (You)
                    </Text>
                    <Text
                      style={[styles.drawerSub, { color: colors.textMuted }]}
                    >
                      My Pulse card
                    </Text>
                  </View>
                </Pressable>
              ) : null}

              {trustedPeers.map((p) => (
                <Pressable
                  key={p.id}
                  onPress={() =>
                    void handleShareContactCard(
                      p.displayName,
                      p.avatarValue ?? "🦊",
                      p.id
                    )
                  }
                  style={[
                    styles.contactRow,
                    { backgroundColor: colors.surfaceMuted },
                  ]}
                >
                  <Text style={styles.contactEmoji}>
                    {p.avatarValue ?? "🦊"}
                  </Text>
                  <Text
                    style={[styles.contactName, { color: colors.textPrimary }]}
                  >
                    {p.displayName}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Image Preview Lightbox Modal (tap outside to close) */}
      <Modal
        visible={Boolean(previewImage)}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setPreviewImage(null)}
      >
        <Pressable
          style={styles.lightboxBackdrop}
          onPress={() => setPreviewImage(null)}
        >
          <View
            style={[styles.lightboxHeader, { top: insets.top + 10 }]}
          >
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                setPreviewImage(null);
              }}
              style={({ pressed }) => [
                styles.lightboxBtn,
                pressed ? styles.pressed : null,
              ]}
            >
              <Ionicons name="close" size={22} color="#FFFFFF" />
            </Pressable>
            <Text style={styles.lightboxTitle} numberOfLines={1}>
              {previewImage?.name ?? ""}
            </Text>
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                if (previewImage) {
                  void Sharing.shareAsync(previewImage.uri, {
                    mimeType: previewImage.mimeType,
                    dialogTitle: previewImage.name,
                  }).catch(() => undefined);
                }
              }}
              style={({ pressed }) => [
                styles.lightboxBtn,
                pressed ? styles.pressed : null,
              ]}
            >
              <Ionicons name="share-outline" size={20} color="#FFFFFF" />
            </Pressable>
          </View>

          {previewImage ? (
            <Pressable
              onPress={(e) => e.stopPropagation()}
              style={[
                styles.lightboxCard,
                {
                  width: Math.max(200, windowWidth - 32),
                  height: Math.max(240, windowHeight * 0.68),
                },
              ]}
            >
              <Image
                source={{ uri: previewImage.uri }}
                style={styles.lightboxImage}
                resizeMode="contain"
              />
            </Pressable>
          ) : null}

          <Text style={styles.lightboxHint}>Tap outside to close</Text>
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
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  headerIdentity: {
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
  headerName: { fontSize: 15.5, fontWeight: "600" },
  headerStatus: { fontSize: 12, fontWeight: "500" },
  reconnectChip: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  reconnectText: { fontSize: 12, fontWeight: "700" },
  offlineBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 7,
  },
  offlineBannerText: { fontSize: 12, fontWeight: "600" },
  listWrap: { flex: 1 },
  listContent: {
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  emptyWrap: {
    paddingTop: 64,
    paddingHorizontal: 32,
    alignItems: "center",
  },
  emptyText: {
    textAlign: "center",
    fontSize: 14,
    lineHeight: 20,
  },
  bubbleRow: {
    flexDirection: "row",
  },
  bubbleRowSpaced: { marginTop: 9 },
  bubbleRowTight: { marginTop: 2.5 },
  bubbleRowOwn: { justifyContent: "flex-end" },
  bubbleRowPeer: { justifyContent: "flex-start" },
  bubble: {
    maxWidth: "82%",
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 15,
  },
  bubbleOwn: { borderBottomRightRadius: 4 },
  bubblePeer: { borderBottomLeftRadius: 4 },
  imageBubble: {
    padding: 0,
    paddingHorizontal: 0,
    paddingVertical: 0,
    backgroundColor: "transparent",
    overflow: "hidden",
  },
  voiceBubble: {
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  fileBubble: {
    padding: 10,
    width: 244,
  },
  emojiBubble: {
    paddingHorizontal: 2,
    paddingVertical: 2,
  },
  emojiWrap: {
    alignItems: "flex-end",
    gap: 3,
  },
  emojiText: {
    fontSize: 36,
    lineHeight: 42,
  },
  emojiTimePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "rgba(24, 27, 34, 0.84)",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  textInlineWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-end",
    justifyContent: "flex-end",
    columnGap: 8,
    rowGap: 1,
  },
  bubbleText: {
    fontSize: 15,
    lineHeight: 20,
    flexShrink: 1,
  },
  textTimeInline: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    marginLeft: "auto",
    marginBottom: -1,
  },
  inlineMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  bubbleTime: {
    fontSize: 10.5,
    fontVariant: ["tabular-nums"],
  },
  imageWrap: {
    position: "relative",
    borderRadius: 15,
    overflow: "hidden",
  },
  inlineImage: {
    width: 236,
    height: 244,
    borderRadius: 15,
  },
  imageProgressScrim: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 8,
    paddingTop: 14,
    paddingBottom: 6,
    backgroundColor: "rgba(0, 0, 0, 0.35)",
  },
  imageProgressTrack: {
    height: 3.5,
    borderRadius: 2,
    backgroundColor: "rgba(255, 255, 255, 0.30)",
    overflow: "hidden",
  },
  imageStatusPill: {
    position: "absolute",
    left: 6,
    bottom: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: "rgba(0, 0, 0, 0.54)",
  },
  imageOverlayText: {
    color: "#FFFFFF",
    fontSize: 10.5,
    fontWeight: "500",
  },
  imageTimePill: {
    position: "absolute",
    right: 6,
    bottom: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 999,
    backgroundColor: "rgba(0, 0, 0, 0.54)",
  },
  imageOverlayTime: {
    color: "rgba(255, 255, 255, 0.94)",
    fontSize: 10.5,
    fontVariant: ["tabular-nums"],
  },
  fileCard: {
    gap: 8,
  },
  fileHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  fileIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  fileInfo: { flex: 1, gap: 1 },
  fileName: { fontWeight: "600", fontSize: 13.5 },
  fileMetaText: { fontSize: 11.5, fontVariant: ["tabular-nums"] },
  fileTimeRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginTop: -2,
  },
  offerActions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 2,
  },
  offerBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 10,
    alignItems: "center",
  },
  offerBtnText: { fontSize: 12.5, fontWeight: "600" },
  progressSection: { gap: 4, marginTop: 2 },
  progressTrack: {
    height: 3.5,
    borderRadius: 2,
    overflow: "hidden",
  },
  progressFill: {
    height: 3.5,
    borderRadius: 2,
  },
  progressMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  progressChips: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  attachBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  input: {
    flex: 1,
    minHeight: 42,
    maxHeight: 120,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 15,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  recordingBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },
  cancelRecBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  recordingStatus: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  recordingDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
  },
  recordingLabel: {
    fontSize: 15,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  inlineAttachTray: {
    borderTopWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 22,
  },
  drawerBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.38)",
    justifyContent: "flex-end",
  },
  drawerSheet: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
    gap: 16,
  },
  drawerHandle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
  },
  drawerTitle: {
    fontSize: 17,
    fontWeight: "700",
  },
  drawerGrid: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  drawerItem: {
    flex: 1,
    alignItems: "center",
    gap: 6,
  },
  drawerIcon: {
    width: 56,
    height: 56,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  drawerLabel: {
    fontSize: 13,
    fontWeight: "600",
  },
  drawerSub: {
    fontSize: 11,
  },
  contactList: {
    maxHeight: 260,
  },
  contactRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 16,
    marginBottom: 8,
  },
  contactEmoji: { fontSize: 22 },
  contactName: { fontSize: 15, fontWeight: "600" },
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: "rgba(8, 12, 10, 0.88)",
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
  },
  lightboxHeader: {
    position: "absolute",
    left: 16,
    right: 16,
    zIndex: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  lightboxBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
  lightboxTitle: {
    flex: 1,
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "600",
  },
  lightboxCard: {
    borderRadius: 20,
    overflow: "hidden",
    backgroundColor: "rgba(18, 22, 20, 0.92)",
    alignItems: "center",
    justifyContent: "center",
  },
  lightboxImage: {
    width: "100%",
    height: "100%",
  },
  lightboxHint: {
    color: "rgba(255,255,255,0.62)",
    fontSize: 12.5,
    fontWeight: "500",
  },
  pressed: { opacity: 0.78 },
});
