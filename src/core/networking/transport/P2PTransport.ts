import type {
  ConnectionInitiatedEvent,
  ConnectionResultEvent,
  DisconnectedEvent,
  EndpointFoundEvent,
  EndpointLostEvent,
  FilePayloadReceivedEvent,
  NetworkErrorEvent,
  PayloadReceivedEvent,
} from "../../../../modules/native-pulse-apis/src/NativePulseApis.types";

export interface TransportEventHandlers {
  onEndpointFound?: (event: EndpointFoundEvent) => void;
  onEndpointLost?: (event: EndpointLostEvent) => void;
  onConnectionInitiated?: (event: ConnectionInitiatedEvent) => void;
  onConnectionResult?: (event: ConnectionResultEvent) => void;
  onDisconnected?: (event: DisconnectedEvent) => void;
  onPayloadReceived?: (event: PayloadReceivedEvent) => void;
  onFilePayloadReceived?: (event: FilePayloadReceivedEvent) => void;
  onNetworkError?: (event: NetworkErrorEvent) => void;
}

/**
 * Transport-agnostic P2P interface so messaging, handshake, and sync layers
 * never depend directly on Google Nearby Connections.
 */
export interface P2PTransport {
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
  disconnect(endpointId: string): Promise<void>;
  stopAllEndpoints(): Promise<void>;
  subscribe(handlers: TransportEventHandlers): () => void;
}
