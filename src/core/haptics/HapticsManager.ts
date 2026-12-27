import { Platform, Vibration } from "react-native";
import { useAppStore } from "@/core/state/appStore";

type ExpoHapticsModule = typeof import("expo-haptics");

let cachedHaptics: ExpoHapticsModule | null | undefined;

function getNativeHaptics(): ExpoHapticsModule | null {
  if (Platform.OS === "web") return null;
  if (cachedHaptics !== undefined) return cachedHaptics;
  try {
    // Lazy-require so JS-only dev-client reloads don't crash if the native APK
    // was built before `expo-haptics` was installed.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cachedHaptics = require("expo-haptics") as ExpoHapticsModule;
  } catch {
    cachedHaptics = null;
  }
  return cachedHaptics;
}

function isEnabled(): boolean {
  if (Platform.OS === "web") return false;
  return useAppStore.getState().hapticsEnabled;
}

function safeVibrate(pattern: number | number[]): void {
  try {
    Vibration.vibrate(pattern);
  } catch {
    // Ignore vibration failures on unsupported hardware/emulators.
  }
}

export const HapticsManager = {
  selection(): void {
    if (!isEnabled()) return;
    const mod = getNativeHaptics();
    if (
      Platform.OS === "android" &&
      mod?.performAndroidHapticsAsync &&
      mod.AndroidHaptics
    ) {
      void mod
        .performAndroidHapticsAsync(mod.AndroidHaptics.Virtual_Key)
        .catch(() => safeVibrate(28));
      return;
    }
    if (mod?.impactAsync && mod.ImpactFeedbackStyle) {
      void mod
        .impactAsync(mod.ImpactFeedbackStyle.Light)
        .catch(() => safeVibrate(28));
      return;
    }
    safeVibrate(28);
  },

  light(): void {
    if (!isEnabled()) return;
    const mod = getNativeHaptics();
    if (mod?.impactAsync && mod.ImpactFeedbackStyle) {
      void mod
        .impactAsync(mod.ImpactFeedbackStyle.Medium)
        .catch(() => safeVibrate(32));
      return;
    }
    safeVibrate(32);
  },

  medium(): void {
    if (!isEnabled()) return;
    const mod = getNativeHaptics();
    if (mod?.impactAsync && mod.ImpactFeedbackStyle) {
      void mod
        .impactAsync(mod.ImpactFeedbackStyle.Heavy)
        .catch(() => safeVibrate(45));
      return;
    }
    safeVibrate(45);
  },

  success(): void {
    if (!isEnabled()) return;
    const mod = getNativeHaptics();
    if (mod?.notificationAsync && mod.NotificationFeedbackType) {
      void mod
        .notificationAsync(mod.NotificationFeedbackType.Success)
        .catch(() => safeVibrate([0, 35, 55, 45]));
      return;
    }
    safeVibrate([0, 35, 55, 45]);
  },

  warning(): void {
    if (!isEnabled()) return;
    const mod = getNativeHaptics();
    if (mod?.notificationAsync && mod.NotificationFeedbackType) {
      void mod
        .notificationAsync(mod.NotificationFeedbackType.Warning)
        .catch(() => safeVibrate([0, 50, 50, 50]));
      return;
    }
    safeVibrate([0, 50, 50, 50]);
  },
};
