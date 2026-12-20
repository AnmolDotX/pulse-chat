import NativePulseApisModule from "../../../../modules/native-pulse-apis/src/NativePulseApisModule";
import type { P2PTransport, TransportEventHandlers } from "./P2PTransport";

/**
 * Google Nearby Connections implementation of P2PTransport backed by our
 * local Expo native module (`modules/native-pulse-apis`).
 */
export const NearbyTransport: P2PTransport = {
  initialize(serviceId: string): Promise<boolean> {
    return NativePulseApisModule.initialize(serviceId);
  },

  startAdvertising(endpointName: string): Promise<void> {
    return NativePulseApisModule.startAdvertising(endpointName);
  },

  stopAdvertising(): Promise<void> {
    return NativePulseApisModule.stopAdvertising();
  },

  startDiscovery(): Promise<void> {
    return NativePulseApisModule.startDiscovery();
  },

  stopDiscovery(): Promise<void> {
    return NativePulseApisModule.stopDiscovery();
  },

  requestConnection(endpointId: string, localName: string): Promise<void> {
    return NativePulseApisModule.requestConnection(endpointId, localName);
  },

  acceptConnection(endpointId: string): Promise<void> {
    return NativePulseApisModule.acceptConnection(endpointId);
  },

  rejectConnection(endpointId: string): Promise<void> {
    return NativePulseApisModule.rejectConnection(endpointId);
  },

  sendBytes(endpointId: string, payload: string): Promise<string> {
    return NativePulseApisModule.sendBytes(endpointId, payload);
  },

  sendFile(endpointId: string, filePath: string): Promise<string> {
    return NativePulseApisModule.sendFile(endpointId, filePath);
  },

  cancelPayload(payloadId: string): Promise<void> {
    return NativePulseApisModule.cancelPayload(payloadId);
  },

  disconnect(endpointId: string): Promise<void> {
    return NativePulseApisModule.disconnect(endpointId);
  },

  stopAllEndpoints(): Promise<void> {
    return NativePulseApisModule.stopAllEndpoints();
  },

  subscribe(handlers: TransportEventHandlers): () => void {
    const subscriptions = [
      handlers.onEndpointFound
        ? NativePulseApisModule.addListener(
            "onEndpointFound",
            handlers.onEndpointFound
          )
        : null,
      handlers.onEndpointLost
        ? NativePulseApisModule.addListener(
            "onEndpointLost",
            handlers.onEndpointLost
          )
        : null,
      handlers.onConnectionInitiated
        ? NativePulseApisModule.addListener(
            "onConnectionInitiated",
            handlers.onConnectionInitiated
          )
        : null,
      handlers.onConnectionResult
        ? NativePulseApisModule.addListener(
            "onConnectionResult",
            handlers.onConnectionResult
          )
        : null,
      handlers.onDisconnected
        ? NativePulseApisModule.addListener(
            "onDisconnected",
            handlers.onDisconnected
          )
        : null,
      handlers.onPayloadReceived
        ? NativePulseApisModule.addListener(
            "onPayloadReceived",
            handlers.onPayloadReceived
          )
        : null,
      handlers.onFilePayloadReceived
        ? NativePulseApisModule.addListener(
            "onFilePayloadReceived",
            handlers.onFilePayloadReceived
          )
        : null,
      handlers.onNetworkError
        ? NativePulseApisModule.addListener(
            "onNetworkError",
            handlers.onNetworkError
          )
        : null,
    ].filter((sub): sub is NonNullable<typeof sub> => sub !== null);

    return () => {
      for (const sub of subscriptions) {
        sub.remove();
      }
    };
  },
};
