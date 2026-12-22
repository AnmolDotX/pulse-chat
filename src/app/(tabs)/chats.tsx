import { useCallback, useMemo, useState } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import {
  isAudioFile,
  parseFileMessageContent,
} from "@/core/networking/protocol/files";
import { useAppStore } from "@/core/state/appStore";
import { useChatStore } from "@/core/state/chatStore";
import { useConnectionStore } from "@/core/state/connectionStore";
import { useDiscoveryStore } from "@/core/state/discoveryStore";
import type { MessageStatus } from "@/core/types/models";
import { useTheme } from "@/theme/useTheme";

function formatRelativeTime(timestamp: number | null): string {
  if (!timestamp) return "";
  const diffSec = Math.floor((Date.now() - timestamp) / 1000);
  if (diffSec < 60) return "now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d`;
}

function DeliveryTick({
  status,
  mutedColor,
  readColor,
}: {
  status: MessageStatus | null;
  mutedColor: string;
  readColor: string;
}) {
  if (!status) return null;
  if (status === "PENDING") {
    return <Ionicons name="checkmark" size={14} color={mutedColor} />;
  }
  if (status === "DELIVERED") {
    return <Ionicons name="checkmark-done" size={14} color={mutedColor} />;
  }
  if (status === "READ") {
    return <Ionicons name="checkmark-done" size={14} color={readColor} />;
  }
  return <Ionicons name="alert-circle-outline" size={14} color="#DC2626" />;
}

