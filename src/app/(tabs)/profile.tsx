import { useEffect, useState } from "react";
import {
  Alert,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { PermissionManager } from "@/core/permissions/PermissionManager";
import {
  CURATED_AVATARS,
  DISPLAY_NAME_MAX_LENGTH,
  IdentityService,
} from "@/core/security/IdentityService";
import { useAppStore } from "@/core/state/appStore";
import { Colors } from "@/theme/colors";

const theme = Colors.light;

export default function ProfileScreen() {
  const profile = useAppStore((s) => s.profile);
  const setProfile = useAppStore((s) => s.setProfile);
  const permissionsGranted = useAppStore((s) => s.permissionsGranted);
  const radioStatus = useAppStore((s) => s.radioStatus);
  const refreshReadiness = useAppStore((s) => s.refreshReadiness);

  const [isEditing, setIsEditing] = useState(false);
  const [draftName, setDraftName] = useState(profile?.displayName ?? "");
  const [draftAvatar, setDraftAvatar] = useState(
    profile?.avatarValue ?? CURATED_AVATARS[0]
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void refreshReadiness();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void refreshReadiness();
      }
    });
    return () => sub.remove();
  }, [refreshReadiness]);

  const startEditing = () => {
    setDraftName(profile?.displayName ?? "");
    setDraftAvatar(profile?.avatarValue ?? CURATED_AVATARS[0]);
    setError(null);
    setIsEditing(true);
  };

  const handleSave = async () => {
    const validation = IdentityService.validateProfileInput({
      displayName: draftName,
      avatarType: "emoji",
      avatarValue: draftAvatar,
    });

    if (!validation.success) {
      setError(validation.error);
      return;
    }

    try {
      const updated = await IdentityService.updateLocalIdentity({
        displayName: validation.data.displayName,
        avatarType: "emoji",
        avatarValue: draftAvatar,
      });
      setProfile(updated);
      setIsEditing(false);
      setError(null);
    } catch (e) {
      Alert.alert(
        "Update Failed",
        e instanceof Error ? e.message : "Could not save profile."
      );
    }
  };

  const fingerprint = IdentityService.formatPublicKeyFingerprint(
    profile?.publicKey ?? ""
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text style={styles.title}>Profile</Text>

        <View style={styles.heroCard}>
          <View style={styles.heroTop}>
            <View style={styles.avatarCircle}>
              <Text style={styles.avatarEmoji}>
                {isEditing ? draftAvatar : (profile?.avatarValue ?? "🦊")}
              </Text>
            </View>
            <View style={styles.heroMeta}>
              <Text style={styles.displayName}>
                {profile?.displayName ?? "Unnamed"}
              </Text>
              <Text style={styles.metaSubtitle}>Local offline identity</Text>
            </View>
            {!isEditing ? (
              <Pressable
                onPress={startEditing}
                style={({ pressed }) => [
                  styles.editChip,
                  pressed ? styles.pressed : null,
                ]}
              >
                <Text style={styles.editChipText}>Edit</Text>
              </Pressable>
            ) : null}
          </View>

          {isEditing ? (
            <View style={styles.editSection}>
              <TextInput
                style={styles.input}
                value={draftName}
                onChangeText={(text) => {
                  setDraftName(text);
                  if (error) setError(null);
                }}
                maxLength={DISPLAY_NAME_MAX_LENGTH}
                placeholder="Display name"
                placeholderTextColor={theme.textMuted}
              />
              {error ? <Text style={styles.errorText}>{error}</Text> : null}

              <View style={styles.avatarGrid}>
                {CURATED_AVATARS.map((emoji) => (
                  <Pressable
                    key={emoji}
                    onPress={() => setDraftAvatar(emoji)}
                    style={[
                      styles.avatarOption,
                      draftAvatar === emoji ? styles.avatarOptionSelected : null,
                    ]}
                  >
                    <Text style={styles.avatarOptionEmoji}>{emoji}</Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.editActions}>
                <Pressable
                  onPress={() => setIsEditing(false)}
                  style={styles.secondaryButton}
                >
                  <Text style={styles.secondaryButtonText}>Cancel</Text>
                </Pressable>
                <Pressable
                  onPress={() => void handleSave()}
                  style={styles.primaryButton}
                >
                  <Text style={styles.primaryButtonText}>Save Changes</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Cryptographic Identity</Text>
          <View style={styles.kvRow}>
            <Text style={styles.kvLabel}>Device UUID</Text>
            <Text style={styles.kvValue} selectable>
              {profile?.id ?? "—"}
            </Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.kvRow}>
            <Text style={styles.kvLabel}>Public Key Fingerprint (EC P-256)</Text>
            <Text style={styles.kvValueMono} selectable>
              {fingerprint}
            </Text>
          </View>
          <Text style={styles.hint}>
            Private key is stored in hardware-backed Android Keystore and never
            leaves this device.
          </Text>
        </View>

        <View style={styles.card}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Nearby Readiness</Text>
            <Pressable onPress={() => void refreshReadiness()}>
              <Text style={styles.refreshLink}>Refresh</Text>
            </Pressable>
          </View>
          <Text style={styles.statusLine}>
            Permissions: {permissionsGranted ? "Granted" : "Missing"}
          </Text>
          <Text style={styles.statusLine}>
            Bluetooth: {radioStatus.bluetoothEnabled ? "On" : "Off"} · Wi-Fi:{" "}
            {radioStatus.wifiEnabled ? "On" : "Off"} · Location:{" "}
            {radioStatus.locationEnabled ? "On" : "Off"}
          </Text>

          {!radioStatus.bluetoothEnabled ? (
            <Pressable
              onPress={() => void PermissionManager.requestEnableBluetooth()}
              style={styles.inlineButton}
            >
              <Text style={styles.inlineButtonText}>Turn On Bluetooth</Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: theme.background },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 32,
    gap: 16,
  },
  title: { fontSize: 30, fontWeight: "800", color: theme.textPrimary },
  heroCard: {
    backgroundColor: theme.surface,
    borderRadius: 24,
    padding: 18,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 16,
  },
  heroTop: { flexDirection: "row", alignItems: "center", gap: 14 },
  avatarCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: theme.accentSoft,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: theme.accent,
  },
  avatarEmoji: { fontSize: 28 },
  heroMeta: { flex: 1, gap: 2 },
  displayName: { fontSize: 20, fontWeight: "700", color: theme.textPrimary },
  metaSubtitle: { fontSize: 13, color: theme.textSecondary },
  editChip: {
    backgroundColor: theme.accentSoft,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  editChipText: { color: theme.accent, fontWeight: "700", fontSize: 13 },
  editSection: { gap: 12 },
  input: {
    backgroundColor: theme.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.border,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    color: theme.textPrimary,
  },
  errorText: { fontSize: 13, color: theme.danger },
  avatarGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  avatarOption: {
    width: "14.5%",
    aspectRatio: 1,
    borderRadius: 12,
    backgroundColor: theme.background,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "transparent",
  },
  avatarOptionSelected: {
    backgroundColor: theme.accentSoft,
    borderColor: theme.accent,
  },
  avatarOptionEmoji: { fontSize: 20 },
  editActions: { flexDirection: "row", gap: 10 },
  secondaryButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 999,
    alignItems: "center",
    backgroundColor: theme.surfaceMuted,
  },
  secondaryButtonText: {
    color: theme.textPrimary,
    fontWeight: "600",
    fontSize: 14,
  },
  primaryButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 999,
    alignItems: "center",
    backgroundColor: theme.accent,
  },
  primaryButtonText: {
    color: theme.accentText,
    fontWeight: "700",
    fontSize: 14,
  },
  card: {
    backgroundColor: theme.surface,
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 10,
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  sectionTitle: { fontSize: 16, fontWeight: "700", color: theme.textPrimary },
  refreshLink: { fontSize: 13, fontWeight: "700", color: theme.accent },
  kvRow: { gap: 4 },
  kvLabel: { fontSize: 12, fontWeight: "600", color: theme.textMuted },
  kvValue: { fontSize: 13, color: theme.textPrimary, fontFamily: "monospace" },
  kvValueMono: {
    fontSize: 14,
    fontWeight: "700",
    color: theme.accent,
    fontFamily: "monospace",
  },
  divider: { height: 1, backgroundColor: theme.border },
  hint: { fontSize: 12, lineHeight: 18, color: theme.textSecondary },
  statusLine: { fontSize: 13, color: theme.textSecondary },
  inlineButton: {
    marginTop: 4,
    alignSelf: "flex-start",
    backgroundColor: theme.accent,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  inlineButtonText: {
    color: theme.accentText,
    fontWeight: "700",
    fontSize: 13,
  },
  pressed: { opacity: 0.78 },
});
