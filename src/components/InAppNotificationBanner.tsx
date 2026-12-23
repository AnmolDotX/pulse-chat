import { useEffect } from "react";
import { Platform, Pressable, StatusBar, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useAudioPlayer } from "expo-audio";
import { useRouter } from "expo-router";
import Animated, { FadeInUp, FadeOutUp } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNotificationStore } from "@/core/state/notificationStore";
import { useTheme } from "@/theme/useTheme";

export function InAppNotificationBanner() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const current = useNotificationStore((s) => s.current);
  const dismiss = useNotificationStore((s) => s.dismiss);
  const chimePlayer = useAudioPlayer(
    require("../../assets/sounds/pulse-notify.wav")
  );

  useEffect(() => {
    if (!current?.id) return;
    void (async () => {
      try {
        await chimePlayer.seekTo(0);
        chimePlayer.play();
      } catch {
        // Ignore audio focus or hardware playback errors.
      }
    })();
  }, [current?.id, chimePlayer]);

  if (!current) return null;

  const topOffset =
    Math.max(
      insets.top,
      Platform.OS === "android" ? (StatusBar.currentHeight ?? 0) : 0
    ) + 8;

  const handlePress = () => {
    const route = current.route;
    dismiss();
    if (route) {
      router.push(route as never);
    }
  };

  return (
    <Animated.View
      key={current.id}
      entering={FadeInUp.duration(220)}
      exiting={FadeOutUp.duration(180)}
      style={[
        styles.wrapper,
        {
          top: topOffset,
        },
      ]}
    >
      <Pressable
        onPress={handlePress}
        style={({ pressed }) => [
          styles.card,
          {
            backgroundColor: colors.surface,
            shadowColor: isDark ? "#000000" : "#0E0F12",
            shadowOpacity: isDark ? 0.45 : 0.12,
          },
          pressed ? styles.pressed : null,
        ]}
      >
        <View
          style={[
            styles.avatarTile,
            { backgroundColor: colors.surfaceMuted },
          ]}
        >
          {current.avatarEmoji ? (
            <Text style={styles.emoji}>{current.avatarEmoji}</Text>
          ) : (
            <Ionicons
              name="notifications"
              size={18}
              color={colors.textPrimary}
            />
          )}
        </View>

        <View style={styles.textWrap}>
          <Text
            style={[styles.title, { color: colors.textPrimary }]}
            numberOfLines={1}
          >
            {current.title}
          </Text>
          <Text
            style={[styles.body, { color: colors.textSecondary }]}
            numberOfLines={2}
          >
            {current.body}
          </Text>
        </View>

        {current.actionLabel ? (
          <View
            style={[
              styles.actionPill,
              { backgroundColor: colors.accent },
            ]}
          >
            <Text
              style={[styles.actionLabel, { color: colors.accentText }]}
            >
              {current.actionLabel}
            </Text>
          </View>
        ) : null}

        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            dismiss();
          }}
          hitSlop={10}
          style={[
            styles.closeBtn,
            { backgroundColor: colors.surfaceMuted },
          ]}
        >
          <Ionicons name="close" size={14} color={colors.textSecondary} />
        </Pressable>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: "absolute",
    left: 14,
    right: 14,
    zIndex: 999,
    elevation: 10,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    shadowRadius: 20,
    elevation: 8,
  },
  avatarTile: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  emoji: {
    fontSize: 20,
  },
  textWrap: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 14,
    fontWeight: "600",
    letterSpacing: -0.1,
  },
  body: {
    fontSize: 12.5,
    lineHeight: 16,
  },
  actionPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  actionLabel: {
    fontSize: 12,
    fontWeight: "600",
  },
  closeBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: {
    opacity: 0.82,
  },
});
