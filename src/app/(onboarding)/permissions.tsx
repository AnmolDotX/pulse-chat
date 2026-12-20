import { useEffect, useState } from "react";
import {
  Alert,
  AppState,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView } from "react-native-safe-area-context";
import { PermissionManager } from "@/core/permissions/PermissionManager";
import { useAppStore } from "@/core/state/appStore";
import { useTheme } from "@/theme/useTheme";

const PULSE_LOGO = require("../../../assets/logo/pulse-logo-clean.png");

interface ChecklistRowProps {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
  ready: boolean;
  actionLabel?: string;
  onAction?: () => void;
}

function ChecklistRow({
  icon,
  title,
  description,
  ready,
  actionLabel,
  onAction,
}: ChecklistRowProps) {
  const { colors } = useTheme();

  return (
    <View style={styles.checkRow}>
      <View
        style={[
          styles.iconBadge,
          {
            backgroundColor: ready ? colors.successSoft : colors.accentSoft,
          },
        ]}
      >
        <Ionicons
          name={ready ? "checkmark" : icon}
          size={18}
          color={ready ? colors.success : colors.accent}
        />
      </View>

      <View style={styles.checkContent}>
        <Text style={[styles.checkTitle, { color: colors.textPrimary }]}>
          {title}
        </Text>
        <Text
          style={[styles.checkDescription, { color: colors.textSecondary }]}
        >
          {description}
        </Text>
      </View>

      {ready ? (
        <View
          style={[styles.readyPill, { backgroundColor: colors.successSoft }]}
        >
          <Text style={[styles.readyPillText, { color: colors.success }]}>
            Ready
          </Text>
        </View>
      ) : actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          style={({ pressed }) => [
            styles.actionChip,
            { backgroundColor: colors.accent },
            pressed ? styles.pressed : null,
          ]}
        >
          <Text style={[styles.actionChipText, { color: colors.accentText }]}>
            {actionLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export default function OnboardingPermissionsScreen() {
  const { colors, isDark } = useTheme();
  const permissionsGranted = useAppStore((s) => s.permissionsGranted);
  const radioStatus = useAppStore((s) => s.radioStatus);
  const radiosReady = useAppStore((s) => s.radiosReady);
  const refreshReadiness = useAppStore((s) => s.refreshReadiness);
  const completeOnboarding = useAppStore((s) => s.completeOnboarding);

  const [permanentlyDenied, setPermanentlyDenied] = useState(false);
  const [deniedList, setDeniedList] = useState<string[]>([]);

  useEffect(() => {
    void refreshReadiness();
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        void refreshReadiness();
      }
    });
    return () => subscription.remove();
  }, [refreshReadiness]);

  const handleRequestPermissions = async () => {
    const result = await PermissionManager.requestAllPermissions();
    setPermanentlyDenied(result.permanentlyDenied);
    setDeniedList(result.denied);

    const updated = await refreshReadiness();

    if (!result.granted && result.permanentlyDenied) {
      Alert.alert(
        "Permissions Blocked",
        "Android will not ask again until you enable Nearby Devices and Location in App Settings.",
        [
          { text: "Later", style: "cancel" },
          {
            text: "Open Settings",
            onPress: () => void PermissionManager.openAppSettings(),
          },
        ]
      );
      return;
    }

    if (result.granted && !updated.radioStatus.bluetoothEnabled) {
      void PermissionManager.requestEnableBluetooth();
    }
  };

  const allReady = permissionsGranted && radiosReady;

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      <StatusBar style={isDark ? "light" : "dark"} />
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <Image source={PULSE_LOGO} style={styles.brandLogo} />
            <View
              style={[
                styles.eyebrowPill,
                { backgroundColor: colors.accentSoft },
              ]}
            >
              <Text style={[styles.eyebrowText, { color: colors.accent }]}>
                STEP 2 OF 2 · NEARBY ACCESS
              </Text>
            </View>
          </View>
          <Text style={[styles.title, { color: colors.textPrimary }]}>
            Enable local{"\n"}discovery.
          </Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            Pulse connects directly using Bluetooth and Wi-Fi. Android also
            requires Location permission for nearby scanning — we never read or
            store your location.
          </Text>
        </View>

        <View style={[styles.card, { backgroundColor: colors.surface }]}>
          <ChecklistRow
            icon="shield-checkmark-outline"
            title="Android Permissions"
            description={
              deniedList.length > 0 && !permissionsGranted
                ? `Missing: ${deniedList.join(", ")}`
                : "Bluetooth, Nearby Wi-Fi, and Location access"
            }
            ready={permissionsGranted}
            actionLabel={permanentlyDenied ? "Settings" : "Grant"}
            onAction={() => {
              if (permanentlyDenied) {
                void PermissionManager.openAppSettings();
              } else {
                void handleRequestPermissions();
              }
            }}
          />

          <View
            style={[styles.divider, { backgroundColor: colors.surfaceMuted }]}
          />

          <ChecklistRow
            icon="bluetooth-outline"
            title="Bluetooth Radio"
            description="Used to discover and advertise to nearby phones"
            ready={radioStatus.bluetoothEnabled}
            actionLabel="Enable"
            onAction={() => void PermissionManager.requestEnableBluetooth()}
          />

          <View
            style={[styles.divider, { backgroundColor: colors.surfaceMuted }]}
          />

          <ChecklistRow
            icon="wifi-outline"
            title="Wi-Fi Radio"
            description="Used for fast direct peer transfers (no internet required)"
            ready={radioStatus.wifiEnabled}
            actionLabel="Turn On"
            onAction={() => void PermissionManager.openWifiSettings()}
          />

          <View
            style={[styles.divider, { backgroundColor: colors.surfaceMuted }]}
          />

          <ChecklistRow
            icon="location-outline"
            title="Location Service"
            description="Required by Google Nearby Connections across Android devices"
            ready={radioStatus.locationEnabled}
            actionLabel="Turn On"
            onAction={() => void PermissionManager.openLocationSettings()}
          />
        </View>
      </ScrollView>

      <View style={[styles.footer, { backgroundColor: colors.background }]}>
        {!permissionsGranted ? (
          <Pressable
            onPress={() =>
              permanentlyDenied
                ? void PermissionManager.openAppSettings()
                : void handleRequestPermissions()
            }
            style={({ pressed }) => [
              styles.primaryButton,
              { backgroundColor: colors.accent },
              pressed ? styles.pressed : null,
            ]}
          >
            <Text
              style={[styles.primaryButtonText, { color: colors.accentText }]}
            >
              {permanentlyDenied ? "Open App Settings" : "Grant All Permissions"}
            </Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={completeOnboarding}
            style={({ pressed }) => [
              styles.primaryButton,
              { backgroundColor: colors.accent },
              pressed ? styles.pressed : null,
            ]}
          >
            <Text
              style={[styles.primaryButtonText, { color: colors.accentText }]}
            >
              {allReady ? "Enter Pulse" : "Continue Anyway"}
            </Text>
          </Pressable>
        )}

        <Text style={[styles.footerNote, { color: colors.textMuted }]}>
          {allReady
            ? "All permissions and radios are active."
            : "Returning from Android Settings updates this checklist automatically."}
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 24,
    gap: 24,
  },
  header: {
    gap: 12,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  brandLogo: {
    width: 52,
    height: 52,
    borderRadius: 14,
  },
  eyebrowPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  eyebrowText: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.9,
  },
  title: {
    fontSize: 34,
    lineHeight: 40,
    fontWeight: "800",
    letterSpacing: -0.8,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
  },
  card: {
    borderRadius: 24,
    padding: 18,
  },
  checkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 6,
  },
  iconBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  checkContent: {
    flex: 1,
    gap: 2,
  },
  checkTitle: {
    fontSize: 15,
    fontWeight: "700",
  },
  checkDescription: {
    fontSize: 13,
    lineHeight: 18,
  },
  readyPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  readyPillText: {
    fontSize: 12,
    fontWeight: "700",
  },
  actionChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  actionChipText: {
    fontSize: 12,
    fontWeight: "700",
  },
  divider: {
    height: 1,
    marginVertical: 10,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 16,
    gap: 10,
  },
  primaryButton: {
    paddingVertical: 16,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonText: {
    fontSize: 16,
    fontWeight: "700",
  },
  footerNote: {
    textAlign: "center",
    fontSize: 12,
  },
  pressed: {
    opacity: 0.78,
  },
});
