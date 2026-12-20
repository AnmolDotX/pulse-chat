import { useCallback, useEffect, useMemo, useRef } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useSharedValue } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { ConnectedDevicesSheet } from "@/components/ConnectedDevicesSheet";
import { RadarCanvas } from "@/components/RadarCanvas";
import { NetworkingCoordinator } from "@/core/networking/NetworkingCoordinator";
import { PermissionManager } from "@/core/permissions/PermissionManager";
import { useAppStore } from "@/core/state/appStore";
import { useConnectionStore } from "@/core/state/connectionStore";
import {
  useDiscoveryStore,
  type NearbyStranger,
} from "@/core/state/discoveryStore";
import { useTheme } from "@/theme/useTheme";

export default function RadarScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const userPausedRef = useRef(false);
  const sheetProgress = useSharedValue(0);

  const profile = useAppStore((s) => s.profile);
  const permissionsGranted = useAppStore((s) => s.permissionsGranted);
  const radioStatus = useAppStore((s) => s.radioStatus);
  const refreshReadiness = useAppStore((s) => s.refreshReadiness);

  const isDiscovering = useDiscoveryStore((s) => s.isDiscovering);
  const isAdvertising = useDiscoveryStore((s) => s.isAdvertising);
  const isTransitioning = useDiscoveryStore((s) => s.isTransitioning);
  const lastError = useDiscoveryStore((s) => s.lastError);
  const nearbyStrangersMap = useDiscoveryStore((s) => s.nearbyStrangers);

  const pendingIncomingMap = useConnectionStore((s) => s.pendingIncoming);
  const outgoingRequestEndpointId = useConnectionStore(
    (s) => s.outgoingRequestEndpointId
  );

  const strangers = useMemo(
    () => Object.values(nearbyStrangersMap),
    [nearbyStrangersMap]
  );
  const pendingCount = useMemo(
    () => Object.keys(pendingIncomingMap).length,
    [pendingIncomingMap]
  );

  const canRunNearby =
    Boolean(profile) &&
    permissionsGranted &&
    radioStatus.bluetoothEnabled &&
    radioStatus.wifiEnabled;

  useEffect(() => {
    if (!profile || !canRunNearby || userPausedRef.current) return;
    void NetworkingCoordinator.start(profile);
  }, [canRunNearby, profile]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        void (async () => {
          const readiness = await refreshReadiness();
          const currentProfile = useAppStore.getState().profile;
          if (
            currentProfile &&
            readiness.permissionsGranted &&
            readiness.radioStatus.bluetoothEnabled &&
            readiness.radioStatus.wifiEnabled &&
            !userPausedRef.current
          ) {
            void NetworkingCoordinator.start(currentProfile);
          }
        })();
      }
    });
    return () => sub.remove();
  }, [refreshReadiness]);

  useFocusEffect(
    useCallback(() => {
      void NetworkingCoordinator.refreshTrustedPeers();
    }, [])
  );

  const handleToggleDiscovery = () => {
    if (!profile || isTransitioning) return;
    if (isDiscovering || isAdvertising) {
      userPausedRef.current = true;
      void NetworkingCoordinator.stop();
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

    userPausedRef.current = false;
    void NetworkingCoordinator.start(profile);
  };

  const handleSelectStranger = (stranger: NearbyStranger) => {
    if (outgoingRequestEndpointId === stranger.endpointId) return;
    void NetworkingCoordinator.requestConnection(stranger.endpointId).catch(
      () => {
        Alert.alert(
          "Connection Failed",
          "Could not send the connection request. Make sure the device is still nearby."
        );
      }
    );
  };

  const handleReconnect = (endpointId: string) => {
    void NetworkingCoordinator.requestConnection(endpointId).catch(
      (error: unknown) => {
        Alert.alert(
          "Reconnect Failed",
          error instanceof Error
            ? error.message
            : "Could not reconnect. Make sure the device is still in range."
        );
      }
    );
  };

  const subtleBorderColor = isDark
    ? "rgba(255, 255, 255, 0.09)"
    : "rgba(17, 22, 19, 0.08)";
  const accentSubtleBorderColor = isDark
    ? "rgba(34, 197, 94, 0.28)"
    : "rgba(14, 90, 58, 0.20)";

  const showRadioBanner =
    !radioStatus.bluetoothEnabled || !radioStatus.wifiEnabled;

  return (
    <SafeAreaView
      edges={["top"]}
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      <StatusBar style={isDark ? "light" : "dark"} />

      {/* Top Bar: Discovery status toggle + Alerts bell */}
      <View style={styles.topBar}>
        <Pressable
          onPress={handleToggleDiscovery}
          disabled={isTransitioning}
          style={({ pressed }) => [
            styles.statusPill,
            {
              backgroundColor: colors.surface,
              borderColor: subtleBorderColor,
            },
            pressed && !isTransitioning ? styles.pressed : null,
          ]}
        >
          {isTransitioning ? (
            <ActivityIndicator size="small" color={colors.accent} />
          ) : (
            <View
              style={[
                styles.statusDot,
                {
                  backgroundColor: isDiscovering
                    ? colors.success
                    : colors.textMuted,
                },
              ]}
            />
          )}
          <Text style={[styles.statusText, { color: colors.textPrimary }]}>
            {isTransitioning
              ? isDiscovering
                ? "Stopping…"
                : "Starting…"
              : isDiscovering
                ? "Discovering…"
                : "Discovery paused"}
          </Text>
          {!isTransitioning ? (
            <Ionicons
              name={isDiscovering ? "pause" : "play"}
              size={13}
              color={colors.textSecondary}
            />
          ) : null}
        </Pressable>

        <Pressable
          onPress={() => router.push("/alerts")}
          style={({ pressed }) => [
            styles.bellButton,
            {
              backgroundColor:
                pendingCount > 0 ? colors.accentSoft : colors.surface,
              borderColor:
                pendingCount > 0
                  ? accentSubtleBorderColor
                  : subtleBorderColor,
            },
            pressed ? styles.pressed : null,
          ]}
        >
          <Ionicons
            name={pendingCount > 0 ? "notifications" : "notifications-outline"}
            size={21}
            color={pendingCount > 0 ? colors.accent : colors.textPrimary}
          />
          {pendingCount > 0 ? (
            <View style={[styles.bellBadge, { backgroundColor: colors.accent }]}>
              <Text
                style={[styles.bellBadgeText, { color: colors.accentText }]}
              >
                {pendingCount > 9 ? "9+" : pendingCount}
              </Text>
            </View>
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

      <RadarCanvas
        localAvatar={profile?.avatarValue ?? "🦊"}
        isDiscovering={isDiscovering}
        strangers={strangers}
        outgoingRequestEndpointId={outgoingRequestEndpointId}
        sheetProgress={sheetProgress}
        onSelectStranger={handleSelectStranger}
      />

      <ConnectedDevicesSheet
        sheetProgress={sheetProgress}
        onReconnect={handleReconnect}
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
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 8,
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    ...Platform.select({
      android: { elevation: 2 },
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 6,
      },
    }),
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 13,
    fontWeight: "700",
  },
  bellButton: {
    position: "relative",
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    ...Platform.select({
      android: { elevation: 2 },
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 6,
      },
    }),
  },
  bellBadge: {
    position: "absolute",
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  bellBadgeText: {
    fontSize: 10,
    fontWeight: "800",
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
  pressed: {
    opacity: 0.78,
  },
});
