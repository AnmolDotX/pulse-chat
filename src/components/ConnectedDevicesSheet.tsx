import { useEffect } from "react";
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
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
import { NetworkingCoordinator } from "@/core/networking/NetworkingCoordinator";
import { useConnectionStore } from "@/core/state/connectionStore";
import { useDiscoveryStore } from "@/core/state/discoveryStore";
import { useTheme } from "@/theme/useTheme";

const SPRING_CONFIG = {
  damping: 32,
  stiffness: 320,
  mass: 0.85,
  overshootClamping: true,
};

interface ConnectedDevicesSheetProps {
  sheetProgress: SharedValue<number>;
  sheetExpandedHeight: SharedValue<number>;
}

export function ConnectedDevicesSheet({
  sheetProgress,
  sheetExpandedHeight,
}: ConnectedDevicesSheetProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const { colors, isDark } = useTheme();
  const dragStartProgress = useSharedValue(0);
  const chipBorderColor = isDark
    ? "rgba(255, 255, 255, 0.14)"
    : "rgba(17, 18, 20, 0.12)";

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

  const handleRequestPair = (
    userId: string,
    displayName: string,
    ignoreKeyMismatch = false
  ) => {
    void NetworkingCoordinator.sendPairRequest(userId, {
      ignoreKeyMismatch,
    }).then((result) => {
      if (result === "auto_accepted") {
        router.push(`/chat/${userId}`);
      } else if (result === "key_mismatch") {
        Alert.alert(
          "Key changed",
          `${displayName}'s key doesn't match the group. Verify in person.`,
          [
            { text: "Cancel", style: "cancel" },
            {
              text: "Request anyway",
              onPress: () => handleRequestPair(userId, displayName, true),
            },
          ]
        );
      } else if (result === "unsupported") {
        Alert.alert(
          "Update needed",
          `Ask ${displayName} to update Pulse to pair from a group.`
        );
      } else if (result === "offline") {
        Alert.alert(`${displayName} is offline`, "Move nearby to pair.");
      }
    });
  };

  const trustedPeerIds = new Set(trustedPeers.map((p) => p.id));
  const liveTrustedPeers = trustedPeers.filter((peer) => {
    const activeEp = userIdToEndpoint[peer.id];
    const isConnected = Boolean(
      activeEp && activeSessions[activeEp]?.handshakeComplete
    );
    const isInRange = Boolean(inRangePeerEndpoints[peer.id]);
    return isConnected || isInRange;
  });
  const groupOnlySessions = Object.values(activeSessions).filter(
    (s): s is typeof s & { userId: string } =>
      s.handshakeComplete &&
      typeof s.userId === "string" &&
      !trustedPeerIds.has(s.userId)
  );
  const totalDeviceCount = liveTrustedPeers.length + groupOnlySessions.length;

  // FloatingTabBar sits at bottom: max(insets.bottom + 10, 18) with height 60 -> reserve 76dp above it.
  const bottomClearance = Math.max(insets.bottom + 10, 18) + 76;
  const maxHeightRatio = totalDeviceCount === 0 ? 0.5 : 0.6;
  const expandedHeight = Math.max(
    180,
    Math.round(windowHeight * maxHeightRatio) - 64 - bottomClearance
  );

  useEffect(() => {
    sheetExpandedHeight.value = expandedHeight;
  }, [expandedHeight, sheetExpandedHeight]);

  const tapGesture = Gesture.Tap()
    .maxDistance(8)
    .onEnd(() => {
      const target: 0 | 1 = sheetProgress.value >= 0.5 ? 0 : 1;
      sheetProgress.value = withSpring(target, SPRING_CONFIG);
    });

  const panGesture = Gesture.Pan()
    .activeOffsetY([-8, 8])
    .failOffsetX([-14, 14])
    .onStart(() => {
      dragStartProgress.value = sheetProgress.value;
    })
    .onUpdate((event) => {
      const next =
        dragStartProgress.value - event.translationY / expandedHeight;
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
      const velocity = -event.velocityY / Math.max(expandedHeight, 1);
      sheetProgress.value = withSpring(target, {
        ...SPRING_CONFIG,
        velocity,
      });
    });

  const headerGesture = Gesture.Exclusive(panGesture, tapGesture);

  const contentAnimatedStyle = useAnimatedStyle(() => ({
    height: interpolate(
      sheetProgress.value,
      [0, 1],
      [0, expandedHeight],
      "clamp"
    ),
    opacity: interpolate(
      sheetProgress.value,
      [0, 0.25, 1],
      [0, 0.5, 1],
      "clamp"
    ),
  }));

  const headerDividerStyle = useAnimatedStyle(() => ({
    opacity: interpolate(sheetProgress.value, [0, 0.15, 1], [0, 0.5, 1], "clamp"),
  }));

  const chevronAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      {
        rotate: `${interpolate(
          sheetProgress.value,
          [0, 1],
          [0, 180],
          "clamp"
        )}deg`,
      },
    ],
  }));

  return (
    <View
      style={[
        styles.sheet,
        {
          paddingBottom: bottomClearance,
        },
      ]}
    >
      <GestureDetector gesture={headerGesture}>
        <View style={styles.header}>
          <View style={styles.handle} />
          <View style={styles.headerRow}>
            <View style={styles.titleRow}>
              <Text style={[styles.title, { color: colors.textPrimary }]}>
                Active nearby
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
                  {totalDeviceCount}
                </Text>
              </View>
            </View>
            <View
              style={[
                styles.chevronButton,
                { backgroundColor: colors.surfaceMuted },
              ]}
            >
              <Animated.View style={chevronAnimatedStyle}>
                <Ionicons
                  name="chevron-up"
                  size={17}
                  color={colors.textSecondary}
                />
              </Animated.View>
            </View>
          </View>
        </View>
      </GestureDetector>

      <Animated.View style={[styles.headerDivider, headerDividerStyle]} />

      <Animated.View style={[styles.animatedBody, contentAnimatedStyle]}>
        {totalDeviceCount === 0 ? (
          <View style={styles.emptyState}>
            <View
              style={[
                styles.emptyIconCircle,
                { backgroundColor: colors.accentSoft },
              ]}
            >
              <Ionicons
                name="radio-outline"
                size={22}
                color={colors.accent}
              />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.textSecondary }]}>
              No active devices nearby
            </Text>
          </View>
        ) : (
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.listContent}
            nestedScrollEnabled
          >
            {groupOnlySessions.map((session, index) => {
              const outgoingPair = outgoingPairRequests[session.userId];
              const isDeclined = Boolean(pairDeclinedCooldowns[session.userId]);
              const isPending = Boolean(outgoingPair);
              const showDivider =
                index < groupOnlySessions.length - 1 ||
                liveTrustedPeers.length > 0;

              const chipLabel =
                outgoingPair?.status === "connecting"
                  ? "Connecting…"
                  : outgoingPair?.status === "pending"
                    ? "Requested"
                    : isDeclined
                      ? "Declined"
                      : "Pair";

              const handleRowPress = () => {
                if (isPending) {
                  Alert.alert(
                    `Cancel request to ${session.displayName}?`,
                    "Waiting for their confirmation.",
                    [
                      { text: "Keep waiting", style: "cancel" },
                      {
                        text: "Cancel request",
                        style: "destructive",
                        onPress: () =>
                          void NetworkingCoordinator.cancelPairRequest(
                            session.userId
                          ),
                      },
                    ]
                  );
                  return;
                }
                if (isDeclined) return;
                Alert.alert(
                  `Pair 1-to-1 with ${session.displayName}?`,
                  "Sends a 1-to-1 request over your shared group link.",
                  [
                    { text: "Cancel", style: "cancel" },
                    {
                      text: "Send request",
                      onPress: () =>
                        handleRequestPair(session.userId, session.displayName),
                    },
                  ]
                );
              };

              return (
                <Pressable
                  key={`group-${session.endpointId}`}
                  onPress={handleRowPress}
                  style={({ pressed }) => [
                    styles.peerRow,
                    pressed ? styles.rowPressed : null,
                  ]}
                >
                  <View
                    style={[
                      styles.avatarBox,
                      { backgroundColor: colors.surfaceMuted },
                    ]}
                  >
                    <Text style={styles.avatarEmoji}>
                      {session.avatarValue ?? "🦊"}
                    </Text>
                    <View
                      style={[
                        styles.statusDot,
                        { backgroundColor: colors.success },
                      ]}
                    />
                  </View>

                  <View
                    style={[
                      styles.peerContent,
                      showDivider ? styles.rowDivider : null,
                    ]}
                  >
                    <View style={styles.peerMeta}>
                      <Text
                        style={[styles.peerName, { color: colors.textPrimary }]}
                        numberOfLines={1}
                        ellipsizeMode="tail"
                      >
                        {session.displayName}
                      </Text>
                      <Text
                        style={[
                          styles.peerPreview,
                          {
                            color: isPending
                              ? colors.textSecondary
                              : colors.success,
                          },
                        ]}
                        numberOfLines={1}
                        ellipsizeMode="tail"
                      >
                        {isPending
                          ? "Pair requested · tap to cancel"
                          : "Connected · via group"}
                      </Text>
                    </View>

                    <Pressable
                      disabled={isDeclined}
                      onPress={(e) => {
                        e.stopPropagation();
                        if (isPending) {
                          void NetworkingCoordinator.cancelPairRequest(
                            session.userId
                          );
                        } else if (!isDeclined) {
                          handleRequestPair(session.userId, session.displayName);
                        }
                      }}
                      style={({ pressed }) => [
                        styles.connectChip,
                        {
                          backgroundColor:
                            isPending || isDeclined
                              ? colors.surface
                              : colors.accentSoft,
                          borderColor: chipBorderColor,
                        },
                        isDeclined ? styles.pressed : null,
                        pressed && !isDeclined ? styles.pressed : null,
                      ]}
                    >
                      <Text
                        style={[
                          styles.connectChipText,
                          {
                            color:
                              isPending || isDeclined
                                ? colors.textSecondary
                                : colors.accent,
                          },
                        ]}
                      >
                        {chipLabel}
                      </Text>
                    </Pressable>
                  </View>
                </Pressable>
              );
            })}

            {liveTrustedPeers.map((peer, index) => {
              const activeEp = userIdToEndpoint[peer.id];
              const isConnected = Boolean(
                activeEp && activeSessions[activeEp]?.handshakeComplete
              );
              const showDivider = index < liveTrustedPeers.length - 1;

              return (
                <Pressable
                  key={peer.id}
                  onPress={() => router.push(`/chat/${peer.id}`)}
                  style={({ pressed }) => [
                    styles.peerRow,
                    pressed ? styles.rowPressed : null,
                  ]}
                >
                  <View
                    style={[
                      styles.avatarBox,
                      { backgroundColor: colors.surfaceMuted },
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
                            : "#4ADE80",
                        },
                      ]}
                    />
                  </View>

                  <View
                    style={[
                      styles.peerContent,
                      showDivider ? styles.rowDivider : null,
                    ]}
                  >
                    <View style={styles.peerMeta}>
                      <Text
                        style={[styles.peerName, { color: colors.textPrimary }]}
                        numberOfLines={1}
                        ellipsizeMode="tail"
                      >
                        {peer.displayName}
                      </Text>
                      <Text
                        style={[
                          styles.peerPreview,
                          {
                            color: isConnected
                              ? colors.success
                              : colors.textSecondary,
                          },
                        ]}
                        numberOfLines={1}
                        ellipsizeMode="tail"
                      >
                        {isConnected ? "Connected" : "In range · tap to chat"}
                      </Text>
                    </View>

                    <Ionicons
                      name="chevron-forward"
                      size={16}
                      color={colors.textMuted}
                    />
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
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 10,
    backgroundColor: "#111318",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255, 255, 255, 0.08)",
    paddingTop: 10,
    ...Platform.select({
      android: { elevation: 6 },
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: -6 },
        shadowOpacity: 0.24,
        shadowRadius: 16,
      },
    }),
  },
  header: {
    gap: 10,
    paddingHorizontal: 18,
    paddingBottom: 12,
  },
  headerDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
  },
  handle: {
    alignSelf: "center",
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255, 255, 255, 0.18)",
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
    fontSize: 15,
    fontWeight: "600",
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
    fontWeight: "600",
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
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: "600",
  },
  scroll: {
    flex: 1,
  },
  listContent: {
    paddingBottom: 8,
  },
  peerRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 18,
    gap: 12,
  },
  rowPressed: {
    backgroundColor: "rgba(255, 255, 255, 0.04)",
  },
  avatarBox: {
    position: "relative",
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarEmoji: {
    fontSize: 21,
  },
  statusDot: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: "#111318",
  },
  peerContent: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingRight: 18,
    paddingVertical: 13,
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(255, 255, 255, 0.07)",
  },
  peerMeta: {
    flex: 1,
    gap: 2,
  },
  peerName: {
    fontSize: 15.5,
    fontWeight: "600",
  },
  peerPreview: {
    fontSize: 13,
  },
  connectChip: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  connectChipText: {
    fontSize: 12,
    fontWeight: "600",
  },
  pressed: {
    opacity: 0.78,
  },
});
