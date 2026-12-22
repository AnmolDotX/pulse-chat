import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useConnectionStore } from "@/core/state/connectionStore";
import { useDiscoveryStore } from "@/core/state/discoveryStore";
import { useTheme } from "@/theme/useTheme";

const EXPANDED_CONTENT_HEIGHT = 240;
const SPRING_CONFIG = { damping: 22, stiffness: 260, mass: 0.8 };

function formatRelativeTime(timestamp: number | null): string {
  if (!timestamp) return "Offline";
  const diffSec = Math.floor((Date.now() - timestamp) / 1000);
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

interface ConnectedDevicesSheetProps {
  sheetProgress: SharedValue<number>;
  onReconnect: (endpointId: string) => void;
}

export function ConnectedDevicesSheet({
  sheetProgress,
  onReconnect,
}: ConnectedDevicesSheetProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const dragStartProgress = useSharedValue(0);
  const chipBorderColor = isDark
    ? "rgba(255, 255, 255, 0.14)"
    : "rgba(17, 18, 20, 0.12)";

  const trustedPeers = useConnectionStore((s) => s.trustedPeers);
  const activeSessions = useConnectionStore((s) => s.activeSessions);
  const userIdToEndpoint = useConnectionStore((s) => s.userIdToEndpoint);
  const outgoingRequestEndpointId = useConnectionStore(
    (s) => s.outgoingRequestEndpointId
  );
  const inRangePeerEndpoints = useDiscoveryStore((s) => s.inRangePeerEndpoints);

  const snapTo = (target: 0 | 1) => {
    sheetProgress.value = withSpring(target, SPRING_CONFIG);
  };

  const toggleSheet = () => {
    snapTo(sheetProgress.value >= 0.5 ? 0 : 1);
  };

  const panGesture = Gesture.Pan()
    .activeOffsetY([-8, 8])
    .onStart(() => {
      dragStartProgress.value = sheetProgress.value;
    })
    .onUpdate((event) => {
      const next =
        dragStartProgress.value - event.translationY / EXPANDED_CONTENT_HEIGHT;
      sheetProgress.value = Math.max(0, Math.min(1, next));
    })
    .onEnd((event) => {
      let target: 0 | 1;
      if (event.velocityY < -400) {
        target = 1;
      } else if (event.velocityY > 400) {
        target = 0;
      } else {
        target = sheetProgress.value >= 0.4 ? 1 : 0;
      }
      sheetProgress.value = withSpring(target, SPRING_CONFIG);
    });

  const contentAnimatedStyle = useAnimatedStyle(() => ({
    height: interpolate(
      sheetProgress.value,
      [0, 1],
      [0, EXPANDED_CONTENT_HEIGHT]
    ),
    opacity: interpolate(sheetProgress.value, [0, 0.25, 1], [0, 0.5, 1]),
  }));

  const chevronAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { rotate: `${interpolate(sheetProgress.value, [0, 1], [0, 180])}deg` },
    ],
  }));

  // FloatingTabBar sits at bottom: max(insets.bottom + 8, 16) with height 54 -> reserve 72dp above it.
  const bottomClearance = Math.max(insets.bottom + 8, 16) + 72;

  return (
    <View
      style={[
        styles.sheet,
        {
          backgroundColor: colors.surface,
          paddingBottom: bottomClearance,
        },
      ]}
    >
      <GestureDetector gesture={panGesture}>
        <Pressable onPress={toggleSheet} style={styles.header}>
          <View style={[styles.handle, { backgroundColor: colors.border }]} />
          <View style={styles.headerRow}>
            <View style={styles.titleRow}>
              <Text style={[styles.title, { color: colors.textPrimary }]}>
                Connected devices
              </Text>
              <View
                style={[
                  styles.countPill,
                  { backgroundColor: colors.surfaceMuted },
                ]}
              >
                <Text
                  style={[styles.countText, { color: colors.textSecondary }]}
                >
                  {trustedPeers.length}
                </Text>
              </View>
            </View>
            <Pressable
              hitSlop={12}
              onPress={(e) => {
                e.stopPropagation();
                toggleSheet();
              }}
              style={({ pressed }) => [
                styles.chevronButton,
                { backgroundColor: colors.surfaceMuted },
                pressed ? styles.pressed : null,
              ]}
            >
              <Animated.View style={chevronAnimatedStyle}>
                <Ionicons
                  name="chevron-up"
                  size={17}
                  color={colors.textSecondary}
                />
              </Animated.View>
            </Pressable>
          </View>
        </Pressable>
      </GestureDetector>

      <Animated.View style={[styles.animatedBody, contentAnimatedStyle]}>
        {trustedPeers.length === 0 ? (
          <View style={styles.emptyState}>
            <View
              style={[
                styles.emptyIconCircle,
                { backgroundColor: colors.accentSoft },
              ]}
            >
              <Ionicons
                name="radio-outline"
                size={26}
                color={colors.accent}
              />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
              No device connected
            </Text>
            <Text
              style={[styles.emptySubtitle, { color: colors.textSecondary }]}
            >
              Accepted peers leave the radar and appear here for quick
              reconnects.
            </Text>
            <Pressable
              onPress={() => snapTo(0)}
              style={({ pressed }) => [
                styles.findPeersButton,
                { backgroundColor: colors.accent },
                pressed ? styles.pressed : null,
              ]}
            >
              <Text
                style={[
                  styles.findPeersText,
                  { color: colors.accentText },
                ]}
              >
                Find peers
              </Text>
            </Pressable>
          </View>
        ) : (
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.listContent}
            nestedScrollEnabled
          >
            {trustedPeers.map((peer) => {
              const activeEp = userIdToEndpoint[peer.id];
              const session = activeEp ? activeSessions[activeEp] : undefined;
              const isConnected = Boolean(session?.handshakeComplete);
              const inRangeEndpointId = inRangePeerEndpoints[peer.id];
              const isInRange = Boolean(inRangeEndpointId);
              const isReconnecting =
                Boolean(inRangeEndpointId) &&
                outgoingRequestEndpointId === inRangeEndpointId;

              return (
                <Pressable
                  key={peer.id}
                  onPress={() => router.push(`/chat/${peer.id}`)}
                  style={({ pressed }) => [
                    styles.peerRow,
                    { backgroundColor: colors.surfaceMuted },
                    pressed ? styles.pressed : null,
                  ]}
                >
                  <View
                    style={[
                      styles.avatarBox,
                      { backgroundColor: colors.surface },
                    ]}
                  >
                    <Text style={styles.avatarEmoji}>
                      {peer.avatarValue ?? "🦊"}
                    </Text>
                    <View
                      style={[
                        styles.statusDot,
                        {
                          backgroundColor: isConnected
                            ? colors.success
                            : isInRange
                              ? "#4ADE80"
                              : colors.textMuted,
                        },
                      ]}
                    />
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
                        styles.peerStatus,
                        {
                          color:
                            isConnected || isInRange
                              ? colors.success
                              : colors.textSecondary,
                        },
                        isConnected || isInRange
                          ? styles.peerStatusOnline
                          : null,
                      ]}
                    >
                      {isConnected
                        ? "Connected"
                        : isInRange
                          ? "In range"
                          : formatRelativeTime(peer.lastSeenAt)}
                    </Text>
                  </View>

                  <View style={styles.rowActions}>
                    {!isConnected && isInRange && inRangeEndpointId ? (
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          if (!isReconnecting) {
                            onReconnect(inRangeEndpointId);
                          }
                        }}
                        disabled={isReconnecting}
                        style={({ pressed }) => [
                          styles.connectChip,
                          {
                            backgroundColor: colors.accentSoft,
                            borderColor: chipBorderColor,
                          },
                          isReconnecting ? styles.pressed : null,
                          pressed && !isReconnecting ? styles.pressed : null,
                        ]}
                      >
                        <Text
                          style={[
                            styles.connectChipText,
                            { color: colors.accent },
                          ]}
                        >
                          {isReconnecting ? "Reconnecting…" : "Reconnect"}
                        </Text>
                      </Pressable>
                    ) : null}

                    <Pressable
                      hitSlop={8}
                      onPress={(e) => {
                        e.stopPropagation();
                        router.push(`/peer/${peer.id}`);
                      }}
                      style={({ pressed }) => [
                        styles.manageButton,
                        { backgroundColor: colors.surface },
                        pressed ? styles.pressed : null,
                      ]}
                    >
                      <Ionicons
                        name="ellipsis-horizontal"
                        size={16}
                        color={colors.textSecondary}
                      />
                    </Pressable>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 10,
    ...Platform.select({
      android: { elevation: 6 },
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: -4 },
        shadowOpacity: 0.06,
        shadowRadius: 12,
      },
    }),
  },
  header: {
    gap: 10,
    paddingBottom: 12,
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  title: {
    fontSize: 16,
    fontWeight: "700",
  },
  countPill: {
    minWidth: 22,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  countText: {
    fontSize: 11,
    fontWeight: "700",
  },
  chevronButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  animatedBody: {
    overflow: "hidden",
  },
  emptyState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    gap: 8,
  },
  emptyIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
  },
  emptySubtitle: {
    fontSize: 13,
    lineHeight: 18,
    textAlign: "center",
  },
  findPeersButton: {
    marginTop: 8,
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 999,
  },
  findPeersText: {
    fontSize: 14,
    fontWeight: "700",
  },
  scroll: {
    flex: 1,
  },
  listContent: {
    gap: 8,
    paddingBottom: 10,
  },
  peerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  avatarBox: {
    position: "relative",
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarEmoji: {
    fontSize: 20,
  },
  statusDot: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  peerMeta: {
    flex: 1,
    gap: 1,
  },
  peerName: {
    fontSize: 15,
    fontWeight: "700",
  },
  peerStatus: {
    fontSize: 12,
  },
  peerStatusOnline: {
    fontWeight: "600",
  },
  rowActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  manageButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  connectChip: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  connectChipText: {
    fontSize: 12,
    fontWeight: "700",
  },
  pressed: {
    opacity: 0.78,
  },
});
