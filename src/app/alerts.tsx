import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView } from "react-native-safe-area-context";
import { NetworkingCoordinator } from "@/core/networking/NetworkingCoordinator";
import { useConnectionStore } from "@/core/state/connectionStore";
import { useGroupStore } from "@/core/state/groupStore";
import { GroupMessagingService } from "@/core/sync/GroupMessagingService";
import { GroupSyncCoordinator } from "@/core/sync/GroupSyncCoordinator";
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
  const { colors, isDark } = useTheme();
  const pendingMap = useConnectionStore((s) => s.pendingIncoming);
  const pendingInvites = useGroupStore((s) => s.pendingInvites);
  const refreshPendingInvites = useGroupStore((s) => s.refreshPendingInvites);
  const [acceptedMap, setAcceptedMap] = useState<
    Record<string, AcceptedRequestEntry>
  >({});

  useEffect(() => {
    void refreshPendingInvites();
  }, [refreshPendingInvites]);

  const requests = useMemo(
    () => Object.values(pendingMap).sort((a, b) => b.receivedAt - a.receivedAt),
    [pendingMap]
  );
  const totalPending = requests.length + pendingInvites.length;
  const acceptedEntries = useMemo(
    () => Object.values(acceptedMap),
    [acceptedMap]
  );

  useEffect(() => {
    const unsub = NetworkingCoordinator.onPeerSessionReady(
      (peerUserId, epId) => {
        setAcceptedMap((prev) => {
          const entry = prev[epId];
          if (!entry) return prev;
          const remainingPending = Object.keys(
            useConnectionStore.getState().pendingIncoming
          ).length;
          if (remainingPending === 0) {
            queueMicrotask(() => {
              router.replace(`/chat/${peerUserId}`);
            });
            return prev;
          }
          return {
            ...prev,
            [epId]: { ...entry, status: "ready", peerUserId },
          };
        });
      }
    );
    return unsub;
  }, [router]);

  const handleAccept = (req: (typeof requests)[number]) => {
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

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      <StatusBar style={isDark ? "light" : "dark"} />
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          style={({ pressed }) => [
            styles.closeButton,
            { backgroundColor: colors.surface },
            pressed ? styles.pressed : null,
          ]}
        >
          <Ionicons name="chevron-back" size={20} color={colors.textPrimary} />
        </Pressable>
        <Text style={[styles.title, { color: colors.textPrimary }]}>Alerts</Text>
        <View
          style={[styles.countBadge, { backgroundColor: colors.accentSoft }]}
        >
          <Text style={[styles.countText, { color: colors.accent }]}>
            {totalPending} pending
          </Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {acceptedEntries.map((entry) => (
          <View
            key={`accepted-${entry.endpointId}`}
            style={[styles.requestCard, { backgroundColor: colors.surface }]}
          >
            <View
              style={[styles.avatar, { backgroundColor: colors.accentSoft }]}
            >
              <Text style={styles.avatarEmoji}>{entry.avatarValue}</Text>
            </View>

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
                {entry.status === "ready" ? "Connected" : "Completing handshake…"}
              </Text>
            </View>

            {entry.status === "ready" && entry.peerUserId ? (
              <Pressable
                onPress={() => router.replace(`/chat/${entry.peerUserId}`)}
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
        ))}

        {pendingInvites.length > 0 ? (
          <>
            <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
              GROUP INVITES
            </Text>
            {pendingInvites.map((invite) => (
              <View
                key={`invite-${invite.id}`}
                style={[styles.requestCard, { backgroundColor: colors.surface }]}
              >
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

                <View style={styles.meta}>
                  <Text
                    style={[styles.requestTitle, { color: colors.textPrimary }]}
                    numberOfLines={1}
                  >
                    {invite.name}
                  </Text>
                  <Text
                    style={[styles.requestSub, { color: colors.textSecondary }]}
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
                        router.replace(`/group/${invite.id}`);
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
            ))}
          </>
        ) : null}

        {requests.length === 0 &&
        acceptedEntries.length === 0 &&
        pendingInvites.length === 0 ? (
          <View
            style={[styles.emptyCard, { backgroundColor: colors.surface }]}
          >
            <View
              style={[
                styles.emptyIcon,
                { backgroundColor: colors.surfaceMuted },
              ]}
            >
              <Ionicons
                name="notifications-off-outline"
                size={28}
                color={colors.textMuted}
              />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
              No pending requests
            </Text>
            <Text
              style={[styles.emptySubtitle, { color: colors.textSecondary }]}
            >
              When a nearby Pulse user taps your avatar on the Radar, their
              connection request will appear here.
            </Text>
          </View>
        ) : (
          requests.map((req) => (
            <View
              key={req.endpointId}
              style={[styles.requestCard, { backgroundColor: colors.surface }]}
            >
              <View
                style={[styles.avatar, { backgroundColor: colors.accentSoft }]}
              >
                <Text style={styles.avatarEmoji}>{req.avatarValue}</Text>
              </View>

              <View style={styles.meta}>
                <Text
                  style={[styles.requestTitle, { color: colors.textPrimary }]}
                  numberOfLines={1}
                >
                  {req.displayName} wants to connect
                </Text>
                <Text
                  style={[styles.requestSub, { color: colors.textSecondary }]}
                >
                  Code: {req.authenticationDigits} ·{" "}
                  {formatElapsed(req.receivedAt)}
                </Text>
              </View>

              <View style={styles.actions}>
                <Pressable
                  onPress={() =>
                    void NetworkingCoordinator.declineIncoming(req.endpointId)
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
                  <Ionicons name="checkmark" size={19} color={colors.accent} />
                </Pressable>
              </View>
            </View>
          ))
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
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 14,
    gap: 12,
  },
  closeButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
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
  title: {
    flex: 1,
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  countBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  countText: {
    fontSize: 12,
    fontWeight: "700",
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.6,
    marginTop: 4,
    marginLeft: 4,
  },
  content: {
    paddingHorizontal: 18,
    paddingBottom: 32,
    gap: 12,
  },
  emptyCard: {
    marginTop: 48,
    borderRadius: 24,
    padding: 28,
    alignItems: "center",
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
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "700",
  },
  emptySubtitle: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
  },
  requestCard: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 20,
    padding: 14,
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
    fontWeight: "700",
  },
  requestSub: {
    fontSize: 12,
    fontVariant: ["tabular-nums"],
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
    fontWeight: "700",
  },
  pressed: {
    opacity: 0.75,
  },
});
