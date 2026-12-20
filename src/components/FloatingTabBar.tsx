import type { ComponentProps } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { Tabs } from "expo-router";
import { useAppStore } from "@/core/state/appStore";
import { useConnectionStore } from "@/core/state/connectionStore";
import { useTheme } from "@/theme/useTheme";

type TabBarProps = Parameters<
  NonNullable<ComponentProps<typeof Tabs>["tabBar"]>
>[0];

const RIGHT_TABS = ["transfers", "chats", "profile"] as const;

export function FloatingTabBar({
  state,
  emitter,
  navigateToTab,
  insets,
}: TabBarProps) {
  const { colors, isDark } = useTheme();
  const avatarValue = useAppStore((s) => s.profile?.avatarValue ?? "🦊");
  const pendingCount = useConnectionStore(
    (s) => Object.keys(s.pendingIncoming).length
  );

  const activeRouteName = state.routes[state.index]?.name ?? "index";
  const isOnRadar = activeRouteName === "index";

  const navigateTo = (routeName: string) => {
    const route = state.routes.find((r) => r.name === routeName);
    if (!route) return;
    const isFocused = activeRouteName === routeName;
    const event = emitter.emit({
      type: "tabPress",
      target: route.key,
      canPreventDefault: true,
    });
    if (!isFocused && !event.defaultPrevented) {
      navigateToTab(route.key);
    }
  };

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrapper, { bottom: Math.max(insets.bottom, 12) }]}
    >
      {/* Left floating pill: Radar */}
      <Pressable
        onPress={() => navigateTo("index")}
        style={({ pressed }) => [
          styles.radarPill,
          isOnRadar
            ? {
                backgroundColor: colors.accent,
                borderColor: colors.accent,
              }
            : {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
          pressed ? styles.pressed : null,
        ]}
      >
        <Ionicons
          name={isOnRadar ? "radio" : "radio-outline"}
          size={19}
          color={isOnRadar ? colors.accentText : colors.accent}
        />
        <Text
          style={[
            styles.radarLabel,
            {
              color: isOnRadar ? colors.accentText : colors.textPrimary,
            },
          ]}
        >
          Radar
        </Text>
      </Pressable>

      {/* Right grouped pill: Transfers, Chats, Profile */}
      <View
        style={[
          styles.groupPill,
          {
            backgroundColor: isDark ? "rgba(20, 27, 23, 0.96)" : colors.surface,
            borderColor: colors.border,
          },
        ]}
      >
        {RIGHT_TABS.map((tabName) => {
          const isFocused = activeRouteName === tabName;

          return (
            <Pressable
              key={tabName}
              onPress={() => navigateTo(tabName)}
              style={({ pressed }) => [
                styles.iconTab,
                isFocused ? { backgroundColor: colors.accentSoft } : null,
                pressed ? styles.pressed : null,
              ]}
            >
              {tabName === "transfers" ? (
                <Ionicons
                  name={isFocused ? "swap-vertical" : "swap-vertical-outline"}
                  size={20}
                  color={isFocused ? colors.accent : colors.textSecondary}
                />
              ) : tabName === "chats" ? (
                <View style={styles.iconWithBadge}>
                  <Ionicons
                    name={isFocused ? "chatbubble" : "chatbubble-outline"}
                    size={19}
                    color={isFocused ? colors.accent : colors.textSecondary}
                  />
                  {pendingCount > 0 ? (
                    <View
                      style={[styles.badge, { backgroundColor: colors.accent }]}
                    >
                      <Text
                        style={[
                          styles.badgeText,
                          { color: colors.accentText },
                        ]}
                      >
                        {pendingCount > 9 ? "9+" : pendingCount}
                      </Text>
                    </View>
                  ) : null}
                </View>
              ) : (
                <View
                  style={[
                    styles.avatarBadge,
                    {
                      borderColor: isFocused ? colors.accent : colors.border,
                      backgroundColor: colors.surfaceMuted,
                    },
                  ]}
                >
                  <Text style={styles.avatarEmoji}>{avatarValue}</Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: "absolute",
    left: 16,
    right: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  radarPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 54,
    paddingHorizontal: 20,
    borderRadius: 999,
    borderWidth: 1,
    ...Platform.select({
      android: { elevation: 6 },
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.14,
        shadowRadius: 10,
      },
    }),
  },
  radarLabel: {
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  groupPill: {
    flexDirection: "row",
    alignItems: "center",
    height: 54,
    paddingHorizontal: 6,
    borderRadius: 999,
    borderWidth: 1,
    gap: 4,
    ...Platform.select({
      android: { elevation: 6 },
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.12,
        shadowRadius: 10,
      },
    }),
  },
  iconTab: {
    width: 48,
    height: 42,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  iconWithBadge: {
    position: "relative",
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: -6,
    right: -9,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    fontSize: 10,
    fontWeight: "800",
  },
  avatarBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarEmoji: {
    fontSize: 14,
  },
  pressed: {
    opacity: 0.8,
  },
});
