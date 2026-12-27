import { useEffect, useMemo, useRef, useState } from "react";
import {
  Platform,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import {
  Canvas,
  Fill,
  Group,
  Path,
  Shader,
  Skia,
  type SkPath,
  type SkRuntimeEffect,
} from "@shopify/react-native-skia";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { PULSE_LOGO_DOTS, RING_COUNT } from "./pulseLogoDots";

const LOGO_SIZE = 200;
const FORMATION_DURATION_MS = 1150;
const MIN_DISPLAY_MS = 1550;
const EXIT_DURATION_MS = 360;

const BG_COLOR = "#0A0B0D";
const CORE_COLOR = "#F5F6F8";
const HALO_COLOR = "#4A505C";
const TITLE_COLOR = "#F5F6F8";
const SUBTITLE_COLOR = "#9BA0AA";

// Lightweight 3-octave FBM volumetric mist backdrop behind the logo.
export const SPLASH_MIST_SKSL = `
uniform float2 u_resolution;
uniform float u_time;
uniform float u_reveal;

float hash21(float2 p) {
  p = fract(p * float2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(float2 p) {
  float2 i = floor(p);
  float2 f = fract(p);
  float2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + float2(1.0, 0.0)), u.x),
    mix(hash21(i + float2(0.0, 1.0)), hash21(i + float2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm3(float2 p) {
  float v = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 3; i++) {
    v += amp * vnoise(p);
    p = float2(p.x * 1.65 - p.y * 1.15, p.x * 1.15 + p.y * 1.65) + float2(2.3, 5.7);
    amp *= 0.5;
  }
  return v;
}

half4 main(float2 fragCoord) {
  float minDim = min(u_resolution.x, u_resolution.y);
  float2 uv = (fragCoord - 0.5 * u_resolution) / (0.5 * minDim);
  float r = length(uv);
  float t = u_time;

  float angle = t * 0.08;
  float ca = cos(angle);
  float sa = sin(angle);
  float2 ruv = float2(ca * uv.x - sa * uv.y, sa * uv.x + ca * uv.y);

  float n1 = fbm3(ruv * 1.35 + float2(t * 0.06, -t * 0.04));
  float n2 = fbm3(ruv * 2.1 - n1 * 0.8 + float2(-t * 0.04, t * 0.05));
  float mist = smoothstep(0.28, 0.86, n2);

  float vignette = smoothstep(1.9, 0.25, r);
  float coreGlow = exp(-r * r * 2.4);

  float3 base = float3(0.039, 0.043, 0.051);
  float3 cloud = float3(0.09, 0.096, 0.112) * mist * vignette * 0.85;
  float3 glow = float3(0.11, 0.118, 0.138) * coreGlow * (0.72 + 0.16 * sin(t * 1.1));

  float3 col = base + (cloud + glow) * u_reveal;
  return half4(half3(col), 1.0);
}
`;

interface RingPathPair {
  corePath: SkPath | null;
  haloPath: SkPath | null;
}

let cachedMistEffect: SkRuntimeEffect | null | undefined;
let cachedRingPaths: RingPathPair[] | null | undefined;

function getMistEffect(): SkRuntimeEffect | null {
  if (cachedMistEffect !== undefined) {
    return cachedMistEffect;
  }
  if (Platform.OS === "web") {
    cachedMistEffect = null;
    return cachedMistEffect;
  }
  try {
    cachedMistEffect = Skia.RuntimeEffect.Make(SPLASH_MIST_SKSL);
  } catch {
    cachedMistEffect = null;
  }
  return cachedMistEffect;
}

function getLogoRingPaths(): RingPathPair[] {
  if (cachedRingPaths !== undefined && cachedRingPaths !== null) {
    return cachedRingPaths;
  }
  if (Platform.OS === "web") {
    cachedRingPaths = [];
    return cachedRingPaths;
  }

  const pairs: RingPathPair[] = [];
  for (let ringIdx = 0; ringIdx < RING_COUNT; ringIdx += 1) {
    const coreBuilder = Skia.PathBuilder.Make();
    const haloBuilder = Skia.PathBuilder.Make();
    let hasCore = false;
    let hasHalo = false;

    for (const dot of PULSE_LOGO_DOTS) {
      if (Math.max(0, Math.min(RING_COUNT - 1, dot.ring)) !== ringIdx) {
        continue;
      }
      const cx = dot.x * LOGO_SIZE;
      const cy = dot.y * LOGO_SIZE;
      const radius = Math.max(1.3, dot.r * LOGO_SIZE);
      if (dot.isCore) {
        coreBuilder.addCircle(cx, cy, radius);
        hasCore = true;
      } else {
        haloBuilder.addCircle(cx, cy, radius);
        hasHalo = true;
      }
    }

    pairs.push({
      corePath: hasCore ? coreBuilder.build() : null,
      haloPath: hasHalo ? haloBuilder.build() : null,
    });
  }

  cachedRingPaths = pairs;
  return cachedRingPaths;
}

interface SplashRingProps {
  ringIndex: number;
  corePath: SkPath | null;
  haloPath: SkPath | null;
  formation: SharedValue<number>;
}

const LOGO_ORIGIN = { x: LOGO_SIZE / 2, y: LOGO_SIZE / 2 };

function SplashRing({
  ringIndex,
  corePath,
  haloPath,
  formation,
}: SplashRingProps) {
  const start = ringIndex * 0.065;
  const span = 0.54;
  const dir = ringIndex % 2 === 0 ? 1 : -1;

  const transform = useDerivedValue(() => {
    const raw = (formation.value - start) / span;
    const p = raw < 0 ? 0 : raw > 1 ? 1 : raw;
    const eased = 1 - Math.pow(1 - p, 3);
    const scale = 1.36 - 0.36 * eased;
    const rotate = (1 - eased) * 0.1 * dir;
    return [{ scale }, { rotate }];
  });

  const opacity = useDerivedValue(() => {
    const raw = (formation.value - start) / span;
    const p = raw < 0 ? 0 : raw > 1 ? 1 : raw;
    const eased = 1 - Math.pow(1 - p, 3);
    return Math.min(1, eased * 1.15);
  });

  if (!corePath && !haloPath) {
    return null;
  }

  return (
    <Group origin={LOGO_ORIGIN} transform={transform} opacity={opacity}>
      {haloPath ? <Path path={haloPath} color={HALO_COLOR} /> : null}
      {corePath ? <Path path={corePath} color={CORE_COLOR} /> : null}
    </Group>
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
  const { width, height } = useWindowDimensions();
  const [minDone, setMinDone] = useState(false);
  const exitingRef = useRef(false);

  const mistEffect = useMemo(() => getMistEffect(), []);
  const ringPaths = useMemo(() => getLogoRingPaths(), []);

  // Single UI-thread drivers for silky 60/120fps motion
  const mistTime = useSharedValue(0);
  const mistReveal = useSharedValue(0);
  const formation = useSharedValue(0);
  const logoBreath = useSharedValue(1);
  const textOpacity = useSharedValue(0);
  const textTranslateY = useSharedValue(12);
  const overlayOpacity = useSharedValue(1);
  const overlayScale = useSharedValue(1);

  const clock = useFrameCallback((frame) => {
    const dtMs = Math.min(frame.timeSincePreviousFrame ?? 16, 48);
    mistTime.value += dtMs / 1000;
  }, false);

  useEffect(() => {
    if (mistEffect) {
      clock.setActive(true);
    }

    mistReveal.value = withTiming(1, {
      duration: 900,
      easing: Easing.out(Easing.cubic),
    });

    // Single continuous linear driver; each ring applies its own cubic-out stagger.
    formation.value = withTiming(1, {
      duration: FORMATION_DURATION_MS,
      easing: Easing.linear,
    });

    // Subtle breathing settle pulse after outside -> inside convergence
    logoBreath.value = withDelay(
      980,
      withSequence(
        withTiming(1.032, {
          duration: 340,
          easing: Easing.out(Easing.quad),
        }),
        withTiming(1, {
          duration: 380,
          easing: Easing.inOut(Easing.quad),
        })
      )
    );

    textOpacity.value = withDelay(
      520,
      withTiming(1, { duration: 580, easing: Easing.out(Easing.cubic) })
    );
    textTranslateY.value = withDelay(
      520,
      withTiming(0, { duration: 580, easing: Easing.out(Easing.cubic) })
    );

    const timer = setTimeout(() => {
      setMinDone(true);
    }, MIN_DISPLAY_MS);

    return () => {
      clearTimeout(timer);
      clock.setActive(false);
    };
  }, [
    clock,
    formation,
    logoBreath,
    mistEffect,
    mistReveal,
    textOpacity,
    textTranslateY,
  ]);

  useEffect(() => {
    if (!minDone || !readyToDismiss || exitingRef.current) return;
    exitingRef.current = true;
    overlayScale.value = withTiming(1.035, {
      duration: EXIT_DURATION_MS,
      easing: Easing.inOut(Easing.cubic),
    });
    overlayOpacity.value = withTiming(
      0,
      {
        duration: EXIT_DURATION_MS,
        easing: Easing.inOut(Easing.cubic),
      },
      (finished) => {
        if (finished) {
          runOnJS(onFinish)();
        }
      }
    );
  }, [minDone, onFinish, overlayOpacity, overlayScale, readyToDismiss]);

  const overlayStyle = useAnimatedStyle(() => ({
    opacity: overlayOpacity.value,
    transform: [{ scale: overlayScale.value }],
  }));

  const textStyle = useAnimatedStyle(() => ({
    opacity: textOpacity.value,
    transform: [{ translateY: textTranslateY.value }],
  }));

  const mistUniforms = useDerivedValue(
    () => ({
      u_resolution: [width, height],
      u_time: mistTime.value,
      u_reveal: mistReveal.value,
    }),
    [width, height]
  );

  const logoLeft = (width - LOGO_SIZE) / 2;
  const logoTop = (height - LOGO_SIZE) / 2 - 42;

  const logoGroupTransform = useDerivedValue(() => [
    { translateX: logoLeft },
    { translateY: logoTop },
    { scale: logoBreath.value },
  ]);

  return (
    <Animated.View
      pointerEvents={minDone && readyToDismiss ? "none" : "auto"}
      style={[
        StyleSheet.absoluteFill,
        styles.overlay,
        { backgroundColor: BG_COLOR },
        overlayStyle,
      ]}
    >
      {Platform.OS !== "web" && width > 0 && height > 0 ? (
        <Canvas pointerEvents="none" style={[StyleSheet.absoluteFill, { width, height }]}>
          {mistEffect ? (
            <Fill>
              <Shader source={mistEffect} uniforms={mistUniforms} />
            </Fill>
          ) : null}

          <Group origin={LOGO_ORIGIN} transform={logoGroupTransform}>
            {ringPaths.map((pair, ringIndex) => (
              <SplashRing
                key={ringIndex}
                ringIndex={ringIndex}
                corePath={pair.corePath}
                haloPath={pair.haloPath}
                formation={formation}
              />
            ))}
          </Group>
        </Canvas>
      ) : null}

      <Animated.View
        pointerEvents="none"
        style={[
          styles.textBlock,
          { top: logoTop + LOGO_SIZE + 26 },
          textStyle,
        ]}
      >
        <Text style={styles.wordmark}>Pulse</Text>
        <Text style={styles.tagline}>Offline messaging without internet</Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    zIndex: 100,
    overflow: "hidden",
  },
  textBlock: {
    position: "absolute",
    left: 24,
    right: 24,
    alignItems: "center",
    gap: 6,
  },
  wordmark: {
    color: TITLE_COLOR,
    fontSize: 26,
    fontWeight: "600",
    letterSpacing: -0.5,
  },
  tagline: {
    color: SUBTITLE_COLOR,
    fontSize: 13.5,
    fontWeight: "400",
    letterSpacing: -0.1,
  },
});
