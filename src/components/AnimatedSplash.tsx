import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, useColorScheme, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useAppStore } from "@/core/state/appStore";
import { PULSE_LOGO_DOTS, RING_COUNT, type PulseLogoDot } from "./pulseLogoDots";

const LOGO_SIZE = 200;
const RING_STAGGER_MS = 85;
const RING_DURATION_MS = 480;
const MIN_DISPLAY_MS = 1750;
const EXIT_DURATION_MS = 320;

interface RingLayerProps {
  dots: PulseLogoDot[];
  ringIndex: number;
  coreColor: string;
  haloColor: string;
}

function LogoRingLayer({
  dots,
  ringIndex,
  coreColor,
  haloColor,
}: RingLayerProps) {
  const scale = useSharedValue(1.32);
  const opacity = useSharedValue(0);

  useEffect(() => {
    const delay = ringIndex * RING_STAGGER_MS;
    scale.value = withDelay(
      delay,
      withTiming(1, {
        duration: RING_DURATION_MS,
        easing: Easing.out(Easing.cubic),
      })
    );
    opacity.value = withDelay(
      delay,
      withTiming(1, {
        duration: Math.round(RING_DURATION_MS * 0.85),
        easing: Easing.out(Easing.quad),
      })
    );
  }, [opacity, ringIndex, scale]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, animStyle]}
    >
      {dots.map((dot, idx) => {
        const diameter = Math.max(2.6, dot.r * 2 * LOGO_SIZE);
        return (
          <View
            key={idx}
            style={[
              styles.dot,
              {
                width: diameter,
                height: diameter,
                borderRadius: diameter / 2,
                left: dot.x * LOGO_SIZE - diameter / 2,
                top: dot.y * LOGO_SIZE - diameter / 2,
                backgroundColor: dot.isCore ? coreColor : haloColor,
              },
            ]}
          />
        );
      })}
    </Animated.View>
  );
}

interface AnimatedSplashProps {
  readyToDismiss: boolean;
  onFinish: () => void;
}

