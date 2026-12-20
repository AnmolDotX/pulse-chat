import * as Crypto from "expo-crypto";
import { Platform } from "react-native";
import { z } from "zod";
import NativePulseApisModule from "../../../modules/native-pulse-apis/src/NativePulseApisModule";
import { UserRepository } from "../database/repositories/UserRepository";
import type { AvatarType, LocalProfile } from "../types/models";

export const DISPLAY_NAME_MAX_LENGTH = 30;

export const profileInputSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, "Enter a display name to continue.")
    .max(
      DISPLAY_NAME_MAX_LENGTH,
      `Display name must be ${DISPLAY_NAME_MAX_LENGTH} characters or less.`
    ),
  avatarType: z.enum(["emoji", "image"]).default("emoji"),
  avatarValue: z.string().min(1).nullable(),
});

export type ProfileInput = z.input<typeof profileInputSchema>;

export const CURATED_AVATARS = [
  "🦊",
  "🦉",
  "🐙",
  "🧭",
  "⚡",
  "🌿",
  "🛸",
  "🎧",
  "🏔️",
  "🔥",
  "🌊",
  "🌙",
] as const;

export const IdentityService = {
  validateProfileInput(input: ProfileInput): {
    success: true;
    data: { displayName: string; avatarType: AvatarType; avatarValue: string | null };
  } | {
    success: false;
    error: string;
  } {
    const parsed = profileInputSchema.safeParse(input);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message ?? "Invalid profile details.";
      return { success: false, error: firstIssue };
    }
    return { success: true, data: parsed.data };
  },

  async getLocalIdentity(): Promise<LocalProfile | null> {
    return UserRepository.getSelfProfile();
  },

  async createLocalIdentity(input: ProfileInput): Promise<LocalProfile> {
    const validated = this.validateProfileInput(input);
    if (!validated.success) {
      throw new Error(validated.error);
    }

    const existing = await UserRepository.getSelfProfile();
    if (existing) {
      return existing;
    }

    const id = Crypto.randomUUID();
    const publicKey =
      Platform.OS === "android"
        ? await NativePulseApisModule.ensureIdentityKeyPair()
        : `dev-pubkey-${id}`;
    const now = Date.now();

    const profile: LocalProfile = {
      id,
      displayName: validated.data.displayName,
      avatarType: validated.data.avatarType,
      avatarValue: validated.data.avatarValue,
      publicKey,
      createdAt: now,
      updatedAt: now,
    };

    return UserRepository.createSelfProfile(profile);
  },

  async updateLocalIdentity(input: ProfileInput): Promise<LocalProfile> {
    const validated = this.validateProfileInput(input);
    if (!validated.success) {
      throw new Error(validated.error);
    }

    return UserRepository.updateSelfProfile({
      displayName: validated.data.displayName,
      avatarType: validated.data.avatarType,
      avatarValue: validated.data.avatarValue,
    });
  },

  formatPublicKeyFingerprint(publicKey: string): string {
    if (!publicKey) return "Unavailable";
    const cleaned = publicKey.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    const slice = cleaned.slice(-16).padStart(16, "0");
    return slice.match(/.{1,4}/g)?.join(" · ") ?? slice;
  },
};
