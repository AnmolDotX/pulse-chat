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
import type { ConversationSummary } from "@/core/database/repositories/MessageRepository";
import { useAppStore } from "@/core/state/appStore";
import { useChatStore } from "@/core/state/chatStore";
import { useConnectionStore } from "@/core/state/connectionStore";
import { useDiscoveryStore } from "@/core/state/discoveryStore";
import { useGroupStore } from "@/core/state/groupStore";
import type { GroupSummary, MessageStatus } from "@/core/types/models";
import { useTheme } from "@/theme/useTheme";

type FilterMode = "all" | "direct" | "groups";

type UnifiedListItem =
  | { kind: "direct"; sortTime: number; data: ConversationSummary }
  | { kind: "group"; sortTime: number; data: GroupSummary };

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
  const [filter, setFilter] = useState<FilterMode>("all");

  const selfId = useAppStore((s) => s.profile?.id);
  const conversations = useChatStore((s) => s.conversations);
  const refreshConversations = useChatStore((s) => s.refreshConversations);
  const groups = useGroupStore((s) => s.groups);
  const pendingInvites = useGroupStore((s) => s.pendingInvites);
  const refreshGroups = useGroupStore((s) => s.refreshGroups);
  const activeSessions = useConnectionStore((s) => s.activeSessions);
  const userIdToEndpoint = useConnectionStore((s) => s.userIdToEndpoint);
  const inRangePeerEndpoints = useDiscoveryStore((s) => s.inRangePeerEndpoints);

  useFocusEffect(
    useCallback(() => {
      void Promise.all([refreshConversations(), refreshGroups()]);
    }, [refreshConversations, refreshGroups])
  );

  const items = useMemo<UnifiedListItem[]>(() => {
    const q = search.trim().toLowerCase();
    const list: UnifiedListItem[] = [];

    if (filter === "all" || filter === "direct") {
      for (const conv of conversations) {
        if (
          q &&
          !conv.displayName.toLowerCase().includes(q) &&
          !(conv.lastMessageContent?.toLowerCase().includes(q) ?? false)
        ) {
          continue;
        }
        list.push({
          kind: "direct",
          sortTime: conv.lastMessageAt ?? conv.lastSeenAt ?? 0,
          data: conv,
        });
      }
    }

    if (filter === "all" || filter === "groups") {
      for (const g of groups) {
        if (
          q &&
          !g.group.name.toLowerCase().includes(q) &&
          !(g.lastMessage?.content?.toLowerCase().includes(q) ?? false)
        ) {
          continue;
        }
        list.push({
          kind: "group",
          sortTime: g.lastMessage?.createdAt ?? g.group.updatedAt,
          data: g,
        });
      }
    }

    return list.sort((a, b) => b.sortTime - a.sortTime);
  }, [conversations, groups, search, filter]);

  const totalCount = conversations.length + groups.length;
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
        <View style={styles.headerRow}>
          <Text style={[styles.title, { color: colors.textPrimary }]}>
            Messages
          </Text>
          <Pressable
            onPress={() => router.push("/group/create")}
            style={({ pressed }) => [
              styles.newGroupBtn,
              { backgroundColor: colors.accent },
              pressed ? styles.pressed : null,
            ]}
          >
            <Ionicons name="add" size={16} color={colors.accentText} />
            <Text
              style={[styles.newGroupText, { color: colors.accentText }]}
            >
              New Group
            </Text>
          </Pressable>
        </View>

        {pendingInvites.length > 0 ? (
          <Pressable
            onPress={() => router.push("/alerts")}
            style={({ pressed }) => [
              styles.pendingInviteBanner,
              { backgroundColor: colors.accentSoft },
              pressed ? styles.pressed : null,
            ]}
          >
            <View
              style={[
                styles.pendingInviteIcon,
                { backgroundColor: colors.accent },
              ]}
            >
              <Ionicons
                name="people-outline"
                size={15}
                color={colors.accentText}
              />
            </View>
            <Text
              style={[styles.pendingInviteText, { color: colors.textPrimary }]}
              numberOfLines={1}
            >
              {pendingInvites.length} pending group invite
              {pendingInvites.length === 1 ? "" : "s"} · Tap to respond
            </Text>
            <Ionicons
              name="chevron-forward"
              size={16}
              color={colors.textSecondary}
            />
          </Pressable>
        ) : null}

        {totalCount > 0 ? (
          <>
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
                placeholder="Search messages and groups"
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

            <View style={styles.filterRow}>
              {(
                [
                  { id: "all", label: "All" },
                  { id: "direct", label: "Direct" },
                  { id: "groups", label: `Groups (${groups.length})` },
                ] as const
              ).map((pill) => {
                const active = filter === pill.id;
                return (
                  <Pressable
                    key={pill.id}
                    onPress={() => setFilter(pill.id)}
                    style={[
                      styles.filterPill,
                      {
                        backgroundColor: active
                          ? colors.accent
                          : colors.surfaceMuted,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterText,
                        {
                          color: active
                            ? colors.accentText
                            : colors.textSecondary,
                        },
                      ]}
                    >
                      {pill.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}

        {items.length === 0 ? (
          <View style={[styles.card, { backgroundColor: colors.surface }]}>
            <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
              {totalCount === 0
                ? "No conversations yet"
                : filter === "groups" && groups.length === 0
                  ? "No groups yet"
                  : "No matches found"}
            </Text>
            <Text style={[styles.cardBody, { color: colors.textSecondary }]}>
              {totalCount === 0
                ? "Connect with a nearby Pulse user on the Radar tab, or tap + New Group to chat with multiple phones offline."
                : filter === "groups" && groups.length === 0
                  ? "Tap + New Group to create an offline group chat with trusted nearby devices."
                  : "Try searching by a different name or message."}
            </Text>
          </View>
        ) : (
          items.map((item) => {
            if (item.kind === "group") {
              const summary = item.data;
              const { group, activeMemberCount, unreadCount, lastMessage, lastMessageSenderName } = summary;
              const isOwnLast = Boolean(selfId) && lastMessage?.senderId === selfId;
              const lastFileMeta = parseFileMessageContent(
                lastMessage?.content ?? null
              );
              const rawPreview = lastFileMeta
                ? isAudioFile(lastFileMeta.mimeType, lastFileMeta.fileName)
                  ? "🎤 Voice note"
                  : `📎 ${lastFileMeta.fileName}`
                : lastMessage?.content;

              const preview = !lastMessage
                ? `${activeMemberCount} members · No messages yet`
                : lastMessage.messageType === "system"
                  ? rawPreview ?? ""
                  : isOwnLast
                    ? `You: ${rawPreview ?? ""}`
                    : `${lastMessageSenderName ?? "Member"}: ${rawPreview ?? ""}`;

              const timeLabel = formatRelativeTime(
                lastMessage?.createdAt ?? group.updatedAt
              );

              return (
                <Pressable
                  key={`group-${group.id}`}
                  onPress={() => router.push(`/group/${group.id}`)}
                  style={({ pressed }) => [
                    styles.peerCard,
                    { backgroundColor: colors.surface },
                    pressed ? styles.pressed : null,
                  ]}
                >
                  <View
                    style={[
                      styles.avatar,
                      { backgroundColor: colors.surfaceMuted },
                    ]}
                  >
                    <Text style={styles.avatarEmoji}>
                      {group.avatarValue ?? "👥"}
                    </Text>
                    <View
                      style={[
                        styles.memberCountBadge,
                        { backgroundColor: colors.accent },
                      ]}
                    >
                      <Text
                        style={[
                          styles.memberCountText,
                          { color: colors.accentText },
                        ]}
                      >
                        {activeMemberCount}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.meta}>
                    <View style={styles.topRow}>
                      <Text
                        style={[styles.peerName, { color: colors.textPrimary }]}
                        numberOfLines={1}
                      >
                        {group.name}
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
                      <Text
                        style={[
                          styles.peerPreview,
                          { color: colors.textSecondary },
                        ]}
                        numberOfLines={1}
                      >
                        {preview}
                      </Text>

                      {unreadCount > 0 ? (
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
                            {unreadCount > 99 ? "99+" : unreadCount}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                </Pressable>
              );
            }

            const conv = item.data;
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
                key={`direct-${conv.peerId}`}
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
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 2,
  },
  title: {
    fontSize: 30,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  newGroupBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
  },
  newGroupText: {
    fontSize: 13,
    fontWeight: "700",
  },
  pendingInviteBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 16,
  },
  pendingInviteIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  pendingInviteText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  filterRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 2,
  },
  filterPill: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
  },
  filterText: {
    fontSize: 12,
    fontWeight: "700",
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
  memberCountBadge: {
    position: "absolute",
    bottom: -2,
    right: -2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  memberCountText: {
    fontSize: 10,
    fontWeight: "800",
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
