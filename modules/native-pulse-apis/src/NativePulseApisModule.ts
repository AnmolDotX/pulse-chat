import { NativeModule, requireNativeModule } from "expo";

import { NativePulseApisModuleEvents } from "./NativePulseApis.types";

declare class NativePulseApisModule extends NativeModule<NativePulseApisModuleEvents> {
  setValueAsync(value: string): Promise<void>;
  getDeviceInfo(): Promise<string>;
}

export default requireNativeModule<NativePulseApisModule>("NativePulseApis");
