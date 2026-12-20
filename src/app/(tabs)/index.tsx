import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAppStore } from "@/core/state/appStore";
import { Colors } from "@/theme/colors";

const dark = Colors.dark;

export default function RadarPlaceholderScreen() {
  const router = useRouter();
  const profile = useAppStore((s) => s.profile);
  const radiosReady = useAppStore((s) => s.radiosReady);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <View style={styles.topRow}>
          <View style={styles.statusPill}>
            <View
              style={[
                styles.statusDot,
                radiosReady ? styles.dotReady : styles.dotWarn,
              ]}
            />
            <Text style={styles.statusText}>
              {radiosReady ? "Radios ready" : "Check Bluetooth / Wi-Fi"}
            </Text>
          </View>
        </View>

        <View style={styles.center}>
          <View style={styles.ringOuter}>
            <View style={styles.ringInner}>
              <Text style={styles.centerEmoji}>
                {profile?.avatarValue ?? "📡"}
              </Text>
            </View>
          </View>
          <Text style={styles.title}>
            Welcome, {profile?.displayName ?? "Pulse User"}
          </Text>
          <Text style={styles.subtitle}>
            Stage 1 identity & SQLite bootstrap complete. Animated Radar,
            floating bottom bar, and Alerts arrive in Stage 2.
          </Text>

          <Pressable
            onPress={() => router.push("/dev-nearby")}
            style={({ pressed }) => [
              styles.benchButton,
              pressed ? styles.pressed : null,
            ]}
          >
            <Text style={styles.benchButtonText}>
              Open Stage 0 Nearby Test Bench
            </Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: dark.background,
  },
  container: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: dark.surface,
    borderWidth: 1,
    borderColor: dark.border,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  dotReady: {
    backgroundColor: dark.success,
  },
  dotWarn: {
    backgroundColor: dark.warning,
  },
  statusText: {
    fontSize: 13,
    fontWeight: "600",
    color: dark.textPrimary,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
    paddingHorizontal: 12,
  },
  ringOuter: {
    width: 148,
    height: 148,
    borderRadius: 74,
    borderWidth: 1,
    borderColor: dark.border,
    backgroundColor: dark.accentSoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  ringInner: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: dark.surface,
    borderWidth: 1.5,
    borderColor: dark.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  centerEmoji: {
    fontSize: 34,
  },
  title: {
    fontSize: 24,
    fontWeight: "800",
    color: dark.textPrimary,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 21,
    color: dark.textSecondary,
    textAlign: "center",
  },
  benchButton: {
    marginTop: 8,
    backgroundColor: dark.accent,
    paddingHorizontal: 20,
    paddingVertical: 13,
    borderRadius: 999,
  },
  benchButtonText: {
    color: dark.accentText,
    fontWeight: "700",
    fontSize: 14,
  },
  pressed: {
    opacity: 0.78,
  },
});
