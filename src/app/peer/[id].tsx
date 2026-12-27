import { useEffect, useState } from "react";
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { GroupRepository } from "@/core/database/repositories/GroupRepository";
import { NetworkingCoordinator } from "@/core/networking/NetworkingCoordinator";
import { useConnectionStore } from "@/core/state/connectionStore";
import { useDiscoveryStore } from "@/core/state/discoveryStore";
import type { GroupRecord } from "@/core/types/models";
import { TYPOGRAPHY } from "@/theme/typography";
import { useTheme } from "@/theme/useTheme";

function formatSharedGroupSummary(groups: GroupRecord[]): string {
  if (groups.length === 0) return "";
  if (groups.length === 1) {
    return `In 1 shared group: ${groups[0].name}`;
  }
  if (groups.length === 2) {
    return `In 2 shared groups: ${groups[0].name}, ${groups[1].name}`;
  }
  return `In ${groups.length} shared groups: ${groups[0].name}, ${groups[1].name} +${groups.length - 2}`;
}

export default function PeerDetailSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const [sharedGroups, setSharedGroups] = useState<GroupRecord[]>([]);
  const [activeSheet, setActiveSheet] = useState<"disconnect" | "forget" | null>(
    null
  );
  const [busyAction, setBusyAction] = useState(false);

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

  useEffect(() => {
    if (!id) return;
    let mounted = true;
    void GroupRepository.getSharedActiveGroupsWithPeer(id).then((groups) => {
      if (mounted) setSharedGroups(groups);
    });
    return () => {
      mounted = false;
    };
  }, [id]);

  if (!peer) {
    return (
      <View
        style={[
          styles.emptyContainer,
          { backgroundColor: colors.background },
        ]}
      >
        <StatusBar style={isDark ? "light" : "dark"} />
        <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
          Peer not found.
        </Text>
        <Pressable
          style={[
            styles.secondaryBtn,
            { backgroundColor: colors.surfaceMuted },
          ]}
          onPress={() => router.back()}
        >
          <Text
            style={[styles.secondaryBtnText, { color: colors.textPrimary }]}
          >
            Close
          </Text>
        </Pressable>
      </View>
    );
  }

  const isConnected = Boolean(activeSession?.handshakeComplete);
  const isInRange = Boolean(inRangeEndpointId);

  const sharedSummary = formatSharedGroupSummary(sharedGroups);

  const runForget = (scope: "DIRECT_ONLY" | "ALL") => {
    if (busyAction) return;
    setBusyAction(true);
    void NetworkingCoordinator.forgetPeer(peer.id, scope)
      .then(() => {
        setActiveSheet(null);
        router.back();
      })
      .catch((error: unknown) => {
        setActiveSheet(null);
        Alert.alert(
          "Forget Failed",
          error instanceof Error ? error.message : "Could not remove device."
        );
      })
      .finally(() => {
        setBusyAction(false);
      });
  };

  const handleDisconnectPress = () => {
    void GroupRepository.getSharedActiveGroupsWithPeer(peer.id).then(
      (groups) => {
        setSharedGroups(groups);
        if (groups.length > 0) {
          setActiveSheet("disconnect");
        } else {
          void NetworkingCoordinator.disconnectPeer(peer.id);
        }
      }
    );
  };

  const handleForgetPress = () => {
    void GroupRepository.getSharedActiveGroupsWithPeer(peer.id).then(
      (groups) => {
        setSharedGroups(groups);
        if (groups.length > 0) {
          setActiveSheet("forget");
          return;
        }
        Alert.alert(
          `Forget ${peer.displayName}?`,
          "Deletes 1-to-1 chat and unpairs both devices.",
          [
            { text: "Cancel", style: "cancel" },
            {
              text: "Forget",
              style: "destructive",
              onPress: () => runForget("ALL"),
            },
          ]
        );
      }
    );
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
    >
      <StatusBar style={isDark ? "light" : "dark"} />
      <View style={styles.hero}>
        <View
          style={[styles.avatar, { backgroundColor: colors.accentSoft }]}
        >
          <Text style={styles.avatarEmoji}>{peer.avatarValue ?? "🦊"}</Text>
        </View>
        <Text style={[styles.name, { color: colors.textPrimary }]}>
          {peer.displayName}
        </Text>
        <View
          style={[
            styles.statusPill,
            {
              backgroundColor:
                isConnected || isInRange
                  ? colors.successSoft
                  : colors.surfaceMuted,
            },
          ]}
        >
          <View
            style={[
              styles.statusDot,
              {
                backgroundColor:
                  isConnected || isInRange ? colors.success : colors.textMuted,
              },
            ]}
          />
          <Text
            style={[
              styles.statusLabel,
              {
                color:
                  isConnected || isInRange
                    ? colors.success
                    : colors.textSecondary,
              },
            ]}
          >
            {isConnected ? "Connected" : isInRange ? "In range" : "Offline"}
          </Text>
        </View>
        {sharedSummary ? (
          <Text
            style={[styles.sharedSub, { color: colors.textSecondary }]}
            numberOfLines={1}
          >
            {sharedSummary}
          </Text>
        ) : null}
      </View>

      {activeSession?.keyMismatchWarning ? (
        <View
          style={[styles.warningCard, { backgroundColor: colors.dangerSoft }]}
        >
          <Ionicons name="warning" size={18} color={colors.danger} />
          <Text style={[styles.warningText, { color: colors.danger }]}>
            Security warning: this peer presented a different public key than
            when you first connected.
          </Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        {!isConnected && isInRange && inRangeEndpointId ? (
          <Pressable
            onPress={() => {
              void NetworkingCoordinator.requestConnection(
                inRangeEndpointId
              ).catch((error: unknown) => {
                Alert.alert(
                  "Reconnect Failed",
                  error instanceof Error
                    ? error.message
                    : "Could not reconnect. Make sure the device is still in range."
                );
              });
            }}
            style={({ pressed }) => [
              styles.primaryBtn,
              { backgroundColor: colors.accent },
              pressed ? styles.pressed : null,
            ]}
          >
            <Text style={[styles.primaryBtnText, { color: colors.accentText }]}>
              Reconnect
            </Text>
          </Pressable>
        ) : null}

        {isConnected ? (
          <Pressable
            onPress={handleDisconnectPress}
            style={({ pressed }) => [
              styles.secondaryBtn,
              { backgroundColor: colors.surfaceMuted },
              pressed ? styles.pressed : null,
            ]}
          >
            <Text
              style={[styles.secondaryBtnText, { color: colors.textPrimary }]}
            >
              Disconnect
            </Text>
          </Pressable>
        ) : null}

        <Pressable
          onPress={handleForgetPress}
          style={({ pressed }) => [
            styles.dangerBtn,
            { backgroundColor: colors.dangerSoft },
            pressed ? styles.pressed : null,
          ]}
        >
          <Text style={[styles.dangerBtnText, { color: colors.danger }]}>
            Forget Device
          </Text>
        </Pressable>
      </View>

      <Modal
        visible={activeSheet !== null}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!busyAction) setActiveSheet(null);
        }}
      >
        <Pressable
          style={styles.sheetBackdrop}
          onPress={() => {
            if (!busyAction) setActiveSheet(null);
          }}
        >
          <Pressable
            style={[styles.sheetCard, { backgroundColor: colors.surface }]}
            onPress={(e) => e.stopPropagation()}
          >
            <View
              style={[styles.sheetHandle, { backgroundColor: colors.border }]}
            />

            {activeSheet === "disconnect" ? (
              <>
                <Text
                  style={[styles.sheetTitle, { color: colors.textPrimary }]}
                >
                  Disconnect {peer.displayName}?
                </Text>
                <Text
                  style={[
                    styles.sheetSubtitle,
                    { color: colors.textSecondary },
                  ]}
                >
                  {sharedSummary}
                </Text>
                <Text
                  style={[styles.sheetNote, { color: colors.textMuted }]}
                >
                  Pauses direct & group sync until you reconnect.
                </Text>

                <View style={styles.sheetActions}>
                  <Pressable
                    disabled={busyAction}
                    onPress={() => {
                      setActiveSheet(null);
                      void NetworkingCoordinator.disconnectPeer(peer.id);
                    }}
                    style={({ pressed }) => [
                      styles.sheetOptionBtn,
                      { backgroundColor: colors.accent },
                      pressed ? styles.pressed : null,
                    ]}
                  >
                    <Text
                      style={[
                        styles.sheetOptionTitle,
                        { color: colors.accentText },
                      ]}
                    >
                      Disconnect for now
                    </Text>
                  </Pressable>

                  <Pressable
                    disabled={busyAction}
                    onPress={() => setActiveSheet(null)}
                    style={({ pressed }) => [
                      styles.sheetCancelBtn,
                      { backgroundColor: colors.surfaceMuted },
                      pressed ? styles.pressed : null,
                    ]}
                  >
                    <Text
                      style={[
                        styles.sheetOptionTitle,
                        { color: colors.textPrimary },
                      ]}
                    >
                      Cancel
                    </Text>
                  </Pressable>
                </View>
              </>
            ) : activeSheet === "forget" ? (
              <>
                <Text
                  style={[styles.sheetTitle, { color: colors.textPrimary }]}
                >
                  Forget {peer.displayName}?
                </Text>
                <Text
                  style={[
                    styles.sheetSubtitle,
                    { color: colors.textSecondary },
                  ]}
                >
                  {sharedSummary}
                </Text>

                <View style={styles.sheetActions}>
                  <Pressable
                    disabled={busyAction}
                    onPress={() => {
                      setActiveSheet(null);
                      void NetworkingCoordinator.disconnectPeer(peer.id);
                    }}
                    style={({ pressed }) => [
                      styles.sheetOptionRow,
                      { backgroundColor: colors.surfaceMuted },
                      pressed ? styles.pressed : null,
                    ]}
                  >
                    <Text
                      style={[
                        styles.sheetOptionTitle,
                        { color: colors.textPrimary },
                      ]}
                    >
                      Disconnect temporarily
                    </Text>
                    <Text
                      style={[
                        styles.sheetOptionSub,
                        { color: colors.textSecondary },
                      ]}
                    >
                      Pause link; keep chat & groups
                    </Text>
                  </Pressable>

                  <Pressable
                    disabled={busyAction}
                    onPress={() => runForget("DIRECT_ONLY")}
                    style={({ pressed }) => [
                      styles.sheetOptionRow,
                      { backgroundColor: colors.dangerSoft },
                      pressed ? styles.pressed : null,
                    ]}
                  >
                    <Text
                      style={[
                        styles.sheetOptionTitle,
                        { color: colors.danger },
                      ]}
                    >
                      Forget 1-to-1 only
                    </Text>
                    <Text
                      style={[
                        styles.sheetOptionSub,
                        { color: colors.danger },
                      ]}
                    >
                      Delete DM history; stay in{" "}
                      {sharedGroups.length === 1 ? "group" : "groups"}
                    </Text>
                  </Pressable>

                  <Pressable
                    disabled={busyAction}
                    onPress={() => runForget("ALL")}
                    style={({ pressed }) => [
                      styles.sheetOptionRow,
                      { backgroundColor: colors.danger },
                      pressed ? styles.pressed : null,
                    ]}
                  >
                    <Text style={[styles.sheetOptionTitle, { color: "#FFFFFF" }]}>
                      Forget & leave{" "}
                      {sharedGroups.length === 1 ? "group" : "groups"}
                    </Text>
                    <Text
                      style={[
                        styles.sheetOptionSub,
                        { color: "rgba(255,255,255,0.85)" },
                      ]}
                    >
                      Delete DMs & leave{" "}
                      {sharedGroups.length === 1
                        ? sharedGroups[0].name
                        : `${sharedGroups.length} groups`}
                    </Text>
                  </Pressable>

                  <Pressable
                    disabled={busyAction}
                    onPress={() => setActiveSheet(null)}
                    style={({ pressed }) => [
                      styles.sheetCancelBtn,
                      { backgroundColor: colors.surfaceMuted },
                      pressed ? styles.pressed : null,
                    ]}
                  >
                    <Text
                      style={[
                        styles.sheetOptionTitle,
                        { color: colors.textPrimary },
                      ]}
                    >
                      Cancel
                    </Text>
                  </Pressable>
                </View>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 20,
    gap: 16,
    paddingBottom: 36,
  },
  emptyContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  emptyText: {
    fontSize: 16,
  },
  hero: {
    alignItems: "center",
    gap: 10,
    paddingTop: 6,
  },
  avatar: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarEmoji: {
    fontSize: 36,
  },
  name: {
    ...TYPOGRAPHY.detailTitle,
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusLabel: {
    fontSize: 12,
    fontWeight: "700",
  },
  sharedSub: {
    fontSize: 12.5,
    fontWeight: "500",
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.48)",
    justifyContent: "flex-end",
  },
  sheetCard: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
    gap: 6,
  },
  sheetHandle: {
    alignSelf: "center",
    width: 38,
    height: 4,
    borderRadius: 2,
    marginBottom: 8,
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: "600",
    letterSpacing: -0.2,
  },
  sheetSubtitle: {
    fontSize: 13.5,
    fontWeight: "600",
  },
  sheetNote: {
    fontSize: 12.5,
    marginTop: 2,
  },
  sheetActions: {
    marginTop: 12,
    gap: 8,
  },
  sheetOptionRow: {
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 2,
  },
  sheetOptionBtn: {
    borderRadius: 999,
    paddingVertical: 13,
    alignItems: "center",
  },
  sheetCancelBtn: {
    borderRadius: 999,
    paddingVertical: 13,
    alignItems: "center",
    marginTop: 2,
  },
  sheetOptionTitle: {
    fontSize: 14.5,
    fontWeight: "700",
  },
  sheetOptionSub: {
    fontSize: 12,
    fontWeight: "500",
  },
  warningCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 16,
    padding: 14,
  },
  warningText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 18,
  },
  actions: {
    gap: 10,
  },
  primaryBtn: {
    paddingVertical: 14,
    borderRadius: 999,
    alignItems: "center",
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: "700",
  },
  secondaryBtn: {
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 999,
    alignItems: "center",
  },
  secondaryBtnText: {
    fontSize: 15,
    fontWeight: "700",
  },
  dangerBtn: {
    paddingVertical: 14,
    borderRadius: 999,
    alignItems: "center",
  },
  dangerBtnText: {
    fontSize: 15,
    fontWeight: "700",
  },
  pressed: {
    opacity: 0.78,
  },
});
