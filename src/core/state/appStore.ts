import { create } from "zustand";
import type { RadioStatus } from "../../../modules/native-pulse-apis/src/NativePulseApis.types";
import { DatabaseManager } from "../database/DatabaseManager";
import { PermissionManager } from "../permissions/PermissionManager";
import { IdentityService } from "../security/IdentityService";
import type { LocalProfile } from "../types/models";

interface AppStoreState {
  isBootstrapped: boolean;
  bootstrapError: string | null;
  profile: LocalProfile | null;
  permissionsGranted: boolean;
  radioStatus: RadioStatus;
  radiosReady: boolean;
  onboardingCompleted: boolean;

  bootstrap: () => Promise<void>;
  refreshReadiness: () => Promise<{
    permissionsGranted: boolean;
    radioStatus: RadioStatus;
    radiosReady: boolean;
  }>;
  setProfile: (profile: LocalProfile | null) => void;
  completeOnboarding: () => void;
}

const DEFAULT_RADIO_STATUS: RadioStatus = {
  bluetoothEnabled: false,
  wifiEnabled: false,
  locationEnabled: false,
};

function computeRadiosReady(status: RadioStatus): boolean {
  return status.bluetoothEnabled && status.wifiEnabled && status.locationEnabled;
}

export const useAppStore = create<AppStoreState>((set) => ({
  isBootstrapped: false,
  bootstrapError: null,
  profile: null,
  permissionsGranted: false,
  radioStatus: DEFAULT_RADIO_STATUS,
  radiosReady: false,
  onboardingCompleted: false,

  bootstrap: async () => {
    try {
      await DatabaseManager.initialize();
      const [profile, permissionsGranted, radioStatus] = await Promise.all([
        IdentityService.getLocalIdentity(),
        PermissionManager.checkAllPermissions(),
        PermissionManager.getRadioStatus(),
      ]);

      set({
        isBootstrapped: true,
        bootstrapError: null,
        profile,
        permissionsGranted,
        radioStatus,
        radiosReady: computeRadiosReady(radioStatus),
        onboardingCompleted: Boolean(profile) && permissionsGranted,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to initialize Pulse.";
      set({
        isBootstrapped: true,
        bootstrapError: message,
      });
    }
  },

  refreshReadiness: async () => {
    const [permissionsGranted, radioStatus] = await Promise.all([
      PermissionManager.checkAllPermissions(),
      PermissionManager.getRadioStatus(),
    ]);
    const radiosReady = computeRadiosReady(radioStatus);

    set({
      permissionsGranted,
      radioStatus,
      radiosReady,
    });

    return { permissionsGranted, radioStatus, radiosReady };
  },

  setProfile: (profile) => set({ profile }),
  completeOnboarding: () => set({ onboardingCompleted: true }),
}));
