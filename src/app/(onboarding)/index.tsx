import { useState } from "react";
import {
  ActivityIndicator,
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
import { SafeAreaView } from "react-native-safe-area-context";
import {
  CURATED_AVATARS,
  DISPLAY_NAME_MAX_LENGTH,
  IdentityService,
} from "@/core/security/IdentityService";
import { useAppStore } from "@/core/state/appStore";
import { Colors } from "@/theme/colors";

const theme = Colors.light;

export default function OnboardingProfileScreen() {
  const router = useRouter();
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
  const canContinue = trimmedLength >= 1 && trimmedLength <= DISPLAY_NAME_MAX_LENGTH && !isSaving;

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
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <View style={styles.eyebrowPill}>
              <View style={styles.eyebrowDot} />
              <Text style={styles.eyebrowText}>OFFLINE · PEER-TO-PEER</Text>
            </View>
            <Text style={styles.title}>Create your{"\n"}local identity.</Text>
            <Text style={styles.subtitle}>
              No phone number, no email, no servers. Your profile and cryptographic
              key stay strictly on this device.
            </Text>
          </View>

          <View style={styles.card}>
            <View style={styles.avatarPreviewRow}>
              <View style={styles.avatarCircle}>
                <Text style={styles.avatarCircleEmoji}>{selectedAvatar}</Text>
              </View>
              <View style={styles.avatarPreviewMeta}>
                <Text style={styles.previewName} numberOfLines={1}>
                  {displayName.trim() ? displayName.trim() : "Your name"}
                </Text>
                <Text style={styles.previewHint}>Visible to nearby Pulse peers</Text>
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <View style={styles.labelRow}>
                <Text style={styles.label}>Display name</Text>
                <Text
                  style={[
                    styles.charCount,
                    trimmedLength > DISPLAY_NAME_MAX_LENGTH ? styles.charCountOver : null,
                  ]}
                >
                  {trimmedLength}/{DISPLAY_NAME_MAX_LENGTH}
                </Text>
              </View>
              <TextInput
                style={[styles.input, error ? styles.inputError : null]}
                value={displayName}
                onChangeText={(text) => {
                  setDisplayName(text);
                  if (error) setError(null);
                }}
                placeholder="e.g. Anmol"
                placeholderTextColor={theme.textMuted}
                maxLength={DISPLAY_NAME_MAX_LENGTH + 5}
                autoCapitalize="words"
                autoCorrect={false}
                returnKeyType="done"
                onSubmitEditing={() => void handleCreateProfile()}
              />
              {error ? <Text style={styles.errorText}>{error}</Text> : null}
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Choose an avatar</Text>
              <View style={styles.avatarGrid}>
                {CURATED_AVATARS.map((emoji) => {
                  const isSelected = emoji === selectedAvatar;
                  return (
                    <Pressable
                      key={emoji}
                      onPress={() => setSelectedAvatar(emoji)}
                      style={({ pressed }) => [
                        styles.avatarOption,
                        isSelected ? styles.avatarOptionSelected : null,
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

        <View style={styles.footer}>
          <Pressable
            onPress={() => void handleCreateProfile()}
            disabled={!canContinue}
            style={({ pressed }) => [
              styles.primaryButton,
              !canContinue ? styles.primaryButtonDisabled : null,
              pressed && canContinue ? styles.pressed : null,
            ]}
          >
            {isSaving ? (
              <ActivityIndicator color={theme.accentText} />
            ) : (
              <Text style={styles.primaryButtonText}>Continue</Text>
            )}
          </Pressable>
          <Text style={styles.footerNote}>
            Generates a device UUID + hardware-backed Android Keystore keypair.
          </Text>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.background,
  },
  flex: {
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
  eyebrowPill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: theme.accentSoft,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  eyebrowDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: theme.accent,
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
    padding: 20,
    gap: 20,
    borderWidth: 1,
    borderColor: theme.border,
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
    backgroundColor: theme.accentSoft,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: theme.accent,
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
    color: theme.textPrimary,
  },
  previewHint: {
    fontSize: 13,
    color: theme.textSecondary,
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
    color: theme.textPrimary,
  },
  charCount: {
    fontSize: 12,
    color: theme.textMuted,
    fontVariant: ["tabular-nums"],
  },
  charCountOver: {
    color: theme.danger,
    fontWeight: "700",
  },
  input: {
    backgroundColor: theme.background,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.border,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 16,
    color: theme.textPrimary,
  },
  inputError: {
    borderColor: theme.danger,
  },
  errorText: {
    fontSize: 13,
    color: theme.danger,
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
  avatarOptionEmoji: {
    fontSize: 26,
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
  primaryButtonDisabled: {
    opacity: 0.45,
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
