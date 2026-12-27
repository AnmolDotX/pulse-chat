import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useTheme } from "@/theme/useTheme";

function TypingDot({ delayMs, color }: { delayMs: number; color: string }) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withDelay(
      delayMs,
      withRepeat(
        withSequence(
          withTiming(1, { duration: 360, easing: Easing.inOut(Easing.ease) }),
          withTiming(0, { duration: 360, easing: Easing.inOut(Easing.ease) }),
          withTiming(0, { duration: 240 })
        ),
        -1,
        false
      )
    );
    return () => {
      cancelAnimation(progress);
    };
  }, [delayMs, progress]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: 0.35 + progress.value * 0.65,
    transform: [{ translateY: -progress.value * 3.5 }],
  }));

  return (
    <Animated.View
      style={[styles.dot, { backgroundColor: color }, animatedStyle]}
    />
  );
}

interface TypingDotsBubbleProps {
  label?: string;
}

export function TypingDotsBubble({ label }: TypingDotsBubbleProps) {
  const { colors } = useTheme();

  return (
    <View style={styles.wrap}>
      {label ? (
        <Text style={[styles.label, { color: colors.textMuted }]} numberOfLines={1}>
          {label}
        </Text>
      ) : null}
      <View style={[styles.bubble, { backgroundColor: colors.surface }]}>
        <TypingDot delayMs={0} color={colors.accent} />
        <TypingDot delayMs={160} color={colors.accent} />
        <TypingDot delayMs={320} color={colors.accent} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignSelf: "flex-start",
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 10,
    gap: 4,
  },
  label: {
    fontSize: 11.5,
    fontWeight: "500",
    marginLeft: 4,
  },
  bubble: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 18,
    borderBottomLeftRadius: 6,
    alignSelf: "flex-start",
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
});
