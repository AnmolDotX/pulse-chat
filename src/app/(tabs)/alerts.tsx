import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { NetworkingCoordinator } from "@/core/networking/NetworkingCoordinator";
import {
  useConnectionStore,
  type IncomingPairRequest,
} from "@/core/state/connectionStore";
import { useGroupStore } from "@/core/state/groupStore";
import { GroupMessagingService } from "@/core/sync/GroupMessagingService";
import { GroupSyncCoordinator } from "@/core/sync/GroupSyncCoordinator";
import { TYPOGRAPHY } from "@/theme/typography";
import { useTheme } from "@/theme/useTheme";

interface AcceptedRequestEntry {
  endpointId: string;
  displayName: string;
  avatarValue: string;
  status: "connecting" | "ready";
  peerUserId?: string;
}

function formatElapsed(timestamp: number): string {
  const diffSec = Math.floor((Date.now() - timestamp) / 1000);
  if (diffSec < 15) return "now";
  if (diffSec < 60) return `${diffSec}s`;
  const diffMin = Math.floor(diffSec / 60);
  return `${diffMin}m`;
}

export default function AlertsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const pendingMap = useConnectionStore((s) => s.pendingIncoming);
  const pendingPairMap = useConnectionStore((s) => s.pendingPairRequests);
  const pendingInvites = useGroupStore((s) => s.pendingInvites);
  const refreshPendingInvites = useGroupStore((s) => s.refreshPendingInvites);
  const [acceptedMap, setAcceptedMap] = useState<
    Record<string, AcceptedRequestEntry>
  >({});
  const acceptedMapRef = useRef(acceptedMap);
  const redirectedEndpointsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    acceptedMapRef.current = acceptedMap;
  }, [acceptedMap]);

  useEffect(() => {
    void refreshPendingInvites();
  }, [refreshPendingInvites]);

  const requests = useMemo(
    () => Object.values(pendingMap).sort((a, b) => b.receivedAt - a.receivedAt),
    [pendingMap]
  );
  const pairRequests = useMemo(
    () =>
      Object.values(pendingPairMap).sort((a, b) => b.receivedAt - a.receivedAt),
    [pendingPairMap]
  );
  const totalPending =
    requests.length + pairRequests.length + pendingInvites.length;
  const acceptedEntries = useMemo(
    () => Object.values(acceptedMap),
    [acceptedMap]
  );

  useEffect(() => {
    const unsub = NetworkingCoordinator.onPeerSessionReady(
      (peerUserId, epId) => {
        if (redirectedEndpointsRef.current.has(epId)) return;
        const entry = acceptedMapRef.current[epId];
        if (!entry) return;

        const remainingPending = Object.keys(
          useConnectionStore.getState().pendingIncoming
        ).length;

        if (remainingPending === 0) {
          redirectedEndpointsRef.current.add(epId);
          setAcceptedMap((prev) => {
            if (!prev[epId]) return prev;
            const next = { ...prev };
            delete next[epId];
            return next;
          });
          router.push(`/chat/${peerUserId}`);
          return;
        }

        setAcceptedMap((prev) => {
          const current = prev[epId];
          if (!current) return prev;
          return {
            ...prev,
            [epId]: { ...current, status: "ready", peerUserId },
          };
        });
      }
    );
    return unsub;
  }, [router]);

  const handleAccept = (req: (typeof requests)[number]) => {
    redirectedEndpointsRef.current.delete(req.endpointId);
    setAcceptedMap((prev) => ({
      ...prev,
      [req.endpointId]: {
        endpointId: req.endpointId,
        displayName: req.displayName,
        avatarValue: req.avatarValue,
        status: "connecting",
      },
    }));
    void NetworkingCoordinator.acceptIncoming(req.endpointId);
  };

  const commitAcceptPair = (
    pairReq: IncomingPairRequest,
    ignoreKeyMismatch = false
  ) => {
    void NetworkingCoordinator.acceptPairRequest(pairReq.peerUserId, {
      ignoreKeyMismatch,
    }).then((accepted) => {
      if (!accepted) return;
      const conn = useConnectionStore.getState();
      const remaining =
        Object.keys(conn.pendingIncoming).length +
        Object.keys(conn.pendingPairRequests).length +
        useGroupStore.getState().pendingInvites.length;
      if (remaining === 0) {
        router.push(`/chat/${pairReq.peerUserId}`);
      } else {
        setAcceptedMap((prev) => ({
          ...prev,
          [`pair-${pairReq.peerUserId}`]: {
            endpointId: `pair-${pairReq.peerUserId}`,
            displayName: pairReq.displayName,
            avatarValue: pairReq.avatarValue,
            status: "ready",
            peerUserId: pairReq.peerUserId,
          },
        }));
      }
    });
  };

  const handleAcceptPair = (pairReq: IncomingPairRequest) => {
    if (pairReq.keyMismatchWarning) {
      Alert.alert(
        "Key changed",
        `Key doesn't match ${pairReq.sharedGroupName ?? "group"}. Pair anyway?`,
        [
          {
            text: "Decline",
            style: "destructive",
            onPress: () =>
              void NetworkingCoordinator.declinePairRequest(
                pairReq.peerUserId,
                "KEY_MISMATCH"
              ),
          },
          {
            text: "Pair anyway",
            onPress: () => commitAcceptPair(pairReq, true),
          },
        ]
      );
      return;
    }
    commitAcceptPair(pairReq, false);
  };

  const bottomPadding = Math.max(insets.bottom + 10, 18) + 78;

  return (
    <SafeAreaView
      edges={["top"]}
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      <StatusBar style={isDark ? "light" : "dark"} />
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>
          Requests
        </Text>
        <View
          style={[styles.countBadge, { backgroundColor: colors.accentSoft }]}
        >
          <Text style={[styles.countText, { color: colors.accent }]}>
            {totalPending} pending
          </Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: bottomPadding },
        ]}
      >
        {acceptedEntries.map((entry, index) => {
          const showDivider =
            index < acceptedEntries.length - 1 ||
            pendingInvites.length > 0 ||
            pairRequests.length > 0 ||
            requests.length > 0;
          return (
            <View key={`accepted-${entry.endpointId}`} style={styles.requestRow}>
              <View
                style={[styles.avatar, { backgroundColor: colors.accentSoft }]}
              >
                <Text style={styles.avatarEmoji}>{entry.avatarValue}</Text>
              </View>

              <View
                style={[
                  styles.rowContent,
                  showDivider ? styles.rowDivider : null,
                ]}
              >
                <View style={styles.meta}>
                  <Text
                    style={[styles.requestTitle, { color: colors.textPrimary }]}
                    numberOfLines={1}
                  >
                    {entry.displayName}
                  </Text>
                  <Text
                    style={[styles.requestSub, { color: colors.textSecondary }]}
                  >
                    {entry.status === "ready"
                      ? "Connected"
                      : "Completing handshake…"}
                  </Text>
                </View>

                {entry.status === "ready" && entry.peerUserId ? (
                  <Pressable
                    onPress={() => router.push(`/chat/${entry.peerUserId}`)}
                    style={({ pressed }) => [
                      styles.openChatPill,
                      { backgroundColor: colors.accent },
                      pressed ? styles.pressed : null,
                    ]}
                  >
                    <Text
                      style={[styles.openChatText, { color: colors.accentText }]}
                    >
                      Open Chat →
                    </Text>
                  </Pressable>
                ) : (
                  <View
                    style={[
                      styles.connectingPill,
                      { backgroundColor: colors.surfaceMuted },
                    ]}
                  >
                    <ActivityIndicator size="small" color={colors.accent} />
                    <Text
                      style={[
                        styles.connectingText,
                        { color: colors.textSecondary },
                      ]}
                    >
                      Connecting…
                    </Text>
                  </View>
                )}
              </View>
            </View>
          );
        })}

        {pendingInvites.length > 0 ? (
          <>
            <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
              GROUP INVITES
            </Text>
            {pendingInvites.map((invite, index) => {
              const showDivider =
                index < pendingInvites.length - 1 ||
                pairRequests.length > 0 ||
                requests.length > 0;
              return (
                <View key={`invite-${invite.id}`} style={styles.requestRow}>
                  <View
                    style={[
                      styles.avatar,
                      { backgroundColor: colors.surfaceMuted },
                    ]}
                  >
                    <Text style={styles.avatarEmoji}>
                      {invite.avatarValue ?? "👥"}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.rowContent,
                      showDivider ? styles.rowDivider : null,
                    ]}
                  >
                    <View style={styles.meta}>
                      <Text
                        style={[
                          styles.requestTitle,
                          { color: colors.textPrimary },
                        ]}
                        numberOfLines={1}
                      >
                        {invite.name}
                      </Text>
                      <Text
                        style={[
                          styles.requestSub,
                          { color: colors.textSecondary },
                        ]}
                      >
                        Group invite · {formatElapsed(invite.updatedAt)}
                      </Text>
                    </View>

                    <View style={styles.actions}>
                      <Pressable
                        onPress={() => {
                          void GroupMessagingService.declineInvite(invite.id);
                        }}
                        style={({ pressed }) => [
                          styles.circleBtn,
                          { backgroundColor: colors.surfaceMuted },
                          pressed ? styles.pressed : null,
                        ]}
                      >
                        <Ionicons
                          name="close"
                          size={19}
                          color={colors.textSecondary}
                        />
                      </Pressable>

                      <Pressable
                        onPress={() => {
                          void (async () => {
                            await GroupMessagingService.acceptInvite(invite.id);
                            void GroupSyncCoordinator.syncGroupWithConnectedPeers(
                              invite.id
                            );
                            router.push(`/group/${invite.id}`);
                          })();
                        }}
                        style={({ pressed }) => [
                          styles.circleBtn,
                          { backgroundColor: colors.accent },
                          pressed ? styles.pressed : null,
                        ]}
                      >
                        <Ionicons
                          name="checkmark"
                          size={19}
                          color={colors.accentText}
                        />
                      </Pressable>
                    </View>
                  </View>
                </View>
              );
            })}
          </>
        ) : null}

        {requests.length === 0 &&
        pairRequests.length === 0 &&
        acceptedEntries.length === 0 &&
        pendingInvites.length === 0 ? (
          <View style={styles.emptyState}>
            <View
              style={[
                styles.emptyIcon,
                { backgroundColor: colors.surfaceMuted },
              ]}
            >
              <Ionicons
                name="person-add-outline"
                size={24}
                color={colors.textMuted}
              />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.textSecondary }]}>
              No pending requests
            </Text>
          </View>
        ) : (
          <>
            {pairRequests.map((pairReq, index) => {
              const showDivider =
                index < pairRequests.length - 1 || requests.length > 0;
              return (
                <View
                  key={`pair-${pairReq.peerUserId}`}
                  style={styles.requestRow}
                >
                  <View
                    style={[
                      styles.avatar,
                      { backgroundColor: colors.accentSoft },
                    ]}
                  >
                    <Text style={styles.avatarEmoji}>{pairReq.avatarValue}</Text>
                  </View>

                  <View
                    style={[
                      styles.rowContent,
                      showDivider ? styles.rowDivider : null,
                    ]}
                  >
                    <View style={styles.meta}>
                      <Text
                        style={[
                          styles.requestTitle,
                          { color: colors.textPrimary },
                        ]}
                        numberOfLines={1}
                      >
                        {pairReq.displayName} wants to pair 1-to-1
                      </Text>
                      <Text
                        style={[
                          styles.requestSub,
                          { color: colors.textSecondary },
                        ]}
                        numberOfLines={1}
                      >
                        {pairReq.sharedGroupName
                          ? `via ${pairReq.sharedGroupName} · `
                          : ""}
                        {formatElapsed(pairReq.receivedAt)}
                      </Text>
                      {pairReq.keyMismatchWarning ? (
                        <View style={styles.warningRow}>
                          <Ionicons
                            name="warning"
                            size={12}
                            color={colors.warning}
                          />
                          <Text
                            style={[
                              styles.warningLabel,
                              { color: colors.warning },
                            ]}
                          >
                            Key changed
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    <View style={styles.actions}>
                      <Pressable
                        onPress={() =>
                          void NetworkingCoordinator.declinePairRequest(
                            pairReq.peerUserId
                          )
                        }
                        style={({ pressed }) => [
                          styles.circleBtn,
                          { backgroundColor: colors.surfaceMuted },
                          pressed ? styles.pressed : null,
                        ]}
                      >
                        <Ionicons
                          name="close"
                          size={19}
                          color={colors.textSecondary}
                        />
                      </Pressable>

                      <Pressable
                        onPress={() => handleAcceptPair(pairReq)}
                        style={({ pressed }) => [
                          styles.circleBtn,
                          { backgroundColor: colors.accentSoft },
                          pressed ? styles.pressed : null,
                        ]}
                      >
                        <Ionicons
                          name="checkmark"
                          size={19}
                          color={colors.accent}
                        />
                      </Pressable>
                    </View>
                  </View>
                </View>
              );
            })}

            {requests.map((req, index) => {
              const showDivider = index < requests.length - 1;
              return (
                <View key={req.endpointId} style={styles.requestRow}>
                  <View
                    style={[
                      styles.avatar,
                      { backgroundColor: colors.accentSoft },
                    ]}
                  >
                    <Text style={styles.avatarEmoji}>{req.avatarValue}</Text>
                  </View>

                  <View
                    style={[
                      styles.rowContent,
                      showDivider ? styles.rowDivider : null,
                    ]}
                  >
                    <View style={styles.meta}>
                      <Text
                        style={[
                          styles.requestTitle,
                          { color: colors.textPrimary },
                        ]}
                        numberOfLines={1}
                      >
                        {req.displayName} wants to connect
                      </Text>
                      <Text
                        style={[
                          styles.requestSub,
                          { color: colors.textSecondary },
                        ]}
                      >
                        Code: {req.authenticationDigits} ·{" "}
                        {formatElapsed(req.receivedAt)}
                      </Text>
                    </View>

                    <View style={styles.actions}>
                      <Pressable
                        onPress={() =>
                          void NetworkingCoordinator.declineIncoming(
                            req.endpointId
                          )
                        }
                        style={({ pressed }) => [
                          styles.circleBtn,
                          { backgroundColor: colors.surfaceMuted },
                          pressed ? styles.pressed : null,
                        ]}
                      >
                        <Ionicons
                          name="close"
                          size={19}
                          color={colors.textSecondary}
                        />
                      </Pressable>

                      <Pressable
                        onPress={() => handleAccept(req)}
                        style={({ pressed }) => [
                          styles.circleBtn,
                          { backgroundColor: colors.accentSoft },
                          pressed ? styles.pressed : null,
                        ]}
                      >
                        <Ionicons
                          name="checkmark"
                          size={19}
                          color={colors.accent}
                        />
                      </Pressable>
                    </View>
                  </View>
                </View>
              );
            })}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 14,
    gap: 12,
  },
  title: {
    flex: 1,
    ...TYPOGRAPHY.screenTitle,
  },
  countBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  countText: {
    fontSize: 12,
    fontWeight: "600",
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.6,
    marginTop: 10,
    marginBottom: 4,
    paddingHorizontal: 18,
  },
  content: {
    paddingTop: 2,
  },
  emptyState: {
    marginTop: 64,
    paddingHorizontal: 20,
    alignItems: "center",
    gap: 10,
  },
  emptyIcon: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: "600",
  },
  requestRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 18,
    gap: 13,
  },
  rowContent: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingRight: 18,
    paddingVertical: 14,
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(255, 255, 255, 0.07)",
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarEmoji: {
    fontSize: 22,
  },
  meta: {
    flex: 1,
    gap: 3,
  },
  requestTitle: {
    fontSize: 15,
    fontWeight: "600",
  },
  requestSub: {
    fontSize: 12,
    fontVariant: ["tabular-nums"],
  },
  warningRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 2,
  },
  warningLabel: {
    fontSize: 11,
    fontWeight: "700",
  },
  actions: {
    flexDirection: "row",
    gap: 8,
  },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  connectingPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  connectingText: {
    fontSize: 12,
    fontWeight: "600",
  },
  openChatPill: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
  },
  openChatText: {
    fontSize: 12,
    fontWeight: "600",
  },
  pressed: {
    opacity: 0.75,
  },
});
