import { useCallback, useEffect, useRef, useState } from "react";
import {
  LayoutChangeEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import {
  Canvas,
  Fill,
  Shader,
  Skia,
  type SkRuntimeEffect,
} from "@shopify/react-native-skia";
import type { NearbyStranger } from "@/core/state/discoveryStore";
import { useTheme } from "@/theme/useTheme";
import { OrbShaderCanvas } from "@/components/OrbShaderCanvas";

// Spacetime-fabric dot grid: circular fade around the orb + outward sweeping radar wave.
const DOT_GRID_SKSL = `
uniform float2 u_resolution;
uniform float u_time;
uniform float u_waveStrength;
uniform float3 u_accent;

half4 main(float2 fragCoord) {
  float2 center = 0.5 * u_resolution;
  float minDim = min(u_resolution.x, u_resolution.y);
  float2 uv = (fragCoord - center) / (0.5 * minDim);
  float r = length(uv);

  // Subtle gravitational lens warp pulling the dot grid gently toward the orb center.
  float bend = 1.0 - 0.16 * exp(-r * r * 2.6);
  float2 warpedCoord = center + (fragCoord - center) * bend;

  float spacing = 22.0;
  float dotRadius = 1.2;
  float2 cell = fract(warpedCoord / spacing) * spacing - 0.5 * spacing;
  float d = length(cell);
  float dot = smoothstep(dotRadius + 0.55, dotRadius - 0.35, d);

  // Pure circular ring fade: clean black behind the orb, fading out smoothly in a circle.
  float centerFade = smoothstep(0.54, 0.78, r);
  float outerFade = smoothstep(1.0, 0.74, r);
  float mask = centerFade * outerFade;

  // Outward circular radar wave sweeping across the dot ring.
  float wavePhase = fract(u_time * 0.24);
  float waveR = mix(0.50, 1.08, wavePhase);
  float waveBand = exp(-pow((r - waveR) * 11.0, 2.0));
  float waveFade = smoothstep(0.0, 0.12, wavePhase) * smoothstep(1.0, 0.72, wavePhase);
  float wave = waveBand * waveFade * u_waveStrength;

  float baseAlpha = dot * mask * 0.26;
  float boostAlpha = dot * mask * wave * 0.52;
  float alpha = clamp(baseAlpha + boostAlpha, 0.0, 1.0);
  float3 dotColor = mix(float3(1.0), u_accent, wave * 0.65);
  return half4(half3(dotColor * alpha), half(alpha));
}
`;

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.slice(0, 6);
  const value = Number.parseInt(full, 16);
  if (Number.isNaN(value)) {
    return [1, 1, 1];
  }
  return [
    ((value >> 16) & 255) / 255,
    ((value >> 8) & 255) / 255,
    (value & 255) / 255,
  ];
}

let cachedDotGridEffect: SkRuntimeEffect | null | undefined;
function getDotGridEffect(): SkRuntimeEffect | null {
  if (cachedDotGridEffect !== undefined) {
    return cachedDotGridEffect;
  }
  if (Platform.OS === "web") {
    cachedDotGridEffect = null;
    return cachedDotGridEffect;
  }
  try {
    cachedDotGridEffect = Skia.RuntimeEffect.Make(DOT_GRID_SKSL);
  } catch {
    cachedDotGridEffect = null;
  }
  return cachedDotGridEffect;
}

