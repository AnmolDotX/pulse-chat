import {
  Alert,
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
import { IdentityService } from "@/core/security/IdentityService";
import { useConnectionStore } from "@/core/state/connectionStore";
import { useDiscoveryStore } from "@/core/state/discoveryStore";
import { useTheme } from "@/theme/useTheme";

export default function PeerDetailSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors, isDark } = useTheme();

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
  const fingerprint = IdentityService.formatPublicKeyFingerprint(
    peer.publicKey ?? ""
  );

  const handleForget = () => {
    void (async () => {
      const sharedGroups = await GroupRepository.getSharedActiveGroupsWithPeer(
        peer.id
      );
      const sharedNote =
        sharedGroups.length > 0
          ? `\n\nYou share ${sharedGroups.length} active group${sharedGroups.length === 1 ? "" : "s"} with ${peer.displayName}. Shared group history will stay intact.`
          : "";
      Alert.alert(
        "Forget Device",
        `Remove ${peer.displayName} from Connected devices? They will appear on Radar again if nearby.${sharedNote}`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Forget",
            style: "destructive",
            onPress: () => {
              void NetworkingCoordinator.forgetPeer(peer.id)
                .then(() => {
                  router.back();
                })
                .catch((error: unknown) => {
                  Alert.alert(
                    "Forget Failed",
                    error instanceof Error
                      ? error.message
                      : "Could not remove device."
                  );
                });
            },
          },
        ]
      );
    })();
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

      <View style={[styles.card, { backgroundColor: colors.surface }]}>
        <Text style={[styles.label, { color: colors.textMuted }]}>
          Peer UUID
        </Text>
        <Text
          style={[styles.valueMono, { color: colors.textPrimary }]}
          selectable
        >
          {peer.id}
        </Text>
        <View
          style={[styles.divider, { backgroundColor: colors.surfaceMuted }]}
        />
        <Text style={[styles.label, { color: colors.textMuted }]}>
          Public Key Fingerprint (TOFU)
        </Text>
        <Text
          style={[styles.fingerprint, { color: colors.accent }]}
          selectable
        >
          {fingerprint}
        </Text>
      </View>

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
            onPress={() => {
              void NetworkingCoordinator.disconnectPeer(peer.id);
            }}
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
          onPress={handleForget}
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
    fontSize: 24,
    fontWeight: "800",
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
  card: {
    borderRadius: 20,
    padding: 16,
    gap: 8,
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
  label: {
    fontSize: 12,
    fontWeight: "600",
  },
  valueMono: {
    fontSize: 12,
    fontFamily: "monospace",
  },
  fingerprint: {
    fontSize: 15,
    fontWeight: "700",
    fontFamily: "monospace",
  },
  divider: {
    height: 1,
    marginVertical: 4,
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
