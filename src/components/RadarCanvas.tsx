import { useEffect, useState } from "react";
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import type { NearbyStranger } from "@/core/state/discoveryStore";
import { useTheme } from "@/theme/useTheme";

interface PulsingRingProps {
  size: number;
  delayMs: number;
  active: boolean;
  borderColor: string;
  fillColor: string;
}

function PulsingRing({
  size,
  delayMs,
  active,
  borderColor,
  fillColor,
}: PulsingRingProps) {
  const scale = useSharedValue(0.35);
  const opacity = useSharedValue(0);

  useEffect(() => {
    if (!active) {
      scale.value = withTiming(0.85, { duration: 400 });
      opacity.value = withTiming(0.18, { duration: 400 });
      return;
    }

    scale.value = 0.35;
    opacity.value = 0.55;
    scale.value = withDelay(
      delayMs,
      withRepeat(
        withTiming(1, { duration: 2800, easing: Easing.out(Easing.cubic) }),
        -1,
        false
      )
    );
    opacity.value = withDelay(
      delayMs,
      withRepeat(
        withTiming(0, { duration: 2800, easing: Easing.out(Easing.quad) }),
        -1,
        false
      )
    );
  }, [active, delayMs, opacity, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.pulseRing,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderColor,
          backgroundColor: fillColor,
        },
        animatedStyle,
      ]}
    />
  );
}

interface PeerBubbleProps {
  stranger: NearbyStranger;
  centerX: number;
  centerY: number;
  maxRadius: number;
  isRequested: boolean;
  onPress: () => void;
}

