import { Linking, Permission, PermissionsAndroid, Platform } from "react-native";
import NativePulseApisModule from "../../../modules/native-pulse-apis/src/NativePulseApisModule";
import type { RadioStatus } from "../../../modules/native-pulse-apis/src/NativePulseApis.types";

export interface PermissionCheckResult {
  granted: boolean;
  denied: string[];
  permanentlyDenied: boolean;
}

/**
 * Centralized Android permission and hardware radio (Bluetooth, Wi-Fi, Location) manager.
 */
let notificationPromptedThisSession = false;

export const PermissionManager = {
  getRequiredPermissions(): Permission[] {
    if (Platform.OS !== "android") return [];
    const sdk = Number(Platform.Version);

    if (sdk >= 33) {
      return [
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_ADVERTISE,
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
        PermissionsAndroid.PERMISSIONS.NEARBY_WIFI_DEVICES,
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
        PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
      ];
    }

    if (sdk >= 31) {
      return [
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_ADVERTISE,
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
        PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
      ];
    }

    return [
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
    ];
  },

  async checkAllPermissions(): Promise<boolean> {
    if (Platform.OS !== "android") return true;
    const required = this.getRequiredPermissions();
    const checks = await Promise.all(
      required.map((perm) => PermissionsAndroid.check(perm))
    );
    return checks.every(Boolean);
  },

  async requestAllPermissions(): Promise<PermissionCheckResult> {
    if (Platform.OS !== "android") {
      return { granted: true, denied: [], permanentlyDenied: false };
    }

    const required = this.getRequiredPermissions();
    const results = await PermissionsAndroid.requestMultiple(required);

    const denied: string[] = [];
    let permanentlyDenied = false;

    for (const [perm, status] of Object.entries(results)) {
      if (status !== PermissionsAndroid.RESULTS.GRANTED) {
        denied.push(perm.split(".").pop() ?? perm);
        if (status === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
          permanentlyDenied = true;
        }
      }
    }

    await this.requestNotificationPermission();

    return {
      granted: denied.length === 0,
      denied,
      permanentlyDenied,
    };
  },

  async requestNotificationPermission(): Promise<boolean> {
    if (Platform.OS !== "android" || Number(Platform.Version) < 33) {
      return true;
    }

    const perm = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
    if (!perm) return true;

    try {
      const alreadyGranted = await PermissionsAndroid.check(perm);
      if (alreadyGranted) return true;

      if (notificationPromptedThisSession) return false;
      notificationPromptedThisSession = true;

      const status = await PermissionsAndroid.request(perm);
      return status === PermissionsAndroid.RESULTS.GRANTED;
    } catch {
      return false;
    }
  },

  async getRadioStatus(): Promise<RadioStatus> {
    if (Platform.OS !== "android") {
      return { bluetoothEnabled: true, wifiEnabled: true, locationEnabled: true };
    }
    return NativePulseApisModule.getRadioStatus();
  },

  async requestEnableBluetooth(): Promise<void> {
    if (Platform.OS === "android") {
      await NativePulseApisModule.requestEnableBluetooth();
    }
  },

  async openWifiSettings(): Promise<void> {
    if (Platform.OS === "android") {
      await NativePulseApisModule.openWifiSettings();
    }
  },

  async openLocationSettings(): Promise<void> {
    if (Platform.OS === "android") {
      await NativePulseApisModule.openLocationSettings();
    }
  },

  async openAppSettings(): Promise<void> {
    await Linking.openSettings();
  },
};
