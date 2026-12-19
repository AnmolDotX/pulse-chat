export type ChangeEventPayload = {
  value: string;
};

export type EndpointFoundEvent = {
  endpointId: string;
  endpointName: string;
  serviceId: string;
};

export type EndpointLostEvent = {
  endpointId: string;
};

export type ConnectionInitiatedEvent = {
  endpointId: string;
  endpointName: string;
  authenticationDigits: string;
  isIncomingConnection: boolean;
};

export type ConnectionResultEvent = {
  endpointId: string;
  status: "CONNECTED" | "REJECTED" | "ERROR";
  statusCode: number;
};

export type DisconnectedEvent = {
  endpointId: string;
};

export type PayloadReceivedEvent = {
  endpointId: string;
  payloadId: string;
  data: string;
};

export type NetworkErrorEvent = {
  code: string;
  message: string;
};

export type RadioStatus = {
  bluetoothEnabled: boolean;
  wifiEnabled: boolean;
  locationEnabled: boolean;
};

export type NativePulseApisModuleEvents = {
  onChange: (params: ChangeEventPayload) => void;
  onEndpointFound: (params: EndpointFoundEvent) => void;
  onEndpointLost: (params: EndpointLostEvent) => void;
  onConnectionInitiated: (params: ConnectionInitiatedEvent) => void;
  onConnectionResult: (params: ConnectionResultEvent) => void;
  onDisconnected: (params: DisconnectedEvent) => void;
  onPayloadReceived: (params: PayloadReceivedEvent) => void;
  onNetworkError: (params: NetworkErrorEvent) => void;
};
