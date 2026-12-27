import { useEffect, useRef } from "react";
import { Animated, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { MaterialTopTabBarProps } from "expo-router/js-top-tabs";
import { HapticsManager } from "@/core/haptics/HapticsManager";
import { useAppStore } from "@/core/state/appStore";
import { useChatStore } from "@/core/state/chatStore";
import { useConnectionStore } from "@/core/state/connectionStore";
import { useGroupStore } from "@/core/state/groupStore";
import { useTheme } from "@/theme/useTheme";

const DOCK_PADDING_H = 10;
const DOCK_HEIGHT = 60;
const DOCK_BORDER_WIDTH = 1;
const ITEM_WIDTH = 54;
const ITEM_HEIGHT = 46;
const ITEM_GAP = 8;
const ITEM_STEP = ITEM_WIDTH + ITEM_GAP;

export function FloatingTabBar({
  state,
  emitter,
  navigateToTab,
  position,
  insets,
}: MaterialTopTabBarProps) {
  const { colors } = useTheme();
  const avatarValue = useAppStore((s) => s.profile?.avatarValue ?? "🦊");
  const unreadTotal = useChatStore((s) => s.unreadTotal);
  const unreadGroupTotal = useGroupStore((s) => s.unreadGroupTotal);
  const pendingIncomingMap = useConnectionStore((s) => s.pendingIncoming);
  const pendingPairRequestsMap = useConnectionStore(
    (s) => s.pendingPairRequests
  );
  const pendingGroupInvitesCount = useGroupStore(
    (s) => s.pendingInvites.length
  );

  const combinedUnread = unreadTotal + unreadGroupTotal;
  const pendingRequests =
    Object.keys(pendingIncomingMap).length +
    Object.keys(pendingPairRequestsMap).length +
    pendingGroupInvitesCount;

  const activeRouteName = state.routes[state.index]?.name ?? "index";
  const prevIndexRef = useRef(state.index);

  useEffect(() => {
    if (prevIndexRef.current !== state.index) {
      prevIndexRef.current = state.index;
      HapticsManager.selection();
    }
  }, [state.index]);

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

  const inactiveColor = "rgba(255, 255, 255, 0.52)";

  const indicatorTranslateX =
    state.routes.length > 1
      ? position.interpolate({
          inputRange: state.routes.map((_, i) => i),
          outputRange: state.routes.map((_, i) => i * ITEM_STEP),
          extrapolate: "clamp",
        })
      : 0;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrapper, { bottom: Math.max(insets.bottom + 10, 18) }]}
    >
      <View style={styles.dock}>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.slidingHighlight,
            {
              backgroundColor: colors.accentSoft,
              borderColor: colors.glowColor,
              transform: [{ translateX: indicatorTranslateX }],
            },
          ]}
        />

        {/* 1. Radar */}
        <Pressable
          onPress={() => navigateTo("index")}
          accessibilityLabel="Radar"
          style={({ pressed }) => [
            styles.item,
            pressed ? styles.pressed : null,
          ]}
        >
          <Ionicons
            name={activeRouteName === "index" ? "radio" : "radio-outline"}
            size={21}
            color={activeRouteName === "index" ? colors.accent : inactiveColor}
          />
        </Pressable>

        {/* 2. Chats */}
        <Pressable
          onPress={() => navigateTo("chats")}
          accessibilityLabel="Chats"
          style={({ pressed }) => [
            styles.item,
            pressed ? styles.pressed : null,
          ]}
        >
          <View style={styles.iconWithBadge}>
            <Ionicons
              name={
                activeRouteName === "chats" ? "chatbubble" : "chatbubble-outline"
              }
              size={20}
              color={activeRouteName === "chats" ? colors.accent : inactiveColor}
            />
            {combinedUnread > 0 ? (
              <View style={[styles.badge, { backgroundColor: colors.accent }]}>
                <Text style={[styles.badgeText, { color: colors.accentText }]}>
                  {combinedUnread > 99 ? "99+" : combinedUnread}
                </Text>
              </View>
            ) : null}
          </View>
        </Pressable>

        {/* 3. Requests (person icon) */}
        <Pressable
          onPress={() => navigateTo("alerts")}
          accessibilityLabel="Requests"
          style={({ pressed }) => [
            styles.item,
            pressed ? styles.pressed : null,
          ]}
        >
          <View style={styles.iconWithBadge}>
            <Ionicons
              name={
                activeRouteName === "alerts" || pendingRequests > 0
                  ? "person-add"
                  : "person-add-outline"
              }
              size={20}
              color={
                activeRouteName === "alerts" ? colors.accent : inactiveColor
              }
            />
            {pendingRequests > 0 ? (
              <View style={[styles.badge, { backgroundColor: colors.accent }]}>
                <Text style={[styles.badgeText, { color: colors.accentText }]}>
                  {pendingRequests > 99 ? "99+" : pendingRequests}
                </Text>
              </View>
            ) : null}
          </View>
        </Pressable>

        {/* 4. Profile */}
        <Pressable
          onPress={() => navigateTo("profile")}
          accessibilityLabel="Profile"
          style={({ pressed }) => [
            styles.item,
            pressed ? styles.pressed : null,
          ]}
        >
          <View
            style={[
              styles.avatarCircle,
              {
                backgroundColor:
                  activeRouteName === "profile"
                    ? "rgba(255, 255, 255, 0.14)"
                    : "rgba(255, 255, 255, 0.09)",
                borderWidth: activeRouteName === "profile" ? 1.5 : 1,
                borderColor:
                  activeRouteName === "profile"
                    ? colors.accent
                    : "rgba(255, 255, 255, 0.08)",
              },
            ]}
          >
            <Text style={styles.avatarEmoji}>{avatarValue}</Text>
          </View>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
  },
  dock: {
    flexDirection: "row",
    alignItems: "center",
    height: DOCK_HEIGHT,
    paddingHorizontal: DOCK_PADDING_H,
    gap: ITEM_GAP,
    borderRadius: 999,
    backgroundColor: "#1E222C",
    borderWidth: DOCK_BORDER_WIDTH,
    borderColor: "rgba(255, 255, 255, 0.11)",
    ...Platform.select({
      android: { elevation: 14 },
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.48,
        shadowRadius: 20,
      },
    }),
  },
  slidingHighlight: {
    position: "absolute",
    left: DOCK_PADDING_H,
    top: (DOCK_HEIGHT - DOCK_BORDER_WIDTH * 2 - ITEM_HEIGHT) / 2,
    width: ITEM_WIDTH,
    height: ITEM_HEIGHT,
    borderRadius: ITEM_HEIGHT / 2,
    borderWidth: 1,
  },
  item: {
    width: ITEM_WIDTH,
    height: ITEM_HEIGHT,
    borderRadius: ITEM_HEIGHT / 2,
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
    top: -5,
    right: -8,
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
  avatarCircle: {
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
    opacity: 0.78,
  },
});
