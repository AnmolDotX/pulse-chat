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
import { StatusBar } from "expo-status-bar";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { PermissionManager } from "@/core/permissions/PermissionManager";
import {
  CURATED_AVATARS,
  DISPLAY_NAME_MAX_LENGTH,
  IdentityService,
} from "@/core/security/IdentityService";
import { useAppStore, type ThemeMode } from "@/core/state/appStore";
import { useTheme } from "@/theme/useTheme";

const THEME_OPTIONS: { mode: ThemeMode; label: string }[] = [
  { mode: "system", label: "System" },
  { mode: "light", label: "Light" },
  { mode: "dark", label: "Dark" },
];

export default function ProfileScreen() {
  const { colors, isDark, mode, setThemeMode } = useTheme();
  const insets = useSafeAreaInsets();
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
  const bottomPadding = Math.max(insets.bottom, 12) + 84;

  return (
    <SafeAreaView
      edges={["top"]}
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      <StatusBar style={isDark ? "light" : "dark"} />
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: bottomPadding },
        ]}
      >
        <Text style={[styles.title, { color: colors.textPrimary }]}>Profile</Text>

        <View
          style={[
            styles.heroCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.heroTop}>
            <View
              style={[
                styles.avatarCircle,
                {
                  backgroundColor: colors.accentSoft,
                  borderColor: colors.accent,
                },
              ]}
            >
              <Text style={styles.avatarEmoji}>
                {isEditing ? draftAvatar : (profile?.avatarValue ?? "🦊")}
              </Text>
            </View>
            <View style={styles.heroMeta}>
              <Text style={[styles.displayName, { color: colors.textPrimary }]}>
                {profile?.displayName ?? "Unnamed"}
              </Text>
              <Text
                style={[styles.metaSubtitle, { color: colors.textSecondary }]}
              >
                Local offline identity
              </Text>
            </View>
            {!isEditing ? (
              <Pressable
                onPress={startEditing}
                style={({ pressed }) => [
                  styles.editChip,
                  { backgroundColor: colors.accentSoft },
                  pressed ? styles.pressed : null,
                ]}
              >
                <Text style={[styles.editChipText, { color: colors.accent }]}>
                  Edit
                </Text>
              </Pressable>
            ) : null}
          </View>

          {isEditing ? (
            <View style={styles.editSection}>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.background,
                    borderColor: colors.border,
                    color: colors.textPrimary,
                  },
                ]}
                value={draftName}
                onChangeText={(text) => {
                  setDraftName(text);
                  if (error) setError(null);
                }}
                maxLength={DISPLAY_NAME_MAX_LENGTH}
                placeholder="Display name"
                placeholderTextColor={colors.textMuted}
              />
              {error ? (
                <Text style={[styles.errorText, { color: colors.danger }]}>
                  {error}
                </Text>
              ) : null}

              <View style={styles.avatarGrid}>
                {CURATED_AVATARS.map((emoji) => {
                  const selected = draftAvatar === emoji;
                  return (
                    <Pressable
                      key={emoji}
                      onPress={() => setDraftAvatar(emoji)}
                      style={[
                        styles.avatarOption,
                        {
                          backgroundColor: selected
                            ? colors.accentSoft
                            : colors.background,
                          borderColor: selected ? colors.accent : "transparent",
                        },
                      ]}
                    >
                      <Text style={styles.avatarOptionEmoji}>{emoji}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.editActions}>
                <Pressable
                  onPress={() => setIsEditing(false)}
                  style={[
                    styles.secondaryButton,
                    { backgroundColor: colors.surfaceMuted },
                  ]}
                >
                  <Text
                    style={[
                      styles.secondaryButtonText,
                      { color: colors.textPrimary },
                    ]}
                  >
                    Cancel
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => void handleSave()}
                  style={[
                    styles.primaryButton,
                    { backgroundColor: colors.accent },
                  ]}
                >
                  <Text
                    style={[
                      styles.primaryButtonText,
                      { color: colors.accentText },
                    ]}
                  >
                    Save Changes
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>

        {/* Appearance / Theme Switcher */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
            Appearance
          </Text>
          <View
            style={[
              styles.segmentedTrack,
              {
                backgroundColor: colors.surfaceMuted,
                borderColor: colors.border,
              },
            ]}
          >
            {THEME_OPTIONS.map((option) => {
              const active = mode === option.mode;
              return (
                <Pressable
                  key={option.mode}
                  onPress={() => setThemeMode(option.mode)}
                  style={({ pressed }) => [
                    styles.segmentedOption,
                    active ? { backgroundColor: colors.surface } : null,
                    pressed ? styles.pressed : null,
                  ]}
                >
                  <Text
                    style={[
                      styles.segmentedLabel,
                      {
                        color: active ? colors.accent : colors.textSecondary,
                        fontWeight: active ? "700" : "600",
                      },
                    ]}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
            Cryptographic Identity
          </Text>
          <View style={styles.kvRow}>
            <Text style={[styles.kvLabel, { color: colors.textMuted }]}>
              Device UUID
            </Text>
            <Text
              style={[styles.kvValue, { color: colors.textPrimary }]}
              selectable
            >
              {profile?.id ?? "—"}
            </Text>
          </View>
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          <View style={styles.kvRow}>
            <Text style={[styles.kvLabel, { color: colors.textMuted }]}>
              Public Key Fingerprint (EC P-256)
            </Text>
            <Text
              style={[styles.kvValueMono, { color: colors.accent }]}
              selectable
            >
              {fingerprint}
            </Text>
          </View>
          <Text style={[styles.hint, { color: colors.textSecondary }]}>
            Private key is stored in hardware-backed Android Keystore and never
            leaves this device.
          </Text>
        </View>

        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
              Nearby Readiness
            </Text>
            <Pressable onPress={() => void refreshReadiness()}>
              <Text style={[styles.refreshLink, { color: colors.accent }]}>
                Refresh
              </Text>
            </Pressable>
          </View>
          <Text style={[styles.statusLine, { color: colors.textSecondary }]}>
            Permissions: {permissionsGranted ? "Granted" : "Missing"}
          </Text>
          <Text style={[styles.statusLine, { color: colors.textSecondary }]}>
            Bluetooth: {radioStatus.bluetoothEnabled ? "On" : "Off"} · Wi-Fi:{" "}
            {radioStatus.wifiEnabled ? "On" : "Off"} · Location:{" "}
            {radioStatus.locationEnabled ? "On" : "Off"}
          </Text>

          {!radioStatus.bluetoothEnabled ? (
            <Pressable
              onPress={() => void PermissionManager.requestEnableBluetooth()}
              style={[styles.inlineButton, { backgroundColor: colors.accent }]}
            >
              <Text
                style={[
                  styles.inlineButtonText,
                  { color: colors.accentText },
                ]}
              >
                Turn On Bluetooth
              </Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    gap: 16,
  },
  title: { fontSize: 30, fontWeight: "800" },
  heroCard: {
    borderRadius: 24,
    padding: 18,
    borderWidth: 1,
    gap: 16,
  },
  heroTop: { flexDirection: "row", alignItems: "center", gap: 14 },
  avatarCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
  },
  avatarEmoji: { fontSize: 28 },
  heroMeta: { flex: 1, gap: 2 },
  displayName: { fontSize: 20, fontWeight: "700" },
  metaSubtitle: { fontSize: 13 },
  editChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  editChipText: { fontWeight: "700", fontSize: 13 },
  editSection: { gap: 12 },
  input: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
  },
  errorText: { fontSize: 13 },
  avatarGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  avatarOption: {
    width: "14.5%",
    aspectRatio: 1,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
  },
  avatarOptionEmoji: { fontSize: 20 },
  editActions: { flexDirection: "row", gap: 10 },
  secondaryButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 999,
    alignItems: "center",
  },
  secondaryButtonText: {
    fontWeight: "600",
    fontSize: 14,
  },
  primaryButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 999,
    alignItems: "center",
  },
  primaryButtonText: {
    fontWeight: "700",
    fontSize: 14,
  },
  segmentedTrack: {
    flexDirection: "row",
    borderRadius: 999,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  segmentedOption: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentedLabel: {
    fontSize: 13,
  },
  card: {
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    gap: 10,
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  sectionTitle: { fontSize: 16, fontWeight: "700" },
  refreshLink: { fontSize: 13, fontWeight: "700" },
  kvRow: { gap: 4 },
  kvLabel: { fontSize: 12, fontWeight: "600" },
  kvValue: { fontSize: 13, fontFamily: "monospace" },
  kvValueMono: {
    fontSize: 14,
    fontWeight: "700",
    fontFamily: "monospace",
  },
  divider: { height: 1 },
  hint: { fontSize: 12, lineHeight: 18 },
  statusLine: { fontSize: 13 },
  inlineButton: {
    marginTop: 4,
    alignSelf: "flex-start",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  inlineButtonText: {
    fontWeight: "700",
    fontSize: 13,
  },
  pressed: { opacity: 0.78 },
});
