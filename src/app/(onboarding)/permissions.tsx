import { useEffect, useState } from "react";
import {
  Alert,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { PermissionManager } from "@/core/permissions/PermissionManager";
import { useAppStore } from "@/core/state/appStore";
import { Colors } from "@/theme/colors";

const theme = Colors.light;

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
  return (
    <View style={styles.checkRow}>
      <View
        style={[
          styles.iconBadge,
          ready ? styles.iconBadgeReady : styles.iconBadgePending,
        ]}
      >
        <Ionicons
          name={ready ? "checkmark" : icon}
          size={18}
          color={ready ? theme.success : theme.accent}
        />
      </View>

      <View style={styles.checkContent}>
        <Text style={styles.checkTitle}>{title}</Text>
        <Text style={styles.checkDescription}>{description}</Text>
      </View>

      {ready ? (
        <View style={styles.readyPill}>
          <Text style={styles.readyPillText}>Ready</Text>
        </View>
      ) : actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          style={({ pressed }) => [
            styles.actionChip,
            pressed ? styles.pressed : null,
          ]}
        >
          <Text style={styles.actionChipText}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export default function OnboardingPermissionsScreen() {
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
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.header}>
          <View style={styles.eyebrowPill}>
            <Text style={styles.eyebrowText}>STEP 2 OF 2 · NEARBY ACCESS</Text>
          </View>
          <Text style={styles.title}>Enable local{"\n"}discovery.</Text>
          <Text style={styles.subtitle}>
            Pulse connects directly using Bluetooth and Wi-Fi. Android also
            requires Location permission for nearby scanning — we never read or
            store your location.
          </Text>
        </View>

        <View style={styles.card}>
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

          <View style={styles.divider} />

          <ChecklistRow
            icon="bluetooth-outline"
            title="Bluetooth Radio"
            description="Used to discover and advertise to nearby phones"
            ready={radioStatus.bluetoothEnabled}
            actionLabel="Enable"
            onAction={() => void PermissionManager.requestEnableBluetooth()}
          />

          <View style={styles.divider} />

          <ChecklistRow
            icon="wifi-outline"
            title="Wi-Fi Radio"
            description="Used for fast direct peer transfers (no internet required)"
            ready={radioStatus.wifiEnabled}
            actionLabel="Turn On"
            onAction={() => void PermissionManager.openWifiSettings()}
          />

          <View style={styles.divider} />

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

      <View style={styles.footer}>
        {!permissionsGranted ? (
          <Pressable
            onPress={() =>
              permanentlyDenied
                ? void PermissionManager.openAppSettings()
                : void handleRequestPermissions()
            }
            style={({ pressed }) => [
              styles.primaryButton,
              pressed ? styles.pressed : null,
            ]}
          >
            <Text style={styles.primaryButtonText}>
              {permanentlyDenied ? "Open App Settings" : "Grant All Permissions"}
            </Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={completeOnboarding}
            style={({ pressed }) => [
              styles.primaryButton,
              pressed ? styles.pressed : null,
            ]}
          >
            <Text style={styles.primaryButtonText}>
              {allReady ? "Enter Pulse" : "Continue Anyway"}
            </Text>
          </Pressable>
        )}

        <Text style={styles.footerNote}>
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
    backgroundColor: theme.background,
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
  eyebrowPill: {
    alignSelf: "flex-start",
    backgroundColor: theme.accentSoft,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  eyebrowText: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.9,
    color: theme.accent,
  },
  title: {
    fontSize: 34,
    lineHeight: 40,
    fontWeight: "800",
    letterSpacing: -0.8,
    color: theme.textPrimary,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    color: theme.textSecondary,
  },
  card: {
    backgroundColor: theme.surface,
    borderRadius: 24,
    padding: 18,
    borderWidth: 1,
    borderColor: theme.border,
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
  iconBadgeReady: {
    backgroundColor: theme.successSoft,
  },
  iconBadgePending: {
    backgroundColor: theme.accentSoft,
  },
  checkContent: {
    flex: 1,
    gap: 2,
  },
  checkTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: theme.textPrimary,
  },
  checkDescription: {
    fontSize: 13,
    lineHeight: 18,
    color: theme.textSecondary,
  },
  readyPill: {
    backgroundColor: theme.successSoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  readyPillText: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.success,
  },
  actionChip: {
    backgroundColor: theme.accent,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  actionChipText: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.accentText,
  },
  divider: {
    height: 1,
    backgroundColor: theme.border,
    marginVertical: 10,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 16,
    gap: 10,
    backgroundColor: theme.background,
  },
  primaryButton: {
    backgroundColor: theme.accent,
    paddingVertical: 16,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonText: {
    color: theme.accentText,
    fontSize: 16,
    fontWeight: "700",
  },
  footerNote: {
    textAlign: "center",
    fontSize: 12,
    color: theme.textMuted,
  },
  pressed: {
    opacity: 0.78,
  },
});
