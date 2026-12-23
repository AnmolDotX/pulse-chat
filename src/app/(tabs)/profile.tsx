import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  AppState,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import NativePulseApisModule from "../../../modules/native-pulse-apis/src/NativePulseApisModule";
import type { PulseStorageUsage } from "../../../modules/native-pulse-apis/src/NativePulseApis.types";
import { GroupFileRepository } from "@/core/database/repositories/GroupFileRepository";
import { PermissionManager } from "@/core/permissions/PermissionManager";
import {
  CURATED_AVATARS,
  DISPLAY_NAME_MAX_LENGTH,
  IdentityService,
} from "@/core/security/IdentityService";
import { useAppStore, type ThemeMode } from "@/core/state/appStore";
import { useTransferStore } from "@/core/state/transferStore";
import { useTheme } from "@/theme/useTheme";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

const THEME_OPTIONS: { mode: ThemeMode; label: string }[] = [
  { mode: "system", label: "System" },
  { mode: "light", label: "Light" },
  { mode: "dark", label: "Dark" },
];

export default function ProfileScreen() {
  const { colors, mode, setThemeMode } = useTheme();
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
  const [storageUsage, setStorageUsage] = useState<PulseStorageUsage | null>(
    null
  );
  const [availableBytes, setAvailableBytes] = useState<number | null>(null);
  const [isClearingCache, setIsClearingCache] = useState(false);

  const refreshStorage = useCallback(async () => {
    try {
      const [usage, available] = await Promise.all([
        NativePulseApisModule.getPulseStorageUsageBytes(),
        NativePulseApisModule.getAvailableStorageBytes(),
      ]);
      setStorageUsage(usage);
      setAvailableBytes(available);
    } catch {
      // Ignore if native storage helper is unavailable on this platform.
    }
  }, []);

  useEffect(() => {
    void refreshReadiness();
    void refreshStorage();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void refreshReadiness();
        void refreshStorage();
      }
    });
    return () => sub.remove();
  }, [refreshReadiness, refreshStorage]);

  const handleClearTempCache = async () => {
    if (isClearingCache) return;
    setIsClearingCache(true);
    try {
      const activeIds = useTransferStore
        .getState()
        .files.filter(
          (f) =>
            f.transferStatus === "QUEUED" ||
            f.transferStatus === "PAUSED" ||
            f.transferStatus === "TRANSFERRING"
        )
        .map((f) => f.id);
      const activeGroupIds =
        await GroupFileRepository.getActiveAssetFileIds().catch(() => []);
      const combinedIds = Array.from(new Set([...activeIds, ...activeGroupIds]));
      const freed =
        await NativePulseApisModule.cleanupOrphanedTempFiles(combinedIds);
      await refreshStorage();
      Alert.alert(
        "Cache Cleaned",
        freed > 0
          ? `Freed ${formatBytes(freed)} of orphaned temporary files.`
          : "No orphaned temporary files found."
      );
    } catch (e) {
      Alert.alert(
        "Cleanup Failed",
        e instanceof Error ? e.message : "Could not clear temporary cache."
      );
    } finally {
      setIsClearingCache(false);
    }
  };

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
  const bottomPadding = Math.max(insets.bottom + 8, 16) + 78;

  return (
    <SafeAreaView
      edges={["top"]}
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: bottomPadding },
        ]}
      >
        <Text style={[styles.title, { color: colors.textPrimary }]}>Profile</Text>

        <View
          style={[styles.heroCard, { backgroundColor: colors.surface }]}
        >
          <View style={styles.heroTop}>
            <View
              style={[
                styles.avatarCircle,
                { backgroundColor: colors.accentSoft },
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
                    backgroundColor: colors.surfaceMuted,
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
                            : colors.surfaceMuted,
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
          style={[styles.card, { backgroundColor: colors.surface }]}
        >
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
            Appearance
          </Text>
          <View
            style={[
              styles.segmentedTrack,
              { backgroundColor: colors.surfaceMuted },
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
          style={[styles.card, { backgroundColor: colors.surface }]}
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
          <View
            style={[styles.divider, { backgroundColor: colors.surfaceMuted }]}
          />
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

        <View style={styles.bentoRow}>
          <View
            style={[styles.bentoTile, { backgroundColor: colors.surface }]}
          >
            <View style={styles.sectionHeader}>
              <Text style={[styles.bentoTitle, { color: colors.textPrimary }]}>
                Readiness
              </Text>
              <Pressable onPress={() => void refreshReadiness()} hitSlop={8}>
                <Text style={[styles.refreshLink, { color: colors.textMuted }]}>
                  Sync
                </Text>
              </Pressable>
            </View>
            <Text style={[styles.bentoMetric, { color: colors.textPrimary }]}>
              {permissionsGranted ? "Ready" : "Action"}
            </Text>
            <Text style={[styles.statusLine, { color: colors.textSecondary }]}>
              BT {radioStatus.bluetoothEnabled ? "On" : "Off"} · Wi-Fi{" "}
              {radioStatus.wifiEnabled ? "On" : "Off"}
            </Text>
            <Text style={[styles.statusLine, { color: colors.textMuted }]}>
              Loc {radioStatus.locationEnabled ? "On" : "Off"}
            </Text>

            {!radioStatus.bluetoothEnabled ? (
              <Pressable
                onPress={() => void PermissionManager.requestEnableBluetooth()}
                style={[styles.tileButton, { backgroundColor: colors.accent }]}
              >
                <Text
                  style={[
                    styles.inlineButtonText,
                    { color: colors.accentText },
                  ]}
                >
                  Enable BT
                </Text>
              </Pressable>
            ) : null}
          </View>

          <View
            style={[styles.bentoTile, { backgroundColor: colors.surface }]}
          >
            <View style={styles.sectionHeader}>
              <Text style={[styles.bentoTitle, { color: colors.textPrimary }]}>
                Storage
              </Text>
              <Pressable onPress={() => void refreshStorage()} hitSlop={8}>
                <Text style={[styles.refreshLink, { color: colors.textMuted }]}>
                  Sync
                </Text>
              </Pressable>
            </View>
            <Text style={[styles.bentoMetric, { color: colors.textPrimary }]}>
              {storageUsage ? formatBytes(storageUsage.total) : "—"}
            </Text>
            <Text style={[styles.statusLine, { color: colors.textSecondary }]}>
              {availableBytes !== null
                ? `${formatBytes(availableBytes)} free`
                : "Checking space…"}
            </Text>
            <Pressable
              onPress={() => void handleClearTempCache()}
              disabled={isClearingCache}
              style={({ pressed }) => [
                styles.tileButton,
                { backgroundColor: colors.accentSoft },
                pressed || isClearingCache ? styles.pressed : null,
              ]}
            >
              <Text
                style={[styles.inlineButtonText, { color: colors.accent }]}
              >
                {isClearingCache ? "Clearing…" : "Clear cache"}
              </Text>
            </Pressable>
          </View>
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
    gap: 16,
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
  heroTop: { flexDirection: "row", alignItems: "center", gap: 14 },
  avatarCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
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
    gap: 10,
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
  bentoRow: {
    flexDirection: "row",
    gap: 12,
  },
  bentoTile: {
    flex: 1,
    borderRadius: 22,
    padding: 16,
    gap: 6,
    ...Platform.select({
      android: { elevation: 2 },
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
      },
    }),
  },
  bentoTitle: {
    fontSize: 13.5,
    fontWeight: "600",
  },
  bentoMetric: {
    fontSize: 22,
    fontWeight: "700",
    letterSpacing: -0.5,
    marginTop: 2,
    fontVariant: ["tabular-nums"],
  },
  tileButton: {
    marginTop: "auto",
    alignSelf: "flex-start",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  inlineButtonText: {
    fontWeight: "700",
    fontSize: 13,
  },
  pressed: { opacity: 0.78 },
});