export default function ChatsScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState("");

  const selfId = useAppStore((s) => s.profile?.id);
  const conversations = useChatStore((s) => s.conversations);
  const refreshConversations = useChatStore((s) => s.refreshConversations);
  const activeSessions = useConnectionStore((s) => s.activeSessions);
  const userIdToEndpoint = useConnectionStore((s) => s.userIdToEndpoint);
  const inRangePeerEndpoints = useDiscoveryStore((s) => s.inRangePeerEndpoints);

  useFocusEffect(
    useCallback(() => {
      void refreshConversations();
    }, [refreshConversations])
  );

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.displayName.toLowerCase().includes(q) ||
        (c.lastMessageContent?.toLowerCase().includes(q) ?? false)
    );
  }, [conversations, search]);

  const bottomPadding = Math.max(insets.bottom + 8, 16) + 78;

  return (
    <SafeAreaView
      edges={["top"]}
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: bottomPadding },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={[styles.title, { color: colors.textPrimary }]}>
          Messages
        </Text>

        {conversations.length > 0 ? (
          <View
            style={[
              styles.searchBar,
              { backgroundColor: colors.surfaceMuted },
            ]}
          >
            <Ionicons
              name="search-outline"
              size={18}
              color={colors.textMuted}
            />
            <TextInput
              style={[styles.searchInput, { color: colors.textPrimary }]}
              value={search}
              onChangeText={setSearch}
              placeholder="Search conversations"
              placeholderTextColor={colors.textMuted}
              returnKeyType="search"
            />
            {search.length > 0 ? (
              <Pressable onPress={() => setSearch("")} hitSlop={8}>
                <Ionicons
                  name="close-circle"
                  size={17}
                  color={colors.textMuted}
                />
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {filteredConversations.length === 0 ? (
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface },
            ]}
          >
            <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
              {conversations.length === 0
                ? "No conversations yet"
                : "No matches found"}
            </Text>
            <Text style={[styles.cardBody, { color: colors.textSecondary }]}>
              {conversations.length === 0
                ? "Connect with a nearby Pulse user on the Radar tab. Once connected, you can message offline anytime."
                : "Try searching by a different name or message."}
            </Text>
          </View>
        ) : (
          filteredConversations.map((conv) => {
            const activeEp = userIdToEndpoint[conv.peerId];
            const isConnected = Boolean(
              activeEp && activeSessions[activeEp]?.handshakeComplete
            );
            const isInRange = Boolean(inRangePeerEndpoints[conv.peerId]);
            const isOwnLastMessage =
              Boolean(selfId) && conv.lastMessageSenderId === selfId;
            const lastFileMeta = parseFileMessageContent(
              conv.lastMessageContent
            );
            const lastPreviewText = lastFileMeta
              ? isAudioFile(lastFileMeta.mimeType, lastFileMeta.fileName)
                ? "🎤 Voice note"
                : `📎 ${lastFileMeta.fileName}`
              : conv.lastMessageContent;
            const timeLabel = formatRelativeTime(
              conv.lastMessageAt ?? conv.lastSeenAt
            );

            return (
              <Pressable
                key={conv.peerId}
                onPress={() => router.push(`/chat/${conv.peerId}`)}
                style={({ pressed }) => [
                  styles.peerCard,
                  { backgroundColor: colors.surface },
                  pressed ? styles.pressed : null,
                ]}
              >
                <View
                  style={[
                    styles.avatar,
                    { backgroundColor: colors.accentSoft },
                  ]}
                >
                  <Text style={styles.avatarEmoji}>
                    {conv.avatarValue ?? "🦊"}
                  </Text>
                  <View
                    style={[
                      styles.statusDot,
                      {
                        backgroundColor:
                          isConnected || isInRange
                            ? colors.success
                            : colors.textMuted,
                      },
                    ]}
                  />
                </View>

                <View style={styles.meta}>
                  <View style={styles.topRow}>
                    <Text
                      style={[styles.peerName, { color: colors.textPrimary }]}
                      numberOfLines={1}
                    >
                      {conv.displayName}
                    </Text>
                    {timeLabel ? (
                      <Text
                        style={[styles.timeText, { color: colors.textMuted }]}
                      >
                        {timeLabel}
                      </Text>
                    ) : null}
                  </View>

                  <View style={styles.previewRow}>
                    <View style={styles.previewLeft}>
                      {isOwnLastMessage ? (
                        <DeliveryTick
                          status={conv.lastMessageStatus}
                          mutedColor={colors.textMuted}
                          readColor={isDark ? "#60A5FA" : "#2563EB"}
                        />
                      ) : null}
                      <Text
                        style={[
                          styles.peerPreview,
                          { color: colors.textSecondary },
                        ]}
                        numberOfLines={1}
                      >
                        {lastPreviewText
                          ? isOwnLastMessage
                            ? `You: ${lastPreviewText}`
                            : lastPreviewText
                          : isConnected
                            ? "You're connected! Say hello."
                            : isInRange
                              ? "In range · Tap to message"
                              : "Offline · Messages queue locally"}
                      </Text>
                    </View>

                    {conv.unreadCount > 0 ? (
                      <View
                        style={[
                          styles.unreadBadge,
                          { backgroundColor: colors.accent },
                        ]}
                      >
                        <Text
                          style={[
                            styles.unreadText,
                            { color: colors.accentText },
                          ]}
                        >
                          {conv.unreadCount > 99 ? "99+" : conv.unreadCount}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              </Pressable>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    gap: 12,
  },
  title: {
    fontSize: 30,
    fontWeight: "800",
    marginBottom: 2,
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
    marginBottom: 2,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  card: {
    borderRadius: 20,
    padding: 20,
    gap: 6,
    ...Platform.select({
      android: { elevation: 2 },
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 6,
      },
    }),
  },
  cardTitle: { fontSize: 16, fontWeight: "700" },
  cardBody: { fontSize: 14, lineHeight: 20 },
  peerCard: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 18,
    padding: 13,
    gap: 12,
    ...Platform.select({
      android: { elevation: 2 },
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 6,
      },
    }),
  },
  avatar: {
    position: "relative",
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarEmoji: { fontSize: 22 },
  statusDot: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  meta: { flex: 1, gap: 4 },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  peerName: { flex: 1, fontSize: 16, fontWeight: "700" },
  timeText: { fontSize: 12, fontVariant: ["tabular-nums"] },
  previewRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  previewLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  peerPreview: { flex: 1, fontSize: 13 },
  unreadBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  unreadText: {
    fontSize: 11,
    fontWeight: "800",
  },
  pressed: { opacity: 0.78 },
});
