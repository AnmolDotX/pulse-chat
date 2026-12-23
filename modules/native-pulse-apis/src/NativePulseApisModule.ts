import { NativeModule, requireNativeModule } from "expo";

import {
  ExtractedChunk,
  FinalizedFileResult,
  NativePulseApisModuleEvents,
  PreparedOutgoingFile,
  PulseStorageUsage,
  RadioStatus,
} from "./NativePulseApis.types";

declare class NativePulseApisModule extends NativeModule<NativePulseApisModuleEvents> {
  setValueAsync(value: string): Promise<void>;
  getDeviceInfo(): Promise<string>;
  getSystemTheme(): "dark" | "light";
  getRadioStatus(): Promise<RadioStatus>;
  requestEnableBluetooth(): Promise<void>;
  openWifiSettings(): Promise<void>;
  openLocationSettings(): Promise<void>;

  ensureIdentityKeyPair(): Promise<string>;
  hasIdentityKeyPair(): Promise<boolean>;
  signData(data: string): Promise<string>;
  verifySignature(
    publicKeyBase64: string,
    data: string,
    signatureBase64: string
  ): Promise<boolean>;

  initialize(serviceId: string): Promise<boolean>;
  startAdvertising(endpointName: string): Promise<void>;
  stopAdvertising(): Promise<void>;
  startDiscovery(): Promise<void>;
  stopDiscovery(): Promise<void>;
  requestConnection(endpointId: string, localName: string): Promise<void>;
  acceptConnection(endpointId: string): Promise<void>;
  rejectConnection(endpointId: string): Promise<void>;
  sendBytes(endpointId: string, payload: string): Promise<string>;
  sendFile(endpointId: string, filePath: string): Promise<string>;
  cancelPayload(payloadId: string): Promise<void>;
  prepareOutgoingFile(
    sourceUri: string,
    fileId: string,
    fileName: string,
    chunkSize: number
  ): Promise<PreparedOutgoingFile>;
  extractChunk(
    localUri: string,
    fileId: string,
    chunkIndex: number,
    byteOffset: number,
    chunkSize: number
  ): Promise<ExtractedChunk>;
  verifyAndWriteIncomingChunk(
    fileId: string,
    tempChunkPath: string,
    byteOffset: number,
    expectedSha256: string
  ): Promise<boolean>;
  finalizeReceivedFile(
    fileId: string,
    fileName: string,
    expectedFullSha256: string
  ): Promise<FinalizedFileResult>;
  deleteFileArtifacts(fileId: string): Promise<void>;
  getAvailableStorageBytes(): Promise<number>;
  getPulseStorageUsageBytes(): Promise<PulseStorageUsage>;
  cleanupOrphanedTempFiles(activeFileIds: string[]): Promise<number>;
  startTransferForegroundService(
    title: string,
    subtitle: string,
    progress: number
  ): Promise<void>;
  updateTransferForegroundService(
    title: string,
    subtitle: string,
    progress: number
  ): Promise<void>;
  stopTransferForegroundService(): Promise<void>;
  disconnect(endpointId: string): Promise<void>;
  stopAllEndpoints(): Promise<void>;
}

export default requireNativeModule<NativePulseApisModule>("NativePulseApis");