function DotGridBackground({
  width,
  height,
  active,
  accentColor,
}: {
  width: number;
  height: number;
  active: boolean;
  accentColor: string;
}) {
  const effect = getDotGridEffect();
  const [ar, ag, ab] = hexToRgb(accentColor);
  const time = useSharedValue(0);
  const speed = useSharedValue(active ? 1 : 0);
  const waveStrength = useSharedValue(active ? 1 : 0);
  const activeRef = useRef(active);

  const clock = useFrameCallback((frame) => {
    const dtMs = Math.min(frame.timeSincePreviousFrame ?? 16, 48);
    time.value = (time.value + (dtMs / 1000) * speed.value) % 900;
  }, false);

  const stopClockIfInactive = useCallback(() => {
    if (!activeRef.current) {
      clock.setActive(false);
    }
  }, [clock]);

  useEffect(() => {
    activeRef.current = active;
    waveStrength.value = withTiming(active ? 1 : 0, {
      duration: active ? 950 : 900,
      easing: Easing.inOut(Easing.cubic),
    });

    if (active && effect != null) {
      clock.setActive(true);
      speed.value = withTiming(1, {
        duration: 950,
        easing: Easing.inOut(Easing.cubic),
      });
    } else {
      speed.value = withTiming(
        0,
        {
          duration: 900,
          easing: Easing.inOut(Easing.cubic),
        },
        (finished) => {
          if (finished) {
            runOnJS(stopClockIfInactive)();
          }
        }
      );
    }
  }, [active, clock, effect, speed, stopClockIfInactive, waveStrength]);

  useEffect(() => {
    return () => {
      clock.setActive(false);
    };
  }, [clock]);

  const uniforms = useDerivedValue(
    () => ({
      u_resolution: [width, height],
      u_time: time.value,
      u_waveStrength: waveStrength.value,
      u_accent: [ar, ag, ab],
    }),
    [width, height, ar, ag, ab]
  );

  if (!effect || width <= 0 || height <= 0) {
    return null;
  }
  return (
    <Canvas
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { width, height }]}
    >
      <Fill>
        <Shader source={effect} uniforms={uniforms} />
      </Fill>
    </Canvas>
  );
}

interface SoftPulseWaveProps {
  size: number;
  delayMs: number;
  active: boolean;
  borderColor: string;
}

