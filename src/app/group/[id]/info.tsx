import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { GroupRepository } from "@/core/database/repositories/GroupRepository";
import { NetworkingCoordinator } from "@/core/networking/NetworkingCoordinator";
import {
  MAX_GROUP_MEMBERS,
  MAX_GROUP_NAME_LENGTH,
} from "@/core/networking/protocol/groups";
import { useAppStore } from "@/core/state/appStore";
import { useConnectionStore } from "@/core/state/connectionStore";
import { useDiscoveryStore } from "@/core/state/discoveryStore";
import { useGroupStore } from "@/core/state/groupStore";
import {
  getEffectiveRole,
  GroupMessagingService,
} from "@/core/sync/GroupMessagingService";
import type { GroupInvitePolicy, GroupMemberRecord } from "@/core/types/models";
import { TYPOGRAPHY } from "@/theme/typography";
import { useTheme } from "@/theme/useTheme";

const EMPTY_MEMBERS: GroupMemberRecord[] = [];

export default function GroupInfoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors, isDark } = useTheme();

  const selfId = useAppStore((s) => s.profile?.id);
  const groupSummary = useGroupStore((s) =>
    s.groups.find((g) => g.group.id === id)
  );
  const members = useGroupStore((s) =>
    id ? (s.membersByGroup[id] ?? EMPTY_MEMBERS) : EMPTY_MEMBERS
  );
  const loadGroupDetail = useGroupStore((s) => s.loadGroupDetail);
  const refreshGroups = useGroupStore((s) => s.refreshGroups);
  const clearGroup = useGroupStore((s) => s.clearGroup);

  const trustedPeers = useConnectionStore((s) => s.trustedPeers);
  const activeSessions = useConnectionStore((s) => s.activeSessions);
  const userIdToEndpoint = useConnectionStore((s) => s.userIdToEndpoint);
  const outgoingPairRequests = useConnectionStore(
    (s) => s.outgoingPairRequests
  );
  const pairDeclinedCooldowns = useConnectionStore(
    (s) => s.pairDeclinedCooldowns
  );
  const inRangePeerEndpoints = useDiscoveryStore((s) => s.inRangePeerEndpoints);

  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editPolicy, setEditPolicy] = useState<GroupInvitePolicy>("ADMIN_ONLY");
  const [showAddPicker, setShowAddPicker] = useState(false);

  useEffect(() => {
    if (!id) return;
    void loadGroupDetail(id);
  }, [id, loadGroupDetail]);

  const group = groupSummary?.group;
  const visibleMembers = useMemo(
    () =>
      members.filter((m) => m.state === "ACTIVE" || m.state === "INVITED"),
    [members]
  );

  const myRole = selfId ? getEffectiveRole(members, selfId) : null;
  const canEdit =
    Boolean(group && group.localStatus === "ACTIVE") &&
    Boolean(
      myRole === "CREATOR" ||
        myRole === "ADMIN" ||
        group?.invitePolicy === "OPEN"
    );

  const addablePeers = useMemo(() => {
    const existingIds = new Set(visibleMembers.map((m) => m.userId));
    return trustedPeers.filter((p) => !existingIds.has(p.id));
  }, [trustedPeers, visibleMembers]);

  if (!group) {
    return (
      <View
        style={[
          styles.emptyContainer,
          { backgroundColor: colors.background },
        ]}
      >
        <StatusBar style={isDark ? "light" : "dark"} />
        <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
          Group not found.
        </Text>
      </View>
    );
  }

  const creatorName =
    members.find((m) => m.userId === group.creatorId)?.displayName ?? "Member";
  const isArchived =
    group.localStatus === "LEFT" || group.localStatus === "REMOVED";

  const startEdit = () => {
    setEditName(group.name);
    setEditPolicy(group.invitePolicy);
    setEditing(true);
  };

  const saveEdit = () => {
    void GroupMessagingService.updateGroupMeta(group.id, {
      name: editName,
      avatarValue: group.avatarValue ?? "👥",
      invitePolicy: editPolicy,
    }).then(() => setEditing(false));
  };

  const handlePairMember = (
    member: GroupMemberRecord,
    ignoreKeyMismatch = false
  ) => {
    void NetworkingCoordinator.sendPairRequest(member.userId, {
      sharedGroupId: group.id,
      sharedGroupName: group.name,
      ignoreKeyMismatch,
    }).then((result) => {
      if (result === "auto_accepted") {
        router.push(`/chat/${member.userId}`);
      } else if (result === "key_mismatch") {
        Alert.alert(
          "Key changed",
          `${member.displayName}'s key doesn't match ${group.name}. Verify in person.`,
          [
            { text: "Cancel", style: "cancel" },
            {
              text: "Request anyway",
              onPress: () => handlePairMember(member, true),
            },
          ]
        );
      } else if (result === "unsupported") {
        Alert.alert(
          "Update needed",
          `Ask ${member.displayName} to update Pulse to pair from a group.`
        );
      } else if (result === "offline") {
        Alert.alert(
          `${member.displayName} is offline`,
          "Move nearby to pair 1-to-1."
        );
      }
    });
  };

  const handleLeave = () => {
    Alert.alert(
      "Leave Group",
      `Leave "${group.name}"? Your device will keep existing history offline and tell other members you left.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Leave",
          style: "destructive",
          onPress: () => {
            void GroupMessagingService.leaveGroup(group.id).then(() => {
              router.back();
            });
          },
        },
      ]
    );
  };

  const handleDeleteLocal = () => {
    Alert.alert(
      "Delete Local History",
      `Permanently remove "${group.name}" and its messages from this phone?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            void (async () => {
              await GroupRepository.deleteGroupLocal(group.id);
              clearGroup(group.id);
              await refreshGroups();
              router.replace("/(tabs)/chats");
            })();
          },
        },
      ]
    );
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
    >
      <StatusBar style={isDark ? "light" : "dark"} />

      {/* Header Tile */}
      <View style={styles.hero}>
        <View
          style={[styles.avatar, { backgroundColor: colors.surfaceMuted }]}
        >
          <Text style={styles.avatarEmoji}>{group.avatarValue ?? "👥"}</Text>
        </View>

        {editing ? (
          <View style={styles.editBox}>
            <TextInput
              style={[
                styles.editInput,
                {
                  color: colors.textPrimary,
                  backgroundColor: colors.surface,
                },
              ]}
              value={editName}
              onChangeText={(t) =>
                setEditName(t.slice(0, MAX_GROUP_NAME_LENGTH))
              }
              maxLength={MAX_GROUP_NAME_LENGTH}
            />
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
              ).map((opt) => (
                <Pressable
                  key={opt.id}
                  onPress={() => setEditPolicy(opt.id)}
                  style={[
                    styles.policyBtn,
                    editPolicy === opt.id
                      ? { backgroundColor: colors.surface }
                      : null,
                  ]}
                >
                  <Text
                    style={[
                      styles.policyText,
                      {
                        color:
                          editPolicy === opt.id
                            ? colors.textPrimary
                            : colors.textSecondary,
                      },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.editActions}>
              <Pressable
                onPress={() => setEditing(false)}
                style={[
                  styles.smallBtn,
                  { backgroundColor: colors.surfaceMuted },
                ]}
              >
                <Text
                  style={[styles.smallBtnText, { color: colors.textPrimary }]}
                >
                  Cancel
                </Text>
              </Pressable>
              <Pressable
                onPress={saveEdit}
                style={[
                  styles.smallBtn,
                  { backgroundColor: colors.accent },
                ]}
              >
                <Text
                  style={[styles.smallBtnText, { color: colors.accentText }]}
                >
                  Save
                </Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <>
            <Text style={[styles.name, { color: colors.textPrimary }]}>
              {group.name}
            </Text>
            <Text style={[styles.metaSub, { color: colors.textSecondary }]}>
              Created by {creatorName} ·{" "}
              {group.invitePolicy === "OPEN" ? "Anyone can add" : "Admins only"}
            </Text>
            {canEdit ? (
              <Pressable
                onPress={startEdit}
                style={[
                  styles.editPill,
                  { backgroundColor: colors.surfaceMuted },
                ]}
              >
                <Ionicons
                  name="create-outline"
                  size={14}
                  color={colors.textPrimary}
                />
                <Text
                  style={[styles.editPillText, { color: colors.textPrimary }]}
                >
                  Edit group
                </Text>
              </Pressable>
            ) : null}
          </>
        )}
      </View>

      {/* Members Card */}
      <View style={[styles.card, { backgroundColor: colors.surface }]}>
        <View style={styles.cardHeader}>
          <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
            MEMBERS
          </Text>
          <Text style={[styles.counter, { color: colors.textSecondary }]}>
            {visibleMembers.length} / {MAX_GROUP_MEMBERS}
          </Text>
        </View>

        {visibleMembers.map((member) => {
          const isSelf = member.userId === selfId;
          const ep = userIdToEndpoint[member.userId];
          const isConnected = Boolean(
            ep && activeSessions[ep]?.handshakeComplete
          );
          const isInRange = Boolean(inRangePeerEndpoints[member.userId]);
          const statusLabel = isSelf
            ? "You"
            : member.state === "INVITED"
              ? member.inviteDelivered
                ? "Invite sent · waiting to accept"
                : "Pending · waiting to connect"
              : isConnected
                ? "Connected"
                : isInRange
                  ? "In range"
                  : "Offline";
          const statusColor = isSelf
            ? colors.textMuted
            : member.state === "INVITED"
              ? member.inviteDelivered
                ? colors.textSecondary
                : colors.warning
              : isConnected || isInRange
                ? colors.success
                : colors.textMuted;

          const canRemove =
            !isSelf &&
            !isArchived &&
            (myRole === "CREATOR" ||
              (myRole === "ADMIN" && member.role === "MEMBER"));
          const isGroupIntroduced =
            !isSelf &&
            member.state === "ACTIVE" &&
            member.trustSource === "GROUP_INTRODUCED";
          const outgoingPair = outgoingPairRequests[member.userId];
          const isPairDeclined = Boolean(pairDeclinedCooldowns[member.userId]);
          const pairChipLabel =
            outgoingPair?.status === "connecting"
              ? "Connecting…"
              : outgoingPair?.status === "pending"
                ? "Requested"
                : isPairDeclined
                  ? "Declined"
                  : isConnected || isInRange
                    ? "Pair"
                    : null;

          return (
            <Pressable
              key={member.userId}
              onPress={() => {
                if (isSelf) return;
                const buttons: Array<{
                  text: string;
                  style?: "default" | "cancel" | "destructive";
                  onPress?: () => void;
                }> = [];
                if (member.trustSource === "DIRECT_TOFU") {
                  buttons.push({
                    text: "Open 1-to-1 chat",
                    onPress: () => router.push(`/chat/${member.userId}`),
                  });
                  buttons.push({
                    text: "View peer info",
                    onPress: () => router.push(`/peer/${member.userId}`),
                  });
                } else if (isGroupIntroduced) {
                  if (outgoingPair) {
                    buttons.push({
                      text: "Cancel pair request",
                      style: "destructive",
                      onPress: () => {
                        void NetworkingCoordinator.cancelPairRequest(
                          member.userId
                        );
                      },
                    });
                  } else if (!isPairDeclined && (isConnected || isInRange)) {
                    buttons.push({
                      text: "Pair 1-to-1",
                      onPress: () => handlePairMember(member),
                    });
                  }
                }
                if (canRemove) {
                  buttons.push({
                    text: "Remove from group",
                    style: "destructive",
                    onPress: () => {
                      void GroupMessagingService.removeMember(
                        group.id,
                        member.userId
                      );
                    },
                  });
                }
                if (buttons.length === 0) return;
                buttons.push({ text: "Cancel", style: "cancel" });
                Alert.alert(
                  member.displayName,
                  isPairDeclined ? `${statusLabel} · Declined` : statusLabel,
                  buttons
                );
              }}
              style={({ pressed }) => [
                styles.memberRow,
                pressed ? styles.pressed : null,
              ]}
            >
              <View
                style={[
                  styles.memberAvatar,
                  { backgroundColor: colors.surfaceMuted },
                ]}
              >
                <Text style={styles.memberEmoji}>
                  {member.avatarValue ?? "👤"}
                </Text>
              </View>
              <View style={styles.memberMeta}>
                <View style={styles.memberNameRow}>
                  <Text
                    style={[styles.memberName, { color: colors.textPrimary }]}
                    numberOfLines={1}
                  >
                    {member.displayName}
                  </Text>
                  {member.role !== "MEMBER" ? (
                    <View
                      style={[
                        styles.rolePill,
                        { backgroundColor: colors.surfaceMuted },
                      ]}
                    >
                      <Text
                        style={[
                          styles.roleText,
                          { color: colors.textSecondary },
                        ]}
                      >
                        {member.role === "CREATOR" ? "Creator" : "Admin"}
                      </Text>
                    </View>
                  ) : null}
                  {member.keyMismatchWarning ? (
                    <Ionicons
                      name="warning"
                      size={14}
                      color={colors.warning}
                    />
                  ) : null}
                </View>
                <Text
                  style={[
                    styles.memberStatus,
                    { color: statusColor },
                  ]}
                >
                  {statusLabel}
                  {member.keyMismatchWarning ? " · Key changed" : ""}
                </Text>
              </View>

              {isGroupIntroduced && pairChipLabel ? (
                <Pressable
                  disabled={isPairDeclined}
                  onPress={(e) => {
                    e.stopPropagation();
                    if (outgoingPair) {
                      void NetworkingCoordinator.cancelPairRequest(
                        member.userId
                      );
                    } else if (!isPairDeclined) {
                      handlePairMember(member);
                    }
                  }}
                  style={({ pressed }) => [
                    styles.pairChip,
                    {
                      backgroundColor:
                        outgoingPair || isPairDeclined
                          ? colors.surfaceMuted
                          : colors.accentSoft,
                    },
                    isPairDeclined ? styles.pressed : null,
                    pressed && !isPairDeclined ? styles.pressed : null,
                  ]}
                >
                  <Text
                    style={[
                      styles.pairChipText,
                      {
                        color:
                          outgoingPair || isPairDeclined
                            ? colors.textSecondary
                            : colors.accent,
                      },
                    ]}
                  >
                    {pairChipLabel}
                  </Text>
                </Pressable>
              ) : null}
            </Pressable>
          );
        })}

        {canEdit &&
        visibleMembers.length < MAX_GROUP_MEMBERS &&
        addablePeers.length > 0 ? (
          <>
            <Pressable
              onPress={() => setShowAddPicker((v) => !v)}
              style={[
                styles.addMembersBtn,
                { backgroundColor: colors.surfaceMuted },
              ]}
            >
              <Ionicons name="person-add-outline" size={16} color={colors.textPrimary} />
              <Text
                style={[styles.addMembersText, { color: colors.textPrimary }]}
              >
                {showAddPicker ? "Hide peer list" : "Add members"}
              </Text>
            </Pressable>

            {showAddPicker ? (
              <>
                <Text
                  style={[styles.addHelperText, { color: colors.textMuted }]}
                >
                  Connected devices receive invites immediately; offline devices
                  receive them when connected.
                </Text>
                {addablePeers.map((peer) => {
                  const ep = userIdToEndpoint[peer.id];
                  const isConnected = Boolean(
                    ep && activeSessions[ep]?.handshakeComplete
                  );
                  const isInRange = Boolean(inRangePeerEndpoints[peer.id]);
                  const peerStatus = isConnected
                    ? "Connected · receives now"
                    : isInRange
                      ? "In range · connect first"
                      : "Offline · queued until connected";
                  const peerStatusColor = isConnected
                    ? colors.success
                    : isInRange
                      ? colors.warning
                      : colors.textMuted;

                  return (
                    <Pressable
                      key={peer.id}
                      onPress={() => {
                        void GroupMessagingService.addMembers(group.id, [peer]);
                      }}
                      style={[
                        styles.addRow,
                        { backgroundColor: colors.background },
                      ]}
                    >
                      <Text style={styles.memberEmoji}>
                        {peer.avatarValue ?? "🦊"}
                      </Text>
                      <View style={styles.addRowMeta}>
                        <Text
                          style={[
                            styles.memberName,
                            { color: colors.textPrimary },
                          ]}
                          numberOfLines={1}
                        >
                          {peer.displayName}
                        </Text>
                        <Text
                          style={[
                            styles.addRowStatus,
                            { color: peerStatusColor },
                          ]}
                          numberOfLines={1}
                        >
                          {peerStatus}
                        </Text>
                      </View>
                      <Text
                        style={[styles.inviteTag, { color: colors.accent }]}
                      >
                        + Invite
                      </Text>
                    </Pressable>
                  );
                })}
              </>
            ) : null}
          </>
        ) : null}
      </View>

      {/* Actions Card */}
      <View style={[styles.card, { backgroundColor: colors.surface }]}>
        <View style={styles.toggleRow}>
          <Text style={[styles.toggleLabel, { color: colors.textPrimary }]}>
            Mute notifications
          </Text>
          <Switch
            value={group.isMuted}
            onValueChange={(next) => {
              void GroupRepository.setGroupMuted(group.id, next).then(() =>
                refreshGroups()
              );
            }}
          />
        </View>

        {!isArchived ? (
          <Pressable
            onPress={handleLeave}
            style={({ pressed }) => [
              styles.dangerBtn,
              { backgroundColor: colors.dangerSoft },
              pressed ? styles.pressed : null,
            ]}
          >
            <Text style={[styles.dangerText, { color: colors.danger }]}>
              Leave Group
            </Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={handleDeleteLocal}
            style={({ pressed }) => [
              styles.dangerBtn,
              { backgroundColor: colors.dangerSoft },
              pressed ? styles.pressed : null,
            ]}
          >
            <Text style={[styles.dangerText, { color: colors.danger }]}>
              Delete Local History
            </Text>
          </Pressable>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 20, gap: 16, paddingBottom: 40 },
  emptyContainer: { flex: 1, alignItems: "center", justifyContent: "center" },
  emptyText: { fontSize: 15 },
  hero: { alignItems: "center", gap: 8, paddingTop: 4 },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarEmoji: { fontSize: 34 },
  name: { ...TYPOGRAPHY.detailTitle, textAlign: "center" },
  metaSub: { fontSize: 13 },
  editPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    marginTop: 4,
  },
  editPillText: { fontSize: 12, fontWeight: "700" },
  editBox: { width: "100%", gap: 10, marginTop: 4 },
  editInput: {
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 16,
    fontWeight: "600",
  },
  policyWrap: { flexDirection: "row", borderRadius: 12, padding: 4, gap: 4 },
  policyBtn: { flex: 1, paddingVertical: 8, borderRadius: 9, alignItems: "center" },
  policyText: { fontSize: 12, fontWeight: "600" },
  editActions: { flexDirection: "row", justifyContent: "center", gap: 10 },
  smallBtn: { paddingHorizontal: 18, paddingVertical: 9, borderRadius: 999 },
  smallBtnText: { fontSize: 13, fontWeight: "700" },
  card: {
    borderRadius: 22,
    padding: 16,
    gap: 10,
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
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sectionLabel: { fontSize: 11, fontWeight: "700", letterSpacing: 0.6 },
  counter: { fontSize: 12, fontWeight: "700", fontVariant: ["tabular-nums"] },
  memberRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 4 },
  memberAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  memberEmoji: { fontSize: 18 },
  memberMeta: { flex: 1, gap: 2 },
  memberNameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  memberName: { fontSize: 15, fontWeight: "700", flexShrink: 1 },
  rolePill: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 },
  roleText: { fontSize: 10, fontWeight: "700" },
  memberStatus: { fontSize: 12 },
  pairChip: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  pairChipText: {
    fontSize: 12,
    fontWeight: "700",
  },
  addMembersBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 11,
    borderRadius: 14,
    marginTop: 4,
  },
  addMembersText: { fontSize: 13, fontWeight: "700" },
  addRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
  },
  addHelperText: {
    fontSize: 12,
    lineHeight: 16,
    paddingHorizontal: 2,
  },
  addRowMeta: {
    flex: 1,
    gap: 1,
  },
  addRowStatus: {
    fontSize: 11.5,
  },
  inviteTag: { fontSize: 12, fontWeight: "700" },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 2,
  },
  toggleLabel: { fontSize: 15, fontWeight: "600" },
  dangerBtn: {
    paddingVertical: 13,
    borderRadius: 999,
    alignItems: "center",
  },
  dangerText: { fontSize: 14, fontWeight: "700" },
  pressed: { opacity: 0.78 },
});
