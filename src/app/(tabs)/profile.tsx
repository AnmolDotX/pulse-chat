import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { OrbShaderCanvas } from "@/components/OrbShaderCanvas";
import NativePulseApisModule from "../../../modules/native-pulse-apis/src/NativePulseApisModule";
import type { PulseStorageUsage } from "../../../modules/native-pulse-apis/src/NativePulseApis.types";
import { GroupFileRepository } from "@/core/database/repositories/GroupFileRepository";
import { HapticsManager } from "@/core/haptics/HapticsManager";
import { PermissionManager } from "@/core/permissions/PermissionManager";
import {
  CURATED_AVATARS,
  DISPLAY_NAME_MAX_LENGTH,
  IdentityService,
} from "@/core/security/IdentityService";
import { useAppStore } from "@/core/state/appStore";
import { useTransferStore } from "@/core/state/transferStore";
import { ORB_THEMES } from "@/theme/colors";
import { TYPOGRAPHY } from "@/theme/typography";
import { useTheme } from "@/theme/useTheme";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export default function ProfileScreen() {
  const { colors, orbTheme, setOrbTheme } = useTheme();
  const insets = useSafeAreaInsets();
  const profile = useAppStore((s) => s.profile);
  const setProfile = useAppStore((s) => s.setProfile);
  const permissionsGranted = useAppStore((s) => s.permissionsGranted);
  const radioStatus = useAppStore((s) => s.radioStatus);
  const refreshReadiness = useAppStore((s) => s.refreshReadiness);
  const hapticsEnabled = useAppStore((s) => s.hapticsEnabled);
  const setHapticsEnabled = useAppStore((s) => s.setHapticsEnabled);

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

        {/* Identity Section */}
        <View style={[styles.section, styles.sectionDivider]}>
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

        {/* Orb & Accent Theme Picker */}
        <View style={[styles.themeSection, styles.sectionDivider]}>
          <Text
            style={[
              styles.sectionTitle,
              styles.themeSectionTitle,
              { color: colors.textPrimary },
            ]}
          >
            Orb &amp; Accent Theme
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.orbRow}
          >
            {ORB_THEMES.map((theme) => {
              const active = orbTheme === theme.id;
              return (
                <Pressable
                  key={theme.id}
                  onPress={() => {
                    HapticsManager.selection();
                    setOrbTheme(theme.id);
                  }}
                  style={({ pressed }) => [
                    styles.orbTile,
                    {
                      backgroundColor: active
                        ? theme.accentSoft
                        : colors.surfaceMuted,
                      borderColor: active ? theme.accent : "transparent",
                    },
                    pressed ? styles.pressed : null,
                  ]}
                >
                  <View style={styles.orbThumb}>
                    <OrbShaderCanvas
                      themeId={theme.id}
                      size={56}
                      active={orbTheme === theme.id}
                    />
                  </View>
                  <Text
                    style={[
                      styles.orbTileName,
                      { color: active ? colors.textPrimary : colors.textSecondary },
                    ]}
                    numberOfLines={1}
                  >
                    {theme.name}
                  </Text>
                  <View
                    style={[
                      styles.orbAccentDot,
                      { backgroundColor: theme.accent },
                    ]}
                  />
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* Preferences */}
        <View style={[styles.section, styles.sectionDivider]}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
            Preferences
          </Text>
          <View style={styles.toggleRow}>
            <View style={styles.toggleMeta}>
              <Text style={[styles.toggleLabel, { color: colors.textPrimary }]}>
                Haptic feedback
              </Text>
              <Text
                style={[styles.toggleHint, { color: colors.textSecondary }]}
              >
                Tactile feedback on tabs, chats &amp; connections
              </Text>
            </View>
            <Switch
              value={hapticsEnabled}
              onValueChange={(next) => {
                setHapticsEnabled(next);
                if (next) {
                  HapticsManager.selection();
                }
              }}
              trackColor={{
                false: colors.surfaceMuted,
                true: colors.accentSoft,
              }}
              thumbColor={hapticsEnabled ? colors.accent : colors.textMuted}
            />
          </View>
        </View>

        {/* Readiness */}
        <View style={[styles.section, styles.sectionDivider]}>
          <View style={styles.sectionHeader}>
            <View style={styles.rowMeta}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                Readiness
              </Text>
              <Text style={[styles.statusLine, { color: colors.textSecondary }]}>
                {permissionsGranted ? "Ready" : "Action needed"} · BT{" "}
                {radioStatus.bluetoothEnabled ? "On" : "Off"} · Wi-Fi{" "}
                {radioStatus.wifiEnabled ? "On" : "Off"} · Loc{" "}
                {radioStatus.locationEnabled ? "On" : "Off"}
              </Text>
            </View>
            <View style={styles.rowActions}>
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
              <Pressable onPress={() => void refreshReadiness()} hitSlop={8}>
                <Text style={[styles.refreshLink, { color: colors.textMuted }]}>
                  Sync
                </Text>
              </Pressable>
            </View>
          </View>
        </View>

        {/* Storage */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.rowMeta}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                Storage
              </Text>
              <Text style={[styles.statusLine, { color: colors.textSecondary }]}>
                {storageUsage ? formatBytes(storageUsage.total) : "—"}
                {availableBytes !== null
                  ? ` · ${formatBytes(availableBytes)} free`
                  : " · Checking space…"}
              </Text>
            </View>
            <View style={styles.rowActions}>
              <Pressable onPress={() => void refreshStorage()} hitSlop={8}>
                <Text style={[styles.refreshLink, { color: colors.textMuted }]}>
                  Sync
                </Text>
              </Pressable>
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
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  scrollContent: {
    paddingTop: 16,
  },
  title: {
    ...TYPOGRAPHY.screenTitle,
    paddingHorizontal: 20,
    marginBottom: 8,
  },
  section: {
    paddingHorizontal: 20,
    paddingVertical: 18,
    gap: 12,
  },
  themeSection: {
    paddingVertical: 18,
    gap: 12,
  },
  themeSectionTitle: {
    paddingHorizontal: 20,
  },
  sectionDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(255, 255, 255, 0.08)",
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
  displayName: { fontSize: 18, fontWeight: "600" },
  metaSubtitle: { fontSize: 13 },
  editChip: {
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 999,
  },
  editChipText: { fontWeight: "600", fontSize: 12.5 },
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
    fontWeight: "600",
    fontSize: 14,
  },
  orbRow: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 2,
    paddingBottom: 2,
  },
  orbTile: {
    width: 96,
    borderRadius: 18,
    borderWidth: 1.5,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: "center",
    gap: 7,
  },
  orbThumb: {
    width: 56,
    height: 56,
    alignItems: "center",
    justifyContent: "center",
  },
  orbTileName: {
    fontSize: 12,
    fontWeight: "600",
    textAlign: "center",
  },
  orbAccentDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  rowMeta: {
    flex: 1,
    gap: 3,
  },
  rowActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  sectionTitle: { ...TYPOGRAPHY.sectionTitle },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  toggleMeta: {
    flex: 1,
    gap: 2,
  },
  toggleLabel: {
    fontSize: 15,
    fontWeight: "600",
  },
  toggleHint: {
    fontSize: 12,
    lineHeight: 17,
  },
  refreshLink: { fontSize: 12.5, fontWeight: "600" },
  statusLine: { fontSize: 13, fontVariant: ["tabular-nums"] },
  tileButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  inlineButtonText: {
    fontWeight: "600",
    fontSize: 12.5,
  },
  pressed: { opacity: 0.78 },
});