function SoftPulseWave({
  size,
  delayMs,
  active,
  borderColor,
}: SoftPulseWaveProps) {
  const scale = useSharedValue(0.5);
  const opacity = useSharedValue(0);
  const masterOpacity = useSharedValue(active ? 1 : 0);
  const activeRef = useRef(active);

  const stopWavesIfInactive = useCallback(() => {
    if (!activeRef.current) {
      cancelAnimation(scale);
      cancelAnimation(opacity);
    }
  }, [opacity, scale]);

  useEffect(() => {
    activeRef.current = active;
    if (active) {
      scale.value = 0.5;
      opacity.value = 0.28;
      scale.value = withDelay(
        delayMs,
        withRepeat(
          withTiming(1.12, { duration: 3600, easing: Easing.out(Easing.cubic) }),
          -1,
          false
        )
      );
      opacity.value = withDelay(
        delayMs,
        withRepeat(
          withTiming(0, { duration: 3600, easing: Easing.out(Easing.quad) }),
          -1,
          false
        )
      );
      masterOpacity.value = withTiming(1, {
        duration: 950,
        easing: Easing.inOut(Easing.cubic),
      });
    } else {
      masterOpacity.value = withTiming(
        0,
        {
          duration: 900,
          easing: Easing.inOut(Easing.cubic),
        },
        (finished) => {
          if (finished) {
            runOnJS(stopWavesIfInactive)();
          }
        }
      );
    }
  }, [active, delayMs, masterOpacity, opacity, scale, stopWavesIfInactive]);

  useEffect(() => {
    return () => {
      cancelAnimation(scale);
      cancelAnimation(opacity);
      cancelAnimation(masterOpacity);
    };
  }, [masterOpacity, opacity, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value * masterOpacity.value,
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.waveRing,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderColor,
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
  const haloScale = useSharedValue(1);
  const haloOpacity = useSharedValue(0.45);

  useEffect(() => {
    appear.value = withSpring(1, { damping: 14, stiffness: 150 });
  }, [appear]);

  useEffect(() => {
    haloScale.value = withRepeat(
      withSequence(
        withTiming(1.22, { duration: 1800, easing: Easing.inOut(Easing.ease) }),
        withTiming(1.0, { duration: 1800, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      true
    );
    haloOpacity.value = withRepeat(
      withSequence(
        withTiming(0.22, { duration: 1800, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.55, { duration: 1800, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      true
    );
    return () => {
      cancelAnimation(haloScale);
      cancelAnimation(haloOpacity);
    };
  }, [haloOpacity, haloScale]);

  useEffect(() => {
    if (isRequested) {
      pulse.value = withRepeat(
        withTiming(1.08, { duration: 850, easing: Easing.inOut(Easing.ease) }),
        -1,
        true
      );
    } else {
      pulse.value = withTiming(1, { duration: 220 });
    }
  }, [isRequested, pulse]);

  const containerAnimStyle = useAnimatedStyle(() => ({
    opacity: appear.value,
    transform: [{ scale: appear.value * pulse.value }],
  }));

  const haloAnimStyle = useAnimatedStyle(() => ({
    opacity: haloOpacity.value,
    transform: [{ scale: haloScale.value }],
  }));

  const radius = maxRadius * stranger.radiusFactor;
  const x = centerX + Math.cos(stranger.angle) * radius - 44;
  const y = centerY + Math.sin(stranger.angle) * radius - 42;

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
        <View style={styles.bubbleAvatarWrap}>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.bubbleHalo,
              { backgroundColor: colors.glowColor },
              haloAnimStyle,
            ]}
          />
          <View
            style={[
              styles.bubbleAvatar,
              {
                backgroundColor: "#1E222C",
                borderColor: colors.accent,
              },
            ]}
          >
            <Text style={styles.bubbleEmoji}>{stranger.avatarValue}</Text>
          </View>
        </View>
        <View style={styles.bubbleLabelPill}>
          <View
            style={[styles.bubbleDot, { backgroundColor: colors.accent }]}
          />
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
  localAvatar?: string;
  isDiscovering: boolean;
  isFocused?: boolean;
  strangers: NearbyStranger[];
  outgoingRequestEndpointId: string | null;
  sheetProgress: SharedValue<number>;
  sheetExpandedHeight: SharedValue<number>;
  onSelectStranger: (stranger: NearbyStranger) => void;
}

export function RadarCanvas({
  isDiscovering,
  strangers,
  outgoingRequestEndpointId,
  sheetProgress,
  sheetExpandedHeight,
  onSelectStranger,
}: RadarCanvasProps) {
  const { colors, orbConfig } = useTheme();
  const [size, setSize] = useState({ width: 0, height: 0 });

  const floatY = useSharedValue(0);
  const orbScale = useSharedValue(1);
  const auraScale = useSharedValue(0.96);
  const auraOpacity = useSharedValue(0.6);
  const auraMaster = useSharedValue(isDiscovering ? 1 : 0);
  const activeRef = useRef(isDiscovering);

  // Stay driven purely by isDiscovering (not isFocused) so ViewPager2 tab swipes never flash/flicker.
  const isActive = isDiscovering;
  const hasStrangers = strangers.length > 0;

  const stopAmbientIfInactive = useCallback(() => {
    if (!activeRef.current) {
      cancelAnimation(auraScale);
      cancelAnimation(auraOpacity);
    }
  }, [auraOpacity, auraScale]);

  useEffect(() => {
    activeRef.current = isActive;
    auraMaster.value = withTiming(
      isActive ? 1 : 0,
      {
        duration: isActive ? 950 : 900,
        easing: Easing.inOut(Easing.cubic),
      },
      (finished) => {
        if (finished && !isActive) {
          runOnJS(stopAmbientIfInactive)();
        }
      }
    );
  }, [auraMaster, isActive, stopAmbientIfInactive]);

  useEffect(() => {
    if (!isActive) {
      floatY.value = withTiming(0, {
        duration: 900,
        easing: Easing.inOut(Easing.cubic),
      });
      orbScale.value = withTiming(1, {
        duration: 900,
        easing: Easing.inOut(Easing.cubic),
      });
      return;
    }

    floatY.value = withRepeat(
      withSequence(
        withTiming(-5, { duration: 3600, easing: Easing.inOut(Easing.ease) }),
        withTiming(5, { duration: 3600, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      true
    );
    orbScale.value = withRepeat(
      withSequence(
        withTiming(1.015, { duration: 4000, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.985, { duration: 4000, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      true
    );
    auraScale.value = withRepeat(
      withSequence(
        withTiming(1.1, { duration: 4000, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.94, { duration: 4000, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      true
    );
    auraOpacity.value = withRepeat(
      withSequence(
        withTiming(hasStrangers ? 0.36 : 0.62, {
          duration: 4000,
          easing: Easing.inOut(Easing.ease),
        }),
        withTiming(hasStrangers ? 0.22 : 0.4, {
          duration: 4000,
          easing: Easing.inOut(Easing.ease),
        })
      ),
      -1,
      true
    );
  }, [auraOpacity, auraScale, floatY, hasStrangers, isActive, orbScale]);

  useEffect(() => {
    return () => {
      cancelAnimation(floatY);
      cancelAnimation(orbScale);
      cancelAnimation(auraScale);
      cancelAnimation(auraOpacity);
      cancelAnimation(auraMaster);
    };
  }, [auraMaster, auraOpacity, auraScale, floatY, orbScale]);

  const radarTransformStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: -sheetProgress.value * (sheetExpandedHeight.value * 0.5) },
      { scale: interpolate(sheetProgress.value, [0, 1], [1, 0.72], "clamp") },
    ],
  }));

  const dotGridShiftStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: -sheetProgress.value * (sheetExpandedHeight.value * 0.5) },
    ],
  }));

  const auraAnimStyle = useAnimatedStyle(() => ({
    opacity: auraOpacity.value * auraMaster.value,
    transform: [
      { scale: interpolate(auraMaster.value, [0, 1], [0.74, 1]) * auraScale.value },
    ],
  }));

  const orbAnimStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: floatY.value },
      { scale: orbScale.value },
    ],
  }));

  const handleLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width !== size.width || height !== size.height) {
      setSize({ width, height });
    }
  };

  const diameter = Math.min(size.width, size.height) * 0.88;
  const orbSize = Math.min(diameter * 0.78, 252);
  const shaderOrbSize = Math.round(orbSize * 1.48);
  const auraSize = orbSize * 1.6;
  const waveSize = diameter * 0.94;
  const centerX = size.width / 2;
  const centerY = size.height / 2;
  const maxRadius = diameter / 2;

  return (
    <View style={styles.container} onLayout={handleLayout}>
      {size.width > 0 && size.height > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, dotGridShiftStyle]}
        >
          <DotGridBackground
            width={size.width}
            height={size.height}
            active={isActive}
            accentColor={colors.accent}
          />
        </Animated.View>
      ) : null}

      {diameter > 0 ? (
        <Animated.View
          style={[
            styles.radarGroup,
            StyleSheet.absoluteFill,
            radarTransformStyle,
          ]}
        >
          {/* Soft multi-stop radial ambient aura blending into #0A0B0D */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.absCenter,
              {
                width: auraSize,
                height: auraSize,
                borderRadius: auraSize / 2,
                backgroundImage: `radial-gradient(circle, ${colors.glowColor} 0%, ${colors.accentSoft} 38%, transparent 72%)`,
              },
              auraAnimStyle,
            ]}
          />

          {/* Subtle expanding pulse rings matching theme accent */}
          <SoftPulseWave
            size={waveSize}
            delayMs={0}
            active={isActive}
            borderColor={colors.accent}
          />
          <SoftPulseWave
            size={waveSize}
            delayMs={1800}
            active={isActive}
            borderColor={colors.accent}
          />

          {/* Full-vibrancy Skia 3D orb (dims softly only when discovery is paused) */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.orbFrame,
              { width: shaderOrbSize, height: shaderOrbSize },
              orbAnimStyle,
            ]}
          >
            <OrbShaderCanvas
              themeId={orbConfig.id}
              size={shaderOrbSize}
              active={isActive}
              hideAuraWhenInactive
            />
          </Animated.View>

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

      {/* Bottom fade-out veil into dark obsidian background */}
      <View
        pointerEvents="none"
        style={[
          styles.bottomVeil,
          {
            backgroundImage: `linear-gradient(to bottom, transparent 0%, ${colors.background} 100%)`,
          },
        ]}
      />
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
  absCenter: {
    position: "absolute",
  },
  waveRing: {
    position: "absolute",
    borderWidth: 1,
  },
  orbFrame: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
  },
  bubbleAnchor: {
    position: "absolute",
    width: 88,
    alignItems: "center",
    zIndex: 5,
  },
  bubblePressable: {
    alignItems: "center",
    gap: 5,
  },
  bubbleAvatarWrap: {
    width: 62,
    height: 62,
    alignItems: "center",
    justifyContent: "center",
  },
  bubbleHalo: {
    position: "absolute",
    width: 62,
    height: 62,
    borderRadius: 31,
  },
  bubbleAvatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    ...Platform.select({
      android: { elevation: 8 },
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.45,
        shadowRadius: 8,
      },
    }),
  },
  bubbleEmoji: {
    fontSize: 25,
  },
  bubbleLabelPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    maxWidth: 120,
    backgroundColor: "#1E222C",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
    ...Platform.select({
      android: { elevation: 6 },
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.38,
        shadowRadius: 6,
      },
    }),
  },
  bubbleDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  bubbleName: {
    fontSize: 11.5,
    fontWeight: "700",
    flexShrink: 1,
  },
  bottomVeil: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: 60,
    zIndex: 1,
  },
  pressed: {
    opacity: 0.78,
  },
});
