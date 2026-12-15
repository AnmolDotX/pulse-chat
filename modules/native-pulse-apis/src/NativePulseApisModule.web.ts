import { registerWebModule, NativeModule } from "expo";

import { NativePulseApisModuleEvents } from "./NativePulseApis.types";

class NativePulseApisModule extends NativeModule<NativePulseApisModuleEvents> {
  async setValueAsync(value: string): Promise<void> {
    this.emit("onChange", { value });
  }
  async getDeviceInfo(): Promise<string> {
    return "Web";
  }
}

export default registerWebModule(
  NativePulseApisModule,
  "NativePulseApisModule",
);
