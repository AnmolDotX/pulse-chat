import { useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Redirect, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  CURATED_AVATARS,
  DISPLAY_NAME_MAX_LENGTH,
  IdentityService,
} from "@/core/security/IdentityService";
import { useAppStore } from "@/core/state/appStore";
import { useTheme } from "@/theme/useTheme";

const PULSE_LOGO = require("../../../assets/logo/pulse-logo-clean.png");

export default function OnboardingProfileScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const existingProfile = useAppStore((s) => s.profile);
  const setProfile = useAppStore((s) => s.setProfile);

  const [displayName, setDisplayName] = useState("");
  const [selectedAvatar, setSelectedAvatar] = useState<string>(CURATED_AVATARS[0]);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // If the user already created a local profile (e.g. revoked permissions later), skip straight to permissions.
  if (existingProfile) {
    return <Redirect href="/(onboarding)/permissions" />;
  }

  const trimmedLength = displayName.trim().length;
  const canContinue =
    trimmedLength >= 1 && trimmedLength <= DISPLAY_NAME_MAX_LENGTH && !isSaving;

  const handleCreateProfile = async () => {
    const validation = IdentityService.validateProfileInput({
      displayName,
      avatarType: "emoji",
      avatarValue: selectedAvatar,
    });

    if (!validation.success) {
      setError(validation.error);
      return;
    }

    setError(null);
    setIsSaving(true);
    try {
      const created = await IdentityService.createLocalIdentity({
        displayName: validation.data.displayName,
        avatarType: "emoji",
        avatarValue: selectedAvatar,
      });
      setProfile(created);
      router.push("/(onboarding)/permissions");
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not create your local identity."
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      <StatusBar style={isDark ? "light" : "dark"} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <View style={styles.brandRow}>
              <Image source={PULSE_LOGO} style={styles.brandLogo} />
              <View
                style={[
                  styles.eyebrowPill,
                  { backgroundColor: colors.accentSoft },
                ]}
              >
                <View
                  style={[
                    styles.eyebrowDot,
                    { backgroundColor: colors.accent },
                  ]}
                />
                <Text style={[styles.eyebrowText, { color: colors.accent }]}>
                  STEP 1 OF 2 · OFFLINE
                </Text>
              </View>
            </View>
            <Text style={[styles.title, { color: colors.textPrimary }]}>
              Set up your profile
            </Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Stored locally on this device.
            </Text>
          </View>

          <View style={[styles.card, { backgroundColor: colors.surface }]}>
            <View style={styles.avatarPreviewRow}>
              <View
                style={[
                  styles.avatarCircle,
                  { backgroundColor: colors.accentSoft },
                ]}
              >
                <Text style={styles.avatarCircleEmoji}>{selectedAvatar}</Text>
              </View>
              <View style={styles.avatarPreviewMeta}>
                <Text
                  style={[styles.previewName, { color: colors.textPrimary }]}
                  numberOfLines={1}
                >
                  {displayName.trim() ? displayName.trim() : "Your name"}
                </Text>
                <Text
                  style={[styles.previewHint, { color: colors.textSecondary }]}
                >
                  Visible nearby
                </Text>
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <View style={styles.labelRow}>
                <Text style={[styles.label, { color: colors.textPrimary }]}>
                  Name
                </Text>
                <Text
                  style={[
                    styles.charCount,
                    {
                      color:
                        trimmedLength > DISPLAY_NAME_MAX_LENGTH
                          ? colors.danger
                          : colors.textMuted,
                    },
                    trimmedLength > DISPLAY_NAME_MAX_LENGTH
                      ? styles.charCountOver
                      : null,
                  ]}
                >
                  {trimmedLength}/{DISPLAY_NAME_MAX_LENGTH}
                </Text>
              </View>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: error
                      ? colors.dangerSoft
                      : colors.surfaceMuted,
                    color: colors.textPrimary,
                  },
                ]}
                value={displayName}
                onChangeText={(text) => {
                  setDisplayName(text);
                  if (error) setError(null);
                }}
                placeholder="e.g. Anmol"
                placeholderTextColor={colors.textMuted}
                maxLength={DISPLAY_NAME_MAX_LENGTH + 5}
                autoCapitalize="words"
                autoCorrect={false}
                returnKeyType="done"
                onSubmitEditing={() => void handleCreateProfile()}
              />
              {error ? (
                <Text style={[styles.errorText, { color: colors.danger }]}>
                  {error}
                </Text>
              ) : null}
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: colors.textPrimary }]}>
                Avatar
              </Text>
              <View style={styles.avatarGrid}>
                {CURATED_AVATARS.map((emoji) => {
                  const isSelected = emoji === selectedAvatar;
                  return (
                    <Pressable
                      key={emoji}
                      onPress={() => setSelectedAvatar(emoji)}
                      style={({ pressed }) => [
                        styles.avatarOption,
                        {
                          backgroundColor: isSelected
                            ? colors.accentSoft
                            : colors.surfaceMuted,
                        },
                        pressed ? styles.pressed : null,
                      ]}
                    >
                      <Text style={styles.avatarOptionEmoji}>{emoji}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>
        </ScrollView>

        <View
          style={[styles.footer, { backgroundColor: colors.background }]}
        >
          <Pressable
            onPress={() => void handleCreateProfile()}
            disabled={!canContinue}
            style={({ pressed }) => [
              styles.primaryButton,
              { backgroundColor: colors.accent },
              !canContinue ? styles.primaryButtonDisabled : null,
              pressed && canContinue ? styles.pressed : null,
            ]}
          >
            {isSaving ? (
              <ActivityIndicator color={colors.accentText} />
            ) : (
              <Text
                style={[
                  styles.primaryButtonText,
                  { color: colors.accentText },
                ]}
              >
                Continue
              </Text>
            )}
          </Pressable>
          <Text style={[styles.footerNote, { color: colors.textMuted }]}>
            Private · No account needed
          </Text>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 24,
    gap: 20,
  },
  header: {
    gap: 8,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 4,
  },
  brandLogo: {
    width: 48,
    height: 48,
    borderRadius: 14,
  },
  eyebrowPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  eyebrowDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  eyebrowText: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.8,
  },
  title: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: "800",
    letterSpacing: -0.6,
  },
  subtitle: {
    fontSize: 14.5,
    lineHeight: 20,
  },
  card: {
    borderRadius: 24,
    padding: 20,
    gap: 18,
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
  avatarPreviewRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  avatarCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarCircleEmoji: {
    fontSize: 30,
  },
  avatarPreviewMeta: {
    flex: 1,
    gap: 2,
  },
  previewName: {
    fontSize: 19,
    fontWeight: "700",
  },
  previewHint: {
    fontSize: 13,
  },
  fieldGroup: {
    gap: 8,
  },
  labelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
  },
  charCount: {
    fontSize: 12,
    fontVariant: ["tabular-nums"],
  },
  charCountOver: {
    fontWeight: "700",
  },
  input: {
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 16,
  },
  errorText: {
    fontSize: 13,
  },
  avatarGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  avatarOption: {
    width: "22%",
    aspectRatio: 1,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarOptionEmoji: {
    fontSize: 26,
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
  primaryButtonDisabled: {
    opacity: 0.45,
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