export function AnimatedSplash({
  readyToDismiss,
  onFinish,
}: AnimatedSplashProps) {
  const themeMode = useAppStore((s) => s.themeMode);
  const systemTheme = useAppStore((s) => s.systemTheme);
  const rnColorScheme = useColorScheme();
  const resolvedSystem =
    rnColorScheme === "dark" || rnColorScheme === "light"
      ? rnColorScheme
      : systemTheme;
  const isDark =
    themeMode === "dark" || (themeMode === "system" && resolvedSystem === "dark");

  const [minDone, setMinDone] = useState(false);

  // Overlay & assembled logo animation values
  const overlayOpacity = useSharedValue(1);
  const logoBreath = useSharedValue(1);
  const textOpacity = useSharedValue(0);
  const textTranslateY = useSharedValue(12);

  // Foggy/cloudy ambient motion behind the logo (inspired by soft spiral mist)
  const fogScaleA = useSharedValue(0.96);
  const fogRotateA = useSharedValue(0);
  const fogDriftX = useSharedValue(-14);
  const fogDriftY = useSharedValue(10);

  const groupedRings = useMemo(() => {
    const groups: PulseLogoDot[][] = Array.from(
      { length: RING_COUNT },
      () => []
    );
    for (const dot of PULSE_LOGO_DOTS) {
      const idx = Math.max(0, Math.min(RING_COUNT - 1, dot.ring));
      groups[idx].push(dot);
    }
    return groups;
  }, []);

  useEffect(() => {
    // Ambient foggy background motion
    fogScaleA.value = withRepeat(
      withSequence(
        withTiming(1.06, { duration: 3600, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.96, { duration: 3600, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      true
    );
    fogRotateA.value = withRepeat(
      withTiming(360, { duration: 28000, easing: Easing.linear }),
      -1,
      false
    );
    fogDriftX.value = withRepeat(
      withSequence(
        withTiming(16, { duration: 4200, easing: Easing.inOut(Easing.ease) }),
        withTiming(-14, { duration: 4200, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      true
    );
    fogDriftY.value = withRepeat(
      withSequence(
        withTiming(-12, { duration: 3800, easing: Easing.inOut(Easing.ease) }),
        withTiming(10, { duration: 3800, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      true
    );

    // Subtle single breathing pulse after outside -> inside formation completes
    logoBreath.value = withDelay(
      920,
      withSequence(
        withTiming(1.03, { duration: 340, easing: Easing.out(Easing.quad) }),
        withTiming(1, { duration: 360, easing: Easing.inOut(Easing.quad) })
      )
    );

    // Wordmark & tagline entrance
    textOpacity.value = withDelay(
      680,
      withTiming(1, { duration: 520, easing: Easing.out(Easing.cubic) })
    );
    textTranslateY.value = withDelay(
      680,
      withTiming(0, { duration: 520, easing: Easing.out(Easing.cubic) })
    );

    const timer = setTimeout(() => {
      setMinDone(true);
    }, MIN_DISPLAY_MS);

    return () => clearTimeout(timer);
  }, [
    fogDriftX,
    fogDriftY,
    fogRotateA,
    fogScaleA,
    logoBreath,
    textOpacity,
    textTranslateY,
  ]);

  useEffect(() => {
    if (!minDone || !readyToDismiss) return;
    overlayOpacity.value = withTiming(0, {
      duration: EXIT_DURATION_MS,
      easing: Easing.out(Easing.quad),
    });
    const exitTimer = setTimeout(() => {
      onFinish();
    }, EXIT_DURATION_MS + 20);
    return () => clearTimeout(exitTimer);
  }, [minDone, onFinish, overlayOpacity, readyToDismiss]);

  const overlayStyle = useAnimatedStyle(() => ({
    opacity: overlayOpacity.value,
  }));

  const logoWrapStyle = useAnimatedStyle(() => ({
    transform: [{ scale: logoBreath.value }],
  }));

  const textStyle = useAnimatedStyle(() => ({
    opacity: textOpacity.value,
    transform: [{ translateY: textTranslateY.value }],
  }));

  const fogRingStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: fogScaleA.value },
      { rotate: `${fogRotateA.value}deg` },
    ],
  }));

  const fogOrbTopStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: fogDriftX.value },
      { translateY: fogDriftY.value },
    ],
  }));

  const fogOrbBottomStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: -fogDriftX.value },
      { translateY: -fogDriftY.value },
    ],
  }));

  const bgColor = isDark ? "#0A0B0D" : "#F7F8FA";
  const coreColor = isDark ? "#F5F6F8" : "#111214";
  const haloColor = isDark ? "#454A54" : "#B9BEC8";
  const titleColor = isDark ? "#F5F6F8" : "#0E0F12";
  const subtitleColor = isDark ? "#9BA0AA" : "#646872";
  const mistRingColor = isDark
    ? "rgba(255, 255, 255, 0.045)"
    : "rgba(17, 18, 20, 0.045)";
  const mistOrbColor = isDark
    ? "rgba(255, 255, 255, 0.035)"
    : "rgba(17, 18, 20, 0.03)";
  const mistWhiteGlow = isDark
    ? "rgba(255, 255, 255, 0.025)"
    : "rgba(255, 255, 255, 0.72)";

  return (
    <Animated.View
      pointerEvents={minDone && readyToDismiss ? "none" : "auto"}
      style={[
        StyleSheet.absoluteFill,
        styles.overlay,
        { backgroundColor: bgColor },
        overlayStyle,
      ]}
    >
      {/* Subtle foggy/cloudy ambient motion backdrop */}
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, styles.fogContainer]}
      >
        <Animated.View
          style={[
            styles.fogOrbTop,
            { backgroundColor: mistOrbColor },
            fogOrbTopStyle,
          ]}
        />
        <Animated.View
          style={[
            styles.fogOrbBottom,
            { backgroundColor: mistWhiteGlow },
            fogOrbBottomStyle,
          ]}
        />
        <Animated.View style={[styles.fogRingsGroup, fogRingStyle]}>
          <View
            style={[
              styles.fogRingOuter,
              { borderColor: mistRingColor },
            ]}
          />
          <View
            style={[
              styles.fogRingMid,
              { borderColor: mistOrbColor },
            ]}
          />
          <View
            style={[
              styles.fogRingInner,
              { borderColor: mistRingColor },
            ]}
          />
        </Animated.View>
      </View>

      {/* Center logo formation + wordmark */}
      <View style={styles.centerContent}>
        <Animated.View style={[styles.logoFrame, logoWrapStyle]}>
          {groupedRings.map((dots, ringIndex) => (
            <LogoRingLayer
              key={ringIndex}
              dots={dots}
              ringIndex={ringIndex}
              coreColor={coreColor}
              haloColor={haloColor}
            />
          ))}
        </Animated.View>

        <Animated.View style={[styles.textBlock, textStyle]}>
          <Text style={[styles.wordmark, { color: titleColor }]}>Pulse</Text>
          <Text style={[styles.tagline, { color: subtitleColor }]}>
            Offline messaging without internet
          </Text>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    zIndex: 100,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  fogContainer: {
    alignItems: "center",
    justifyContent: "center",
  },
  fogRingsGroup: {
    position: "absolute",
    width: 640,
    height: 640,
    alignItems: "center",
    justifyContent: "center",
  },
  fogRingOuter: {
    position: "absolute",
    width: 620,
    height: 620,
    borderRadius: 310,
    borderWidth: 58,
  },
  fogRingMid: {
    position: "absolute",
    width: 440,
    height: 440,
    borderRadius: 220,
    borderWidth: 48,
  },
  fogRingInner: {
    position: "absolute",
    width: 270,
    height: 270,
    borderRadius: 135,
    borderWidth: 42,
  },
  fogOrbTop: {
    position: "absolute",
    top: -110,
    right: -90,
    width: 340,
    height: 340,
    borderRadius: 170,
  },
  fogOrbBottom: {
    position: "absolute",
    bottom: -100,
    left: -80,
    width: 360,
    height: 360,
    borderRadius: 180,
  },
  centerContent: {
    alignItems: "center",
    gap: 24,
  },
  logoFrame: {
    width: LOGO_SIZE,
    height: LOGO_SIZE,
    position: "relative",
  },
  dot: {
    position: "absolute",
  },
  textBlock: {
    alignItems: "center",
    gap: 6,
  },
  wordmark: {
    fontSize: 30,
    fontWeight: "700",
    letterSpacing: -0.8,
  },
  tagline: {
    fontSize: 14.5,
    fontWeight: "500",
    letterSpacing: -0.1,
  },
});
