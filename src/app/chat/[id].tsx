import { useCallback, useEffect, useRef, useState, type ComponentRef } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { FlashList } from "@shopify/flash-list";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView } from "react-native-safe-area-context";
import { NetworkingCoordinator } from "@/core/networking/NetworkingCoordinator";
import { useAppStore } from "@/core/state/appStore";
import { useChatStore } from "@/core/state/chatStore";
import { useConnectionStore } from "@/core/state/connectionStore";
import { useDiscoveryStore } from "@/core/state/discoveryStore";
import { MessagingService } from "@/core/sync/MessagingService";
import type { MessageRecord } from "@/core/types/models";
import { useTheme } from "@/theme/useTheme";

const EMPTY_MESSAGES: MessageRecord[] = [];
const keyExtractor = (item: MessageRecord) => item.id;

function formatMessageTime(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export default function ChatThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const listRef = useRef<ComponentRef<typeof FlashList<MessageRecord>>>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);

  const selfId = useAppStore((s) => s.profile?.id);
  const peer = useConnectionStore((s) =>
    s.trustedPeers.find((p) => p.id === id)
  );
  const activeEndpointId = useConnectionStore((s) =>
    id ? s.userIdToEndpoint[id] : undefined
  );
  const activeSession = useConnectionStore((s) =>
    activeEndpointId ? s.activeSessions[activeEndpointId] : undefined
  );
  const inRangeEndpointId = useDiscoveryStore((s) =>
    id ? s.inRangePeerEndpoints[id] : undefined
  );

  const messages = useChatStore((s) =>
    id ? (s.messagesByPeer[id] ?? EMPTY_MESSAGES) : EMPTY_MESSAGES
  );
  const loadMessagesForPeer = useChatStore((s) => s.loadMessagesForPeer);
  const setActivePeerId = useChatStore((s) => s.setActivePeerId);

  const isConnected = Boolean(activeSession?.handshakeComplete);
  const isInRange = Boolean(inRangeEndpointId);

  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      setActivePeerId(id);
      void loadMessagesForPeer(id).then(() =>
        MessagingService.markConversationRead(id)
      );
      return () => {
        setActivePeerId(null);
      };
    }, [id, loadMessagesForPeer, setActivePeerId])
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

  const readColor = isDark ? "#60A5FA" : "#BFDBFE";
  const canSend = draft.trim().length > 0 && !sending;

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      <StatusBar style={isDark ? "light" : "dark"} />

      {/* Header */}
      <View
        style={[
          styles.header,
          { backgroundColor: colors.surface, borderBottomColor: colors.border },
        ]}
      >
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
                  color:
                    isConnected || isInRange
                      ? colors.success
                      : colors.textSecondary,
                },
              ]}
            >
              {isConnected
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
            style={[
              styles.reconnectChip,
              { backgroundColor: colors.accentSoft, borderColor: colors.accent },
            ]}
          >
            <Text style={[styles.reconnectText, { color: colors.accent }]}>
              Connect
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
                  Say hello! Messages travel directly between your devices with
                  zero internet.
                </Text>
              </View>
            }
            renderItem={({ item }) => {
              const isOwn = item.senderId === selfId;
              return (
                <View
                  style={[
                    styles.bubbleRow,
                    isOwn ? styles.bubbleRowOwn : styles.bubbleRowPeer,
                  ]}
                >
                  <Pressable
                    onLongPress={() => handleDeleteMessage(item)}
                    style={[
                      styles.bubble,
                      isOwn
                        ? [
                            styles.bubbleOwn,
                            { backgroundColor: colors.accent },
                          ]
                        : [
                            styles.bubblePeer,
                            {
                              backgroundColor: colors.surface,
                              borderColor: colors.border,
                            },
                          ],
                    ]}
                  >
                    <Text
                      style={[
                        styles.bubbleText,
                        {
                          color: isOwn ? colors.accentText : colors.textPrimary,
                        },
                      ]}
                    >
                      {item.content ?? ""}
                    </Text>

                    <View style={styles.bubbleMeta}>
                      <Text
                        style={[
                          styles.bubbleTime,
                          {
                            color: isOwn
                              ? isDark
                                ? "rgba(6,33,17,0.72)"
                                : "rgba(255,255,255,0.75)"
                              : colors.textMuted,
                          },
                        ]}
                      >
                        {formatMessageTime(item.createdAt)}
                      </Text>

                      {isOwn ? (
                        item.status === "PENDING" ? (
                          <Ionicons
                            name="checkmark"
                            size={13}
                            color={
                              isDark
                                ? "rgba(6,33,17,0.72)"
                                : "rgba(255,255,255,0.75)"
                            }
                          />
                        ) : item.status === "DELIVERED" ? (
                          <Ionicons
                            name="checkmark-done"
                            size={13}
                            color={
                              isDark
                                ? "rgba(6,33,17,0.72)"
                                : "rgba(255,255,255,0.8)"
                            }
                          />
                        ) : item.status === "READ" ? (
                          <Ionicons
                            name="checkmark-done"
                            size={13}
                            color={readColor}
                          />
                        ) : (
                          <Ionicons
                            name="alert-circle"
                            size={13}
                            color="#FCA5A5"
                          />
                        )
                      ) : null}
                    </View>
                  </Pressable>
                </View>
              );
            }}
          />
        </View>

        {/* Composer */}
        <View
          style={[
            styles.composer,
            {
              backgroundColor: colors.surface,
              borderTopColor: colors.border,
            },
          ]}
        >
          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: colors.background,
                borderColor: colors.border,
                color: colors.textPrimary,
              },
            ]}
            value={draft}
            onChangeText={setDraft}
            placeholder="Message"
            placeholderTextColor={colors.textMuted}
            multiline
            maxLength={4000}
          />
          <Pressable
            onPress={() => void handleSend()}
            disabled={!canSend}
            style={({ pressed }) => [
              styles.sendBtn,
              {
                backgroundColor: canSend ? colors.accent : colors.surfaceMuted,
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
        </View>
      </KeyboardAvoidingView>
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
    borderBottomWidth: 1,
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
  headerName: { fontSize: 16, fontWeight: "700" },
  headerStatus: { fontSize: 12, fontWeight: "600" },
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
    marginBottom: 8,
  },
  bubbleRowOwn: { justifyContent: "flex-end" },
  bubbleRowPeer: { justifyContent: "flex-start" },
  bubble: {
    maxWidth: "80%",
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 18,
    gap: 3,
  },
  bubbleOwn: { borderBottomRightRadius: 5 },
  bubblePeer: {
    borderWidth: 1,
    borderBottomLeftRadius: 5,
  },
  bubbleText: { fontSize: 15, lineHeight: 20 },
  bubbleMeta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 4,
  },
  bubbleTime: { fontSize: 10.5, fontVariant: ["tabular-nums"] },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    gap: 8,
  },
  input: {
    flex: 1,
    minHeight: 42,
    maxHeight: 120,
    borderRadius: 22,
    borderWidth: 1,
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
  pressed: { opacity: 0.78 },
});
