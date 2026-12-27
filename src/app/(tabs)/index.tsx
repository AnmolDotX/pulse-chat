import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { ConnectedDevicesSheet } from "@/components/ConnectedDevicesSheet";
import { RadarCanvas } from "@/components/RadarCanvas";
import { HapticsManager } from "@/core/haptics/HapticsManager";
import { NetworkingCoordinator } from "@/core/networking/NetworkingCoordinator";
import { PermissionManager } from "@/core/permissions/PermissionManager";
import { useAppStore } from "@/core/state/appStore";
import { useConnectionStore } from "@/core/state/connectionStore";
import {
  useDiscoveryStore,
  type NearbyStranger,
} from "@/core/state/discoveryStore";
import { useTheme } from "@/theme/useTheme";

const PULL_THRESHOLD = 44;
const PULL_MAX = 64;
const PULL_SPRING_CONFIG = { damping: 20, stiffness: 260 };

export default function RadarScreen() {
  const [isFocused, setIsFocused] = useState(true);
  const [isPullRefreshing, setIsPullRefreshing] = useState(false);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const sheetProgress = useSharedValue(0);
  const sheetExpandedHeight = useSharedValue(220);
  const pullY = useSharedValue(0);
  const isRefreshingSV = useSharedValue(0);
  const collapsedSheetClearance = Math.max(insets.bottom + 10, 18) + 142;

  const profile = useAppStore((s) => s.profile);
  const permissionsGranted = useAppStore((s) => s.permissionsGranted);
  const radioStatus = useAppStore((s) => s.radioStatus);

  const isDiscovering = useDiscoveryStore((s) => s.isDiscovering);
  const isTransitioning = useDiscoveryStore((s) => s.isTransitioning);
  const lastError = useDiscoveryStore((s) => s.lastError);
  const nearbyStrangersMap = useDiscoveryStore((s) => s.nearbyStrangers);

  const outgoingRequestEndpointId = useConnectionStore(
    (s) => s.outgoingRequestEndpointId
  );

  const strangers = useMemo(
    () => Object.values(nearbyStrangersMap),
    [nearbyStrangersMap]
  );

  const canRunNearby =
    Boolean(profile) &&
    permissionsGranted &&
    radioStatus.bluetoothEnabled &&
    radioStatus.wifiEnabled;

  useEffect(() => {
    if (!profile || !canRunNearby || NetworkingCoordinator.isUserPaused()) return;
    void NetworkingCoordinator.start(profile);
  }, [canRunNearby, profile]);

  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      void NetworkingCoordinator.refreshTrustedPeers();
      return () => {
        setIsFocused(false);
      };
    }, [])
  );

  const handleToggleDiscovery = () => {
    if (!profile || isTransitioning) return;
    HapticsManager.light();
    if (isDiscovering) {
      NetworkingCoordinator.setUserPaused(true);
      void NetworkingCoordinator.pauseDiscoveryScan();
      return;
    }

    if (!canRunNearby) {
      Alert.alert(
        "Nearby Radios Off",
        "Enable Bluetooth, Wi-Fi, and Nearby permissions to scan for devices.",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Enable Bluetooth",
            onPress: () => void PermissionManager.requestEnableBluetooth(),
          },
        ]
      );
      return;
    }

    void NetworkingCoordinator.triggerDiscoveryScan(profile);
  };

  const handlePullRefresh = useCallback(() => {
    if (!profile) return;
    if (!canRunNearby) {
      Alert.alert(
        "Nearby Radios Off",
        "Enable Bluetooth, Wi-Fi, and Nearby permissions to scan for devices.",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Enable Bluetooth",
            onPress: () => void PermissionManager.requestEnableBluetooth(),
          },
        ]
      );
      return;
    }
    HapticsManager.medium();
    setIsPullRefreshing(true);
    void NetworkingCoordinator.triggerDiscoveryScan(profile).finally(() => {
      setIsPullRefreshing(false);
    });
  }, [canRunNearby, profile]);

  useEffect(() => {
    isRefreshingSV.value = withTiming(isPullRefreshing ? 1 : 0, {
      duration: 180,
    });
  }, [isPullRefreshing, isRefreshingSV]);

  const pullDownGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY(18)
        .failOffsetY(-10)
        .failOffsetX([-16, 16])
        .onUpdate((event) => {
          if (event.translationY > 0) {
            pullY.value = Math.min(PULL_MAX, event.translationY * 0.55);
          }
        })
        .onEnd(() => {
          if (pullY.value >= PULL_THRESHOLD) {
            runOnJS(handlePullRefresh)();
          }
        })
        .onFinalize(() => {
          pullY.value = withSpring(0, PULL_SPRING_CONFIG);
        }),
    [handlePullRefresh, pullY]
  );

  const pullIndicatorStyle = useAnimatedStyle(() => {
    const y = Math.max(pullY.value, isRefreshingSV.value * PULL_THRESHOLD);
    return {
      opacity: interpolate(y, [0, 12, PULL_THRESHOLD], [0, 0.55, 1], "clamp"),
      transform: [
        {
          translateY: interpolate(y, [0, PULL_MAX], [-32, 14], "clamp"),
        },
        {
          scale: interpolate(y, [0, PULL_THRESHOLD], [0.75, 1], "clamp"),
        },
      ],
    };
  });

  const pullIconStyle = useAnimatedStyle(() => ({
    transform: [
      {
        rotate: `${interpolate(
          pullY.value,
          [0, PULL_THRESHOLD],
          [0, 180],
          "clamp"
        )}deg`,
      },
    ],
  }));

  const handleSelectStranger = (stranger: NearbyStranger) => {
    if (outgoingRequestEndpointId === stranger.endpointId) return;
    HapticsManager.medium();
    void NetworkingCoordinator.requestConnection(stranger.endpointId).catch(
      () => {
        Alert.alert(
          "Connection Failed",
          "Could not send the connection request. Make sure the device is still nearby."
        );
      }
    );
  };

  const showRadioBanner =
    !radioStatus.bluetoothEnabled || !radioStatus.wifiEnabled;

  return (
    <SafeAreaView
      edges={["top"]}
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      {/* Top Bar: zen borderless discovery toggle */}
      <View style={styles.topBar}>
        <Pressable
          onPress={handleToggleDiscovery}
          disabled={isTransitioning}
          style={({ pressed }) => [
            styles.statusPill,
            pressed && !isTransitioning
              ? { backgroundColor: colors.surfaceMuted }
              : null,
          ]}
        >
          {isTransitioning ? (
            <ActivityIndicator size="small" color={colors.textSecondary} />
          ) : isDiscovering ? (
            <View
              style={[styles.statusDot, { backgroundColor: colors.success }]}
            />
          ) : (
            <Ionicons name="refresh-outline" size={14} color={colors.accent} />
          )}
          <Text
            style={[
              styles.statusText,
              { color: isDiscovering ? colors.textSecondary : colors.accent },
            ]}
          >
            {isTransitioning
              ? isDiscovering
                ? "Stopping…"
                : "Starting…"
              : isDiscovering
                ? "Discovering…"
                : "Scan again"}
          </Text>
          {!isTransitioning && isDiscovering ? (
            <Ionicons name="pause" size={12} color={colors.textMuted} />
          ) : null}
        </Pressable>
      </View>

      {showRadioBanner ? (
        <View
          style={[
            styles.banner,
            { backgroundColor: colors.warningSoft },
          ]}
        >
          <Ionicons name="warning-outline" size={16} color={colors.warning} />
          <Text
            style={[styles.bannerText, { color: colors.textPrimary }]}
            numberOfLines={2}
          >
            {!radioStatus.bluetoothEnabled
              ? "Bluetooth is off. Turn it on to discover peers."
              : "Wi-Fi is off. Turn it on for faster direct links."}
          </Text>
          <Pressable
            onPress={() =>
              !radioStatus.bluetoothEnabled
                ? void PermissionManager.requestEnableBluetooth()
                : void PermissionManager.openWifiSettings()
            }
            style={[styles.bannerAction, { backgroundColor: colors.warning }]}
          >
            <Text style={styles.bannerActionText}>
              {!radioStatus.bluetoothEnabled ? "Enable" : "Wi-Fi"}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {lastError ? (
        <View
          style={[styles.errorBanner, { backgroundColor: colors.dangerSoft }]}
        >
          <Text
            style={[styles.errorBannerText, { color: colors.textPrimary }]}
            numberOfLines={2}
          >
            {lastError}
          </Text>
          <Pressable
            onPress={() => useDiscoveryStore.getState().setLastError(null)}
          >
            <Ionicons name="close" size={16} color={colors.danger} />
          </Pressable>
        </View>
      ) : null}

      <GestureDetector gesture={pullDownGesture}>
        <View
          style={[
            styles.radarFlex,
            { paddingBottom: collapsedSheetClearance },
          ]}
        >
          <RadarCanvas
            localAvatar={profile?.avatarValue ?? "🦊"}
            isDiscovering={isDiscovering}
            isFocused={isFocused}
            strangers={strangers}
            outgoingRequestEndpointId={outgoingRequestEndpointId}
            sheetProgress={sheetProgress}
            sheetExpandedHeight={sheetExpandedHeight}
            onSelectStranger={handleSelectStranger}
          />
          <Animated.View
            pointerEvents="none"
            style={[styles.pullIndicator, pullIndicatorStyle]}
          >
            {isPullRefreshing ? (
              <ActivityIndicator size="small" color={colors.accent} />
            ) : (
              <Animated.View style={pullIconStyle}>
                <Ionicons
                  name="refresh-outline"
                  size={18}
                  color={colors.accent}
                />
              </Animated.View>
            )}
          </Animated.View>
        </View>
      </GestureDetector>

      <ConnectedDevicesSheet
        sheetProgress={sheetProgress}
        sheetExpandedHeight={sheetExpandedHeight}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 6,
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  statusText: {
    fontSize: 13,
    fontWeight: "500",
    letterSpacing: 0.1,
  },
  banner: {
    marginHorizontal: 18,
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  bannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
  },
  bannerAction: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  bannerActionText: {
    color: "#111613",
    fontSize: 12,
    fontWeight: "700",
  },
  errorBanner: {
    marginHorizontal: 18,
    marginTop: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
  },
  radarFlex: {
    flex: 1,
    overflow: "hidden",
  },
  pullIndicator: {
    position: "absolute",
    top: 0,
    alignSelf: "center",
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#1E222C",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  pressed: {
    opacity: 0.78,
  },
});
