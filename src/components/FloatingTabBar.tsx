import type { ComponentProps } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { Tabs } from "expo-router";
import { useAppStore } from "@/core/state/appStore";
import { useChatStore } from "@/core/state/chatStore";
import { useGroupStore } from "@/core/state/groupStore";
import { useTheme } from "@/theme/useTheme";

type TabBarProps = Parameters<
  NonNullable<ComponentProps<typeof Tabs>["tabBar"]>
>[0];

const RIGHT_TABS = ["chats", "profile"] as const;

export function FloatingTabBar({
  state,
  emitter,
  navigateToTab,
  insets,
}: TabBarProps) {
  const { colors, isDark } = useTheme();
  const avatarValue = useAppStore((s) => s.profile?.avatarValue ?? "🦊");
  const unreadTotal = useChatStore((s) => s.unreadTotal);
  const unreadGroupTotal = useGroupStore((s) => s.unreadGroupTotal);
  const combinedUnread = unreadTotal + unreadGroupTotal;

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
      style={[styles.wrapper, { bottom: Math.max(insets.bottom + 8, 16) }]}
    >
      {/* Left floating pill: Radar */}
      <Pressable
        onPress={() => navigateTo("index")}
        style={({ pressed }) => [
          styles.radarPill,
          isOnRadar
            ? { backgroundColor: colors.accent }
            : { backgroundColor: colors.surface },
          pressed ? styles.pressed : null,
        ]}
      >
        <Ionicons
          name={isOnRadar ? "radio" : "radio-outline"}
          size={19}
          color={isOnRadar ? colors.accentText : colors.textPrimary}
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

      {/* Right grouped obsidian pill: Chats, Profile */}
      <View
        style={[
          styles.groupPill,
          {
            backgroundColor: isDark ? "#1C1F26" : "#14161A",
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
                isFocused
                  ? { backgroundColor: "rgba(255, 255, 255, 0.16)" }
                  : null,
                pressed ? styles.pressed : null,
              ]}
            >
              {tabName === "chats" ? (
                <View style={styles.iconWithBadge}>
                  <Ionicons
                    name={isFocused ? "chatbubble" : "chatbubble-outline"}
                    size={19}
                    color={
                      isFocused ? "#FFFFFF" : "rgba(255, 255, 255, 0.68)"
                    }
                  />
                  {combinedUnread > 0 ? (
                    <View
                      style={[styles.badge, { backgroundColor: "#FFFFFF" }]}
                    >
                      <Text
                        style={[styles.badgeText, { color: "#111214" }]}
                      >
                        {combinedUnread > 99 ? "99+" : combinedUnread}
                      </Text>
                    </View>
                  ) : null}
                </View>
              ) : (
                <View
                  style={[
                    styles.avatarBadge,
                    {
                      backgroundColor: isFocused
                        ? "rgba(255, 255, 255, 0.22)"
                        : "rgba(255, 255, 255, 0.12)",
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