function PeerBubble({
  stranger,
  centerX,
  centerY,
  maxRadius,
  isRequested,
  onPress,
}: PeerBubbleProps) {
  const { colors } = useTheme();
  const appear = useSharedValue(0);
  const pulse = useSharedValue(1);

  useEffect(() => {
    appear.value = withSpring(1, { damping: 14, stiffness: 150 });
  }, [appear]);

  useEffect(() => {
    if (isRequested) {
      pulse.value = withRepeat(
        withTiming(1.12, { duration: 700, easing: Easing.inOut(Easing.ease) }),
        -1,
        true
      );
    } else {
      pulse.value = withTiming(1, { duration: 200 });
    }
  }, [isRequested, pulse]);

  const containerAnimStyle = useAnimatedStyle(() => ({
    opacity: appear.value,
    transform: [{ scale: appear.value * pulse.value }],
  }));

  const radius = maxRadius * stranger.radiusFactor;
  const x = centerX + Math.cos(stranger.angle) * radius - 38;
  const y = centerY + Math.sin(stranger.angle) * radius - 38;

  return (
    <Animated.View
      style={[styles.bubbleAnchor, { left: x, top: y }, containerAnimStyle]}
    >
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [
          styles.bubblePressable,
          pressed ? styles.pressed : null,
        ]}
      >
        <View
          style={[
            styles.bubbleAvatar,
            {
              backgroundColor: isRequested ? colors.accentSoft : colors.surface,
              borderColor: isRequested ? colors.accent : colors.border,
            },
          ]}
        >
          <Text style={styles.bubbleEmoji}>{stranger.avatarValue}</Text>
        </View>
        <View
          style={[
            styles.bubbleLabelPill,
            {
              backgroundColor: isRequested ? colors.accentSoft : colors.surface,
              borderColor: isRequested ? colors.accent : colors.border,
            },
          ]}
        >
          <Text
            style={[styles.bubbleName, { color: colors.textPrimary }]}
            numberOfLines={1}
          >
            {isRequested ? "Requested" : stranger.displayName}
          </Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

interface RadarCanvasProps {
  localAvatar: string;
  isDiscovering: boolean;
  strangers: NearbyStranger[];
  outgoingRequestEndpointId: string | null;
  sheetProgress: SharedValue<number>;
  onSelectStranger: (stranger: NearbyStranger) => void;
}

export function RadarCanvas({
  localAvatar,
  isDiscovering,
  strangers,
  outgoingRequestEndpointId,
  sheetProgress,
  onSelectStranger,
}: RadarCanvasProps) {
  const { colors, isDark } = useTheme();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const rotation = useSharedValue(0);

  useEffect(() => {
    if (!isDiscovering) {
      rotation.value = withTiming(0, { duration: 300 });
      return;
    }
    rotation.value = withRepeat(
      withTiming(360, { duration: 5000, easing: Easing.linear }),
      -1,
      false
    );
  }, [isDiscovering, rotation]);

  const sweepStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }],
    opacity: isDiscovering ? 0.55 : 0,
  }));

  const radarScaleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(sheetProgress.value, [0, 1], [1, 0.8]) }],
  }));

  const handleLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width !== size.width || height !== size.height) {
      setSize({ width, height });
    }
  };

  const guideRingColor = isDark
    ? "rgba(34, 197, 94, 0.14)"
    : "rgba(11, 93, 59, 0.14)";
  const pulseFillColor = isDark
    ? "rgba(34, 197, 94, 0.05)"
    : "rgba(11, 93, 59, 0.05)";

  const diameter = Math.min(size.width, size.height) * 0.86;
  const centerX = size.width / 2;
  const centerY = size.height / 2;
  const maxRadius = diameter / 2;

  return (
    <View style={styles.container} onLayout={handleLayout}>
      {diameter > 0 ? (
        <Animated.View
          style={[
            styles.radarGroup,
            { width: size.width, height: size.height },
            radarScaleStyle,
          ]}
        >
          <View
            pointerEvents="none"
            style={[
              styles.guideRing,
              {
                width: diameter,
                height: diameter,
                borderRadius: diameter / 2,
                borderColor: guideRingColor,
              },
            ]}
          />
          <View
            pointerEvents="none"
            style={[
              styles.guideRing,
              {
                width: diameter * 0.66,
                height: diameter * 0.66,
                borderRadius: (diameter * 0.66) / 2,
                borderColor: guideRingColor,
              },
            ]}
          />
          <View
            pointerEvents="none"
            style={[
              styles.guideRing,
              {
                width: diameter * 0.34,
                height: diameter * 0.34,
                borderRadius: (diameter * 0.34) / 2,
                borderColor: guideRingColor,
              },
            ]}
          />

          <PulsingRing
            size={diameter}
            delayMs={0}
            active={isDiscovering}
            borderColor={colors.accent}
            fillColor={pulseFillColor}
          />
          <PulsingRing
            size={diameter}
            delayMs={930}
            active={isDiscovering}
            borderColor={colors.accent}
            fillColor={pulseFillColor}
          />
          <PulsingRing
            size={diameter}
            delayMs={1860}
            active={isDiscovering}
            borderColor={colors.accent}
            fillColor={pulseFillColor}
          />

          <Animated.View
            pointerEvents="none"
            style={[
              styles.sweepContainer,
              {
                width: diameter,
                height: diameter,
                borderRadius: diameter / 2,
              },
              sweepStyle,
            ]}
          >
            <View
              style={[
                styles.sweepLine,
                { height: diameter / 2, backgroundColor: colors.accent },
              ]}
            />
          </Animated.View>

          <View
            style={[
              styles.centerAvatar,
              {
                backgroundColor: colors.surface,
                borderColor: colors.accent,
              },
            ]}
          >
            <Text style={styles.centerEmoji}>{localAvatar}</Text>
          </View>

          {strangers.map((stranger) => (
            <PeerBubble
              key={stranger.endpointId}
              stranger={stranger}
              centerX={centerX}
              centerY={centerY}
              maxRadius={maxRadius}
              isRequested={outgoingRequestEndpointId === stranger.endpointId}
              onPress={() => onSelectStranger(stranger)}
            />
          ))}
        </Animated.View>
      ) : null}

      {strangers.length === 0 ? (
        <View pointerEvents="none" style={styles.emptyOverlay}>
          <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
            {isDiscovering
              ? "Looking for nearby Pulse users…"
              : "Discovery paused"}
          </Text>
          <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
            {isDiscovering
              ? "Unconnected devices in range appear here. Tap a bubble to connect."
              : "Tap the status pill above to start scanning."}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  radarGroup: {
    alignItems: "center",
    justifyContent: "center",
  },
  guideRing: {
    position: "absolute",
    borderWidth: 1,
  },
  pulseRing: {
    position: "absolute",
    borderWidth: 1.5,
  },
  sweepContainer: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "flex-start",
  },
  sweepLine: {
    width: 2,
    opacity: 0.45,
    borderRadius: 2,
  },
  centerAvatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  centerEmoji: {
    fontSize: 32,
  },
  bubbleAnchor: {
    position: "absolute",
    width: 76,
    alignItems: "center",
  },
  bubblePressable: {
    alignItems: "center",
    gap: 4,
  },
  bubbleAvatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  bubbleEmoji: {
    fontSize: 24,
  },
  bubbleLabelPill: {
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    maxWidth: 96,
  },
  bubbleName: {
    fontSize: 11,
    fontWeight: "700",
  },
  emptyOverlay: {
    position: "absolute",
    bottom: 14,
    left: 24,
    right: 24,
    alignItems: "center",
    gap: 4,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
  },
  emptySubtitle: {
    fontSize: 12,
    textAlign: "center",
    lineHeight: 17,
  },
  pressed: {
    opacity: 0.78,
  },
});
