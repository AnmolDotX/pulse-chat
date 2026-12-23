import { useMemo, useState } from "react";
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  MAX_GROUP_MEMBERS,
  MAX_GROUP_NAME_LENGTH,
} from "@/core/networking/protocol/groups";
import { useConnectionStore } from "@/core/state/connectionStore";
import { useDiscoveryStore } from "@/core/state/discoveryStore";
import { GroupMessagingService } from "@/core/sync/GroupMessagingService";
import type { GroupInvitePolicy } from "@/core/types/models";
import { useTheme } from "@/theme/useTheme";

const GROUP_EMOJIS = [
  "🏔️",
  "✈️",
  "🏕️",
  "⚡",
  "🎧",
  "🔥",
  "🌊",
  "🧭",
  "🎓",
  "🚀",
  "🌿",
  "🌙",
];

const MAX_SELECTABLE = MAX_GROUP_MEMBERS - 1;

export default function CreateGroupScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();

  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState(GROUP_EMOJIS[0]);
  const [invitePolicy, setInvitePolicy] =
    useState<GroupInvitePolicy>("ADMIN_ONLY");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const trustedPeers = useConnectionStore((s) => s.trustedPeers);
  const activeSessions = useConnectionStore((s) => s.activeSessions);
  const userIdToEndpoint = useConnectionStore((s) => s.userIdToEndpoint);
  const inRangePeerEndpoints = useDiscoveryStore((s) => s.inRangePeerEndpoints);

  const sortedPeers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = trustedPeers.filter((p) =>
      q ? p.displayName.toLowerCase().includes(q) : true
    );
    return [...list].sort((a, b) => {
      const rank = (id: string) => {
        const ep = userIdToEndpoint[id];
        if (ep && activeSessions[ep]?.handshakeComplete) return 0;
        if (inRangePeerEndpoints[id]) return 1;
        return 2;
      };
      const ra = rank(a.id);
      const rb = rank(b.id);
      if (ra !== rb) return ra - rb;
      return a.displayName.localeCompare(b.displayName);
    });
  }, [
    trustedPeers,
    search,
    userIdToEndpoint,
    activeSessions,
    inRangePeerEndpoints,
  ]);

  const togglePeer = (peerId: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(peerId)) {
        return prev.filter((id) => id !== peerId);
      }
      if (prev.length >= MAX_SELECTABLE) return prev;
      return [...prev, peerId];
    });
  };

  const canCreate = name.trim().length > 0 && selectedIds.length > 0 && !submitting;

  const offlineSelectedCount = useMemo(
    () =>
      selectedIds.filter((id) => {
        const ep = userIdToEndpoint[id];
        return !(ep && activeSessions[ep]?.handshakeComplete);
      }).length,
    [selectedIds, userIdToEndpoint, activeSessions]
  );

  const handleCreate = () => {
    if (!canCreate) return;
    setSubmitting(true);
    void (async () => {
      try {
        const selectedPeers = trustedPeers.filter((p) =>
          selectedIds.includes(p.id)
        );
        const created = await GroupMessagingService.createGroup({
          name: name.trim(),
          avatarValue: emoji,
          invitePolicy,
          memberPeers: selectedPeers,
        });
        router.replace(`/group/${created.id}`);
      } catch (error) {
        Alert.alert(
          "Could not create group",
          error instanceof Error ? error.message : "Please try again."
        );
      } finally {
        setSubmitting(false);
      }
    })();
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      <StatusBar style={isDark ? "light" : "dark"} />
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          style={({ pressed }) => [
            styles.iconBtn,
            { backgroundColor: colors.surface },
            pressed ? styles.pressed : null,
          ]}
        >
          <Ionicons name="close" size={20} color={colors.textPrimary} />
        </Pressable>

        <Text style={[styles.title, { color: colors.textPrimary }]}>
          New Group
        </Text>

        <Pressable
          disabled={!canCreate}
          onPress={handleCreate}
          style={({ pressed }) => [
            styles.createBtn,
            {
              backgroundColor: canCreate ? colors.accent : colors.surfaceMuted,
            },
            pressed && canCreate ? styles.pressed : null,
          ]}
        >
          <Text
            style={[
              styles.createBtnText,
              { color: canCreate ? colors.accentText : colors.textMuted },
            ]}
          >
            {submitting ? "…" : "Create"}
          </Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {/* Identity Bento Card */}
        <View style={[styles.card, { backgroundColor: colors.surface }]}>
          <View style={styles.identityRow}>
            <View
              style={[
                styles.selectedEmojiTile,
                { backgroundColor: colors.surfaceMuted },
              ]}
            >
              <Text style={styles.selectedEmoji}>{emoji}</Text>
            </View>
            <TextInput
              style={[styles.nameInput, { color: colors.textPrimary }]}
              value={name}
              onChangeText={(t) => setName(t.slice(0, MAX_GROUP_NAME_LENGTH))}
              placeholder="Group name (e.g. Kheerganga Trek)"
              placeholderTextColor={colors.textMuted}
              maxLength={MAX_GROUP_NAME_LENGTH}
              autoFocus
            />
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.emojiStrip}
          >
            {GROUP_EMOJIS.map((item) => {
              const selected = item === emoji;
              return (
                <Pressable
                  key={item}
                  onPress={() => setEmoji(item)}
                  style={[
                    styles.emojiChip,
                    {
                      backgroundColor: selected
                        ? colors.accent
                        : colors.surfaceMuted,
                    },
                  ]}
                >
                  <Text style={styles.emojiChipText}>{item}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* Invite Policy Toggle */}
        <View style={[styles.card, { backgroundColor: colors.surface }]}>
          <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
            WHO CAN ADD MEMBERS
          </Text>
          <View
            style={[
              styles.policyWrap,
              { backgroundColor: colors.surfaceMuted },
            ]}
          >
            {(
              [
                { id: "ADMIN_ONLY", label: "Admins only" },
                { id: "OPEN", label: "Anyone can add" },
              ] as const
            ).map((opt) => {
              const active = invitePolicy === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => setInvitePolicy(opt.id)}
                  style={[
                    styles.policyBtn,
                    active ? { backgroundColor: colors.surface } : null,
                  ]}
                >
                  <Text
                    style={[
                      styles.policyText,
                      {
                        color: active
                          ? colors.textPrimary
                          : colors.textSecondary,
                      },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Member Picker */}
        <View style={[styles.card, { backgroundColor: colors.surface }]}>
          <View style={styles.pickerHeader}>
            <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
              SELECT MEMBERS
            </Text>
            <Text style={[styles.counterText, { color: colors.textSecondary }]}>
              {selectedIds.length} / {MAX_SELECTABLE}
            </Text>
          </View>

          <View
            style={[
              styles.hintBanner,
              { backgroundColor: colors.surfaceMuted },
            ]}
          >
            <Ionicons
              name="information-circle-outline"
              size={15}
              color={colors.textSecondary}
            />
            <Text style={[styles.hintText, { color: colors.textSecondary }]}>
              Only connected devices receive the invite right away. Offline
              devices stay queued and receive it when connected.
            </Text>
          </View>

          {offlineSelectedCount > 0 ? (
            <View
              style={[
                styles.hintBanner,
                { backgroundColor: colors.warningSoft },
              ]}
            >
              <Ionicons
                name="warning-outline"
                size={15}
                color={colors.warning}
              />
              <Text style={[styles.hintText, { color: colors.warning }]}>
                {offlineSelectedCount} selected device
                {offlineSelectedCount === 1 ? "" : "s"}{" "}
                {offlineSelectedCount === 1 ? "isn't" : "aren't"} connected
                right now — their invite will appear once connected.
              </Text>
            </View>
          ) : null}

          {selectedIds.length >= 8 ? (
            <View
              style={[
                styles.hintBanner,
                { backgroundColor: colors.surfaceMuted },
              ]}
            >
              <Ionicons
                name="information-circle-outline"
                size={15}
                color={colors.textSecondary}
              />
              <Text style={[styles.hintText, { color: colors.textSecondary }]}>
                Large offline groups sync smoothly via gossip as members pass
                nearby.
              </Text>
            </View>
          ) : null}

          {trustedPeers.length > 0 ? (
            <View
              style={[
                styles.searchBar,
                { backgroundColor: colors.surfaceMuted },
              ]}
            >
              <Ionicons
                name="search-outline"
                size={16}
                color={colors.textMuted}
              />
              <TextInput
                style={[styles.searchInput, { color: colors.textPrimary }]}
                value={search}
                onChangeText={setSearch}
                placeholder="Filter paired devices"
                placeholderTextColor={colors.textMuted}
              />
            </View>
          ) : null}

          {sortedPeers.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              Pair with at least one nearby device on the Radar tab first to
              invite them to a group.
            </Text>
          ) : (
            sortedPeers.map((peer) => {
              const selected = selectedIds.includes(peer.id);
              const ep = userIdToEndpoint[peer.id];
              const isConnected = Boolean(
                ep && activeSessions[ep]?.handshakeComplete
              );
              const isInRange = Boolean(inRangePeerEndpoints[peer.id]);
              const subtitle = isConnected
                ? "Connected · receives invite now"
                : isInRange
                  ? "In range · connect first to deliver"
                  : "Offline · queued until connected";
              const subtitleColor = isConnected
                ? colors.success
                : isInRange
                  ? colors.warning
                  : colors.textMuted;

              return (
                <Pressable
                  key={peer.id}
                  onPress={() => togglePeer(peer.id)}
                  style={({ pressed }) => [
                    styles.peerRow,
                    pressed ? styles.pressed : null,
                  ]}
                >
                  <View
                    style={[
                      styles.peerAvatar,
                      { backgroundColor: colors.surfaceMuted },
                    ]}
                  >
                    <Text style={styles.peerEmoji}>
                      {peer.avatarValue ?? "🦊"}
                    </Text>
                  </View>
                  <View style={styles.peerMeta}>
                    <Text
                      style={[styles.peerName, { color: colors.textPrimary }]}
                      numberOfLines={1}
                    >
                      {peer.displayName}
                    </Text>
                    <Text
                      style={[
                        styles.peerSub,
                        { color: subtitleColor },
                      ]}
                    >
                      {subtitle}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.checkCircle,
                      {
                        backgroundColor: selected
                          ? colors.accent
                          : colors.surfaceMuted,
                      },
                    ]}
                  >
                    {selected ? (
                      <Ionicons
                        name="checkmark"
                        size={15}
                        color={colors.accentText}
                      />
                    ) : null}
                  </View>
                </Pressable>
              );
            })
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 12,
    gap: 12,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    flex: 1,
    fontSize: 20,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  createBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
  },
  createBtnText: {
    fontSize: 14,
    fontWeight: "700",
  },
  content: {
    paddingHorizontal: 18,
    paddingBottom: 40,
    gap: 14,
  },
  card: {
    borderRadius: 22,
    padding: 16,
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
  identityRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  selectedEmojiTile: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  selectedEmoji: {
    fontSize: 26,
  },
  nameInput: {
    flex: 1,
    fontSize: 17,
    fontWeight: "600",
    paddingVertical: 6,
  },
  emojiStrip: {
    gap: 8,
    paddingVertical: 2,
  },
  emojiChip: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  emojiChipText: {
    fontSize: 19,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.6,
  },
  policyWrap: {
    flexDirection: "row",
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  policyBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: "center",
  },
  policyText: {
    fontSize: 13,
    fontWeight: "600",
  },
  pickerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  counterText: {
    fontSize: 12,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  hintBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 12,
    padding: 10,
  },
  hintText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  emptyText: {
    fontSize: 14,
    lineHeight: 20,
    paddingVertical: 8,
  },
  peerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 6,
  },
  peerAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  peerEmoji: {
    fontSize: 20,
  },
  peerMeta: {
    flex: 1,
    gap: 2,
  },
  peerName: {
    fontSize: 15,
    fontWeight: "700",
  },
  peerSub: {
    fontSize: 12,
  },
  checkCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: {
    opacity: 0.78,
  },
});
