import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useConnectionStore } from "@/core/state/connectionStore";
import { useDiscoveryStore } from "@/core/state/discoveryStore";
import { useTheme } from "@/theme/useTheme";

export default function ChatsScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const trustedPeers = useConnectionStore((s) => s.trustedPeers);
  const activeSessions = useConnectionStore((s) => s.activeSessions);
  const userIdToEndpoint = useConnectionStore((s) => s.userIdToEndpoint);
  const inRangePeerEndpoints = useDiscoveryStore((s) => s.inRangePeerEndpoints);

  const bottomPadding = Math.max(insets.bottom, 12) + 84;

  return (
    <SafeAreaView
      edges={["top"]}
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      <StatusBar style={isDark ? "light" : "dark"} />
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: bottomPadding },
        ]}
      >
        <Text style={[styles.title, { color: colors.textPrimary }]}>
          Messages
        </Text>

        {trustedPeers.length === 0 ? (
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
              No conversations yet
            </Text>
            <Text style={[styles.cardBody, { color: colors.textSecondary }]}>
              Connect with a nearby Pulse user on the Radar tab. Once connected,
              they will appear here. Full 1-to-1 messaging arrives in Stage 3.
            </Text>
          </View>
        ) : (
          trustedPeers.map((peer) => {
            const activeEp = userIdToEndpoint[peer.id];
            const isConnected = Boolean(
              activeEp && activeSessions[activeEp]?.handshakeComplete
            );
            const isInRange = Boolean(inRangePeerEndpoints[peer.id]);

            return (
              <Pressable
                key={peer.id}
                onPress={() => router.push(`/peer/${peer.id}`)}
                style={({ pressed }) => [
                  styles.peerCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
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
                    {peer.avatarValue ?? "🦊"}
                  </Text>
                  <View
                    style={[
                      styles.statusDot,
                      {
                        borderColor: colors.surface,
                        backgroundColor:
                          isConnected || isInRange
                            ? colors.success
                            : colors.textMuted,
                      },
                    ]}
                  />
                </View>

                <View style={styles.meta}>
                  <Text
                    style={[styles.peerName, { color: colors.textPrimary }]}
                    numberOfLines={1}
                  >
                    {peer.displayName}
                  </Text>
                  <Text
                    style={[
                      styles.peerPreview,
                      { color: colors.textSecondary },
                    ]}
                  >
                    {isConnected
                      ? "Connected · Chat arrives in Stage 3"
                      : isInRange
                        ? "In range · Tap to view or reconnect"
                        : "Offline · Tap to view peer info"}
                  </Text>
                </View>

                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={colors.textMuted}
                />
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
    marginBottom: 4,
  },
  card: {
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    gap: 6,
  },
  cardTitle: { fontSize: 16, fontWeight: "700" },
  cardBody: { fontSize: 14, lineHeight: 20 },
  peerCard: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    gap: 12,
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
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
  },
  meta: { flex: 1, gap: 2 },
  peerName: { fontSize: 16, fontWeight: "700" },
  peerPreview: { fontSize: 13 },
  pressed: { opacity: 0.78 },
});
