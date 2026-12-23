import { AppState } from "react-native";
import { GroupRepository } from "@/core/database/repositories/GroupRepository";
import { UserRepository } from "@/core/database/repositories/UserRepository";
import { useAppStore } from "@/core/state/appStore";
import { useChatStore } from "@/core/state/chatStore";
import { useConnectionStore } from "@/core/state/connectionStore";
import { useDiscoveryStore } from "@/core/state/discoveryStore";
import { useNotificationStore } from "@/core/state/notificationStore";
import type { LocalProfile, PeerUser } from "@/core/types/models";
import type {
  ConnectionInitiatedEvent,
  ConnectionResultEvent,
  DisconnectedEvent,
  EndpointFoundEvent,
  EndpointLostEvent,
  FilePayloadReceivedEvent,
  NetworkErrorEvent,
  PayloadReceivedEvent,
} from "../../../modules/native-pulse-apis/src/NativePulseApis.types";
import { computeIdHint, decodeEndpointName, encodeEndpointName } from "./endpointCodec";
import {
  createEnvelope,
  helloPayloadSchema,
  MAX_CONTROL_PAYLOAD_BYTES,
  parseEnvelope,
  peerUnpairedPayloadSchema,
  serializeEnvelope,
  type HelloPayload,
  type PeerUnpairedPayload,
  type PulseEnvelope,
} from "./protocol/envelope";
import { NearbyTransport } from "./transport/NearbyTransport";
import type { P2PTransport } from "./transport/P2PTransport";

export const SERVICE_ID = "com.zarasana.pulsechat";
const INCOMING_REQUEST_TIMEOUT_MS = 45_000;
const SUPPORTED_FEATURES = [
  "MESSAGING",
  "FILE_TRANSFER",
  "READ_RECEIPTS",
  "SYNC",
  "GROUP_CHAT_V1",
];

function isAlreadyActiveError(
  message: string,
  kind: "advertising" | "discovery"
): boolean {
  if (kind === "advertising") {
    return (
      message.includes("8001") ||
      message.includes("STATUS_ALREADY_ADVERTISING")
    );
  }
  return (
    message.includes("8002") ||
    message.includes("STATUS_ALREADY_DISCOVERING")
  );
}

function toFriendlyNetworkError(message: string): string | null {
  if (
    message.includes("8001") ||
    message.includes("STATUS_ALREADY_ADVERTISING") ||
    message.includes("8002") ||
    message.includes("STATUS_ALREADY_DISCOVERING") ||
    message.includes("8003") ||
    message.includes("STATUS_ALREADY_CONNECTED") ||
    message.includes("8009") ||
    message.includes("STATUS_OUT_OF_ORDER") ||
    message.includes("8007") ||
    message.includes("STATUS_RADIO_ERROR") ||
    message.includes("8011") ||
    message.includes("STATUS_ENDPOINT_UNKNOWN")
  ) {
    return null;
  }
  if (message.includes("8034") || message.includes("MISSING_PERMISSION")) {
    return "Nearby permissions are missing. Please grant them in Settings.";
  }
  return "Nearby connection interrupted. Tap to retry.";
}

export type ApplicationEnvelopeListener = (
  endpointId: string,
  envelope: PulseEnvelope<unknown>
) => void;

export type PeerSessionReadyListener = (
  peerUserId: string,
  endpointId: string
) => void;

export type FilePayloadListener = (event: FilePayloadReceivedEvent) => void;

class NetworkingCoordinatorImpl {
  private transport: P2PTransport = NearbyTransport;
  private initialized = false;
  private unsubscribe: (() => void) | null = null;
  private localProfile: LocalProfile | null = null;
  private pendingTimeouts = new Map<string, ReturnType<typeof setTimeout>>();
  private lastKnownNames = new Map<string, { displayName: string; avatarValue: string }>();
  private appListeners = new Set<ApplicationEnvelopeListener>();
  private sessionReadyListeners = new Set<PeerSessionReadyListener>();
  private filePayloadListeners = new Set<FilePayloadListener>();
  private transitionInFlight = false;
  private rediscoverTimer: ReturnType<typeof setTimeout> | null = null;
  private userPaused = false;
  private backgroundGraceTimer: ReturnType<typeof setTimeout> | null = null;
  private lastConnectAttemptAt = new Map<string, number>();
  private discoveryRetryCount = 0;
  private discoveryRetryTimer: ReturnType<typeof setTimeout> | null = null;

  private static readonly BACKGROUND_GRACE_MS = 15_000;
  private static readonly CONNECT_THROTTLE_MS = 1_500;
  private static readonly MAX_BACKOFF_RETRIES = 3;
  private static readonly BACKOFF_DELAYS_MS = [1_000, 2_000, 4_000, 8_000];
  private static readonly MAX_CONCURRENT_AUTO_LINKS = 4;
  private static readonly AUTO_CONNECT_STAGGER_MS = 400;

  private autoConnectQueue: string[] = [];
  private autoConnectTimer: ReturnType<typeof setTimeout> | null = null;

  private enqueueGroupAutoConnect(endpointId: string, peerUserId: string): void {
    const selfId = (this.localProfile ?? useAppStore.getState().profile)?.id;
    if (!selfId || selfId >= peerUserId) return;

    const connState = useConnectionStore.getState();
    if (
      connState.activeSessions[endpointId] ||
      connState.userIdToEndpoint[peerUserId] ||
      connState.outgoingRequestEndpointIds[endpointId] ||
      connState.pendingIncoming[endpointId]
    ) {
      return;
    }

    const activeCount = Object.keys(connState.activeSessions).length;
    const outgoingCount = Object.keys(connState.outgoingRequestEndpointIds).length;
    if (activeCount + outgoingCount >= NetworkingCoordinatorImpl.MAX_CONCURRENT_AUTO_LINKS) {
      return;
    }

    if (!this.autoConnectQueue.includes(endpointId)) {
      this.autoConnectQueue.push(endpointId);
    }
    this.drainAutoConnectQueue();
  }

  private drainAutoConnectQueue(): void {
    if (this.autoConnectTimer || this.autoConnectQueue.length === 0) return;

    this.autoConnectTimer = setTimeout(() => {
      this.autoConnectTimer = null;
      const nextEndpointId = this.autoConnectQueue.shift();
      if (!nextEndpointId) return;

      const connState = useConnectionStore.getState();
      const activeCount = Object.keys(connState.activeSessions).length;
      const outgoingCount = Object.keys(connState.outgoingRequestEndpointIds).length;
      if (
        activeCount + outgoingCount < NetworkingCoordinatorImpl.MAX_CONCURRENT_AUTO_LINKS &&
        !connState.activeSessions[nextEndpointId] &&
        !connState.outgoingRequestEndpointIds[nextEndpointId] &&
        !this.userPaused
      ) {
        void this.requestConnection(nextEndpointId).catch(() => {
          // Swallow background auto-link errors; gossip retries on next discovery.
        });
      }

      if (this.autoConnectQueue.length > 0) {
        this.drainAutoConnectQueue();
      }
    }, NetworkingCoordinatorImpl.AUTO_CONNECT_STAGGER_MS);
  }

  peerSupportsFeature(peerUserId: string, feature: string): boolean {
    const endpointId = useConnectionStore.getState().userIdToEndpoint[peerUserId];
    if (!endpointId) return false;
    const session = useConnectionStore.getState().activeSessions[endpointId];
    if (!session?.handshakeComplete) return false;
    return session.supportedFeatures.includes(feature);
  }

  isUserPaused(): boolean {
    return this.userPaused;
  }

  setUserPaused(paused: boolean): void {
    this.userPaused = paused;
  }

  private clearBackgroundGraceTimer(): void {
    if (this.backgroundGraceTimer) {
      clearTimeout(this.backgroundGraceTimer);
      this.backgroundGraceTimer = null;
    }
  }

  private clearDiscoveryRetryTimer(): void {
    if (this.discoveryRetryTimer) {
      clearTimeout(this.discoveryRetryTimer);
      this.discoveryRetryTimer = null;
    }
  }

  attachLifecycleListener(hasActiveTransfers: () => boolean): () => void {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "background") {
        this.clearBackgroundGraceTimer();
        this.backgroundGraceTimer = setTimeout(() => {
          this.backgroundGraceTimer = null;
          if (!hasActiveTransfers()) {
            void this.stop();
          }
        }, NetworkingCoordinatorImpl.BACKGROUND_GRACE_MS);
        return;
      }

      if (nextState === "active") {
        this.clearBackgroundGraceTimer();
        void (async () => {
          const readiness = await useAppStore.getState().refreshReadiness();
          const currentProfile =
            this.localProfile ?? useAppStore.getState().profile;
          if (
            currentProfile &&
            readiness.permissionsGranted &&
            readiness.radioStatus.bluetoothEnabled &&
            readiness.radioStatus.wifiEnabled &&
            !this.userPaused
          ) {
            void this.start(currentProfile);
          }
        })();
      }
    });

    return () => {
      this.clearBackgroundGraceTimer();
      subscription.remove();
    };
  }

  private clearRediscoverTimer(): void {
    if (this.rediscoverTimer) {
      clearTimeout(this.rediscoverTimer);
      this.rediscoverTimer = null;
    }
  }

  private scheduleRediscovery(delayMs = 700): void {
    this.clearRediscoverTimer();
    this.rediscoverTimer = setTimeout(() => {
      this.rediscoverTimer = null;
      if (useDiscoveryStore.getState().isDiscovering && !this.transitionInFlight) {
        void this.restartDiscovery();
      }
    }, delayMs);
  }

  private clearRequestTimeout(endpointId: string): void {
    const timer = this.pendingTimeouts.get(endpointId);
    if (timer) {
      clearTimeout(timer);
      this.pendingTimeouts.delete(endpointId);
    }
  }

  private clearAllTimeouts(): void {
    for (const timer of this.pendingTimeouts.values()) {
      clearTimeout(timer);
    }
    this.pendingTimeouts.clear();
  }

  private findTrustedPeerByHint(idHint: string | null): PeerUser | null {
    if (!idHint) return null;
    const peers = useConnectionStore.getState().trustedPeers;
    return peers.find((peer) => computeIdHint(peer.id) === idHint) ?? null;
  }

  private ensureSubscribed(): void {
    if (this.unsubscribe) return;
    this.unsubscribe = this.transport.subscribe({
      onEndpointFound: (ev) => this.handleEndpointFound(ev),
      onEndpointLost: (ev) => this.handleEndpointLost(ev),
      onConnectionInitiated: (ev) => this.handleConnectionInitiated(ev),
      onConnectionResult: (ev) => this.handleConnectionResult(ev),
      onDisconnected: (ev) => this.handleDisconnected(ev),
      onPayloadReceived: (ev) => {
        void this.handlePayloadReceived(ev);
      },
      onFilePayloadReceived: (ev) => {
        for (const listener of this.filePayloadListeners) {
          listener(ev);
        }
      },
      onNetworkError: (ev) => this.handleNetworkError(ev),
    });
  }

  async refreshTrustedPeers(): Promise<void> {
    const peers = await UserRepository.getTrustedPeers();
    useConnectionStore.getState().setTrustedPeers(peers);
  }

  async start(profile: LocalProfile): Promise<void> {
    if (this.transitionInFlight) return;
    this.transitionInFlight = true;
    useDiscoveryStore.getState().setTransitioning(true);

    try {
      this.localProfile = profile;
      await this.refreshTrustedPeers();

      if (!this.initialized) {
        await this.transport.initialize(SERVICE_ID);
        this.initialized = true;
      }

      this.ensureSubscribed();

      const discovery = useDiscoveryStore.getState();
      discovery.setLastError(null);

      const endpointName = encodeEndpointName(profile);

      const advTask = discovery.isAdvertising
        ? Promise.resolve()
        : this.transport
            .startAdvertising(endpointName)
            .then(() => {
              useDiscoveryStore.getState().setAdvertising(true);
            })
            .catch((error: unknown) => {
              const msg =
                error instanceof Error
                  ? error.message
                  : "Failed to start advertising.";
              if (isAlreadyActiveError(msg, "advertising")) {
                useDiscoveryStore.getState().setAdvertising(true);
              } else {
                useDiscoveryStore.getState().setAdvertising(false);
                const friendly = toFriendlyNetworkError(msg);
                if (friendly) {
                  useDiscoveryStore.getState().setLastError(friendly);
                }
              }
            });

      const discTask = discovery.isDiscovering
        ? Promise.resolve()
        : this.transport
            .startDiscovery()
            .then(() => {
              useDiscoveryStore.getState().setDiscovering(true);
            })
            .catch((error: unknown) => {
              const msg =
                error instanceof Error
                  ? error.message
                  : "Failed to start discovery.";
              if (isAlreadyActiveError(msg, "discovery")) {
                useDiscoveryStore.getState().setDiscovering(true);
              } else {
                useDiscoveryStore.getState().setDiscovering(false);
                const friendly = toFriendlyNetworkError(msg);
                if (friendly) {
                  useDiscoveryStore.getState().setLastError(friendly);
                }
              }
            });

      await Promise.allSettled([advTask, discTask]);
    } finally {
      this.transitionInFlight = false;
      useDiscoveryStore.getState().setTransitioning(false);
    }
  }

  async stop(): Promise<void> {
    this.clearRediscoverTimer();
    this.clearDiscoveryRetryTimer();
    this.discoveryRetryCount = 0;
    if (this.transitionInFlight) return;
    this.transitionInFlight = true;
    useDiscoveryStore.getState().setTransitioning(true);

    try {
      this.clearAllTimeouts();
      await Promise.allSettled([
        this.transport.stopAdvertising(),
        this.transport.stopDiscovery(),
      ]);
      const discovery = useDiscoveryStore.getState();
      discovery.setAdvertising(false);
      discovery.setDiscovering(false);
    } finally {
      this.transitionInFlight = false;
      useDiscoveryStore.getState().setTransitioning(false);
    }
  }

  private async restartDiscovery(): Promise<void> {
    this.clearDiscoveryRetryTimer();
    try {
      await this.transport.stopDiscovery();
    } catch {
      // Ignore stop errors when already stopped
    }
    useDiscoveryStore.getState().setDiscovering(false);

    try {
      await this.transport.startDiscovery();
      useDiscoveryStore.getState().setDiscovering(true);
      this.discoveryRetryCount = 0;
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : "Failed to restart discovery.";
      if (isAlreadyActiveError(msg, "discovery")) {
        useDiscoveryStore.getState().setDiscovering(true);
        this.discoveryRetryCount = 0;
      } else if (
        this.discoveryRetryCount < NetworkingCoordinatorImpl.MAX_BACKOFF_RETRIES &&
        !this.userPaused
      ) {
        const delayMs =
          NetworkingCoordinatorImpl.BACKOFF_DELAYS_MS[
            this.discoveryRetryCount
          ] ?? 8_000;
        this.discoveryRetryCount += 1;
        this.discoveryRetryTimer = setTimeout(() => {
          this.discoveryRetryTimer = null;
          if (!this.userPaused && !this.transitionInFlight) {
            void this.restartDiscovery();
          }
        }, delayMs);
      } else {
        const friendly = toFriendlyNetworkError(msg);
        if (friendly) {
          useDiscoveryStore.getState().setLastError(friendly);
        }
      }
    }
  }

  async requestConnection(endpointId: string): Promise<void> {
    const profile = this.localProfile ?? useAppStore.getState().profile;
    if (!profile) {
      throw new Error("Local profile is not ready.");
    }
    this.localProfile = profile;

    if (useConnectionStore.getState().pendingIncoming[endpointId]) {
      await this.acceptIncoming(endpointId);
      return;
    }

    const now = Date.now();
    const lastAttempt = this.lastConnectAttemptAt.get(endpointId) ?? 0;
    if (now - lastAttempt < NetworkingCoordinatorImpl.CONNECT_THROTTLE_MS) {
      return;
    }
    this.lastConnectAttemptAt.set(endpointId, now);

    useConnectionStore.getState().addOutgoingRequest(endpointId);
    useDiscoveryStore.getState().setLastError(null);

    try {
      await this.transport.requestConnection(endpointId, encodeEndpointName(profile));
    } catch (error) {
      const connState = useConnectionStore.getState();
      connState.removeOutgoingRequest(endpointId);
      const msg = error instanceof Error ? error.message : "Connection request failed.";

      if (
        msg.includes("8003") ||
        msg.includes("STATUS_ALREADY_CONNECTED")
      ) {
        if (!connState.activeSessions[endpointId]) {
          const knownMeta = this.lastKnownNames.get(endpointId);
          connState.upsertActiveSession({
            endpointId,
            userId: null,
            displayName: knownMeta?.displayName ?? "Pulse Peer",
            avatarValue: knownMeta?.avatarValue ?? "🦊",
            handshakeComplete: false,
            keyMismatchWarning: false,
            connectedAt: Date.now(),
            supportedFeatures: [],
          });
        }
        void this.sendHello(endpointId, "HELLO");
        return;
      }

      if (
        msg.includes("8011") ||
        msg.includes("STATUS_ENDPOINT_UNKNOWN")
      ) {
        const discovery = useDiscoveryStore.getState();
        discovery.removeEndpointFromInRange(endpointId);
        discovery.removeStranger(endpointId);
        void this.restartDiscovery();
        throw new Error(
          "Peer's address changed. Refreshing nearby scan — tap Connect again in a moment."
        );
      }

      if (
        msg.includes("8009") ||
        msg.includes("STATUS_OUT_OF_ORDER") ||
        msg.includes("8012") ||
        msg.includes("STATUS_ENDPOINT_IO_ERROR")
      ) {
        try {
          await this.transport.disconnect(endpointId);
        } catch {
          // Ignore cleanup errors before retrying
        }

        for (
          let attempt = 0;
          attempt < NetworkingCoordinatorImpl.MAX_BACKOFF_RETRIES;
          attempt += 1
        ) {
          const delayMs =
            NetworkingCoordinatorImpl.BACKOFF_DELAYS_MS[attempt] ?? 4_000;
          await new Promise((resolve) => setTimeout(resolve, delayMs));
          useConnectionStore.getState().addOutgoingRequest(endpointId);
          try {
            await this.transport.requestConnection(
              endpointId,
              encodeEndpointName(profile)
            );
            this.lastConnectAttemptAt.set(endpointId, Date.now());
            return;
          } catch {
            useConnectionStore.getState().removeOutgoingRequest(endpointId);
          }
        }

        void this.restartDiscovery();
        throw new Error(
          "Connection is resetting. Please tap again in a moment."
        );
      }

      const friendly = toFriendlyNetworkError(msg);
      if (friendly) {
        useDiscoveryStore.getState().setLastError(friendly);
      }
      throw error;
    }
  }

  async acceptIncoming(endpointId: string): Promise<void> {
    this.clearRequestTimeout(endpointId);
    useConnectionStore.getState().removePendingIncoming(endpointId);

    try {
      await this.transport.acceptConnection(endpointId);
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Failed to accept connection.";
      const friendly = toFriendlyNetworkError(msg);
      if (friendly) {
        useDiscoveryStore.getState().setLastError(friendly);
      }
    }
  }

  async declineIncoming(endpointId: string): Promise<void> {
    this.clearRequestTimeout(endpointId);
    useConnectionStore.getState().removePendingIncoming(endpointId);

    try {
      await this.transport.rejectConnection(endpointId);
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Failed to decline connection.";
      const friendly = toFriendlyNetworkError(msg);
      if (friendly) {
        useDiscoveryStore.getState().setLastError(friendly);
      }
    }
  }

  async disconnectPeer(userId: string): Promise<void> {
    const endpointId = useConnectionStore.getState().userIdToEndpoint[userId];
    if (!endpointId) return;

    try {
      await this.transport.disconnect(endpointId);
    } finally {
      useConnectionStore.getState().removeActiveSession(endpointId);
      useDiscoveryStore.getState().removeEndpointFromInRange(endpointId);
      this.scheduleRediscovery(700);
    }
  }

  async forgetPeer(userId: string): Promise<void> {
    const profile = this.localProfile ?? useAppStore.getState().profile;
    const endpointId = useConnectionStore.getState().userIdToEndpoint[userId];
    const hasActiveSession = Boolean(
      endpointId && useConnectionStore.getState().activeSessions[endpointId]
    );

    if (profile && hasActiveSession) {
      const envelope = createEnvelope<PeerUnpairedPayload>({
        type: "PEER_UNPAIRED",
        senderId: profile.id,
        recipientId: userId,
        payload: { reason: "FORGOT_DEVICE" },
      });
      await this.sendEnvelopeToPeer(userId, envelope);
      await new Promise((resolve) => setTimeout(resolve, 150));
    }

    await this.disconnectPeer(userId);
    await GroupRepository.downgradePeerTrustSourceToGroupIntroduced(userId);
    await UserRepository.deletePeer(userId);
    useDiscoveryStore.getState().clearPeerInRange(userId);
    useChatStore.getState().clearPeerMessages(userId);
    await useChatStore.getState().refreshConversations();
    await this.refreshTrustedPeers();
    void this.restartDiscovery();
  }

  onApplicationEnvelope(listener: ApplicationEnvelopeListener): () => void {
    this.appListeners.add(listener);
    return () => {
      this.appListeners.delete(listener);
    };
  }

  onPeerSessionReady(listener: PeerSessionReadyListener): () => void {
    this.sessionReadyListeners.add(listener);
    return () => {
      this.sessionReadyListeners.delete(listener);
    };
  }

  onFilePayloadReceived(listener: FilePayloadListener): () => void {
    this.filePayloadListeners.add(listener);
    return () => {
      this.filePayloadListeners.delete(listener);
    };
  }

  async sendFileToPeer(
    peerUserId: string,
    filePath: string
  ): Promise<string | null> {
    const endpointId = useConnectionStore.getState().userIdToEndpoint[peerUserId];
    if (!endpointId) return null;

    const session = useConnectionStore.getState().activeSessions[endpointId];
    if (!session?.handshakeComplete) return null;

    try {
      return await this.transport.sendFile(endpointId, filePath);
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Failed to send file.";
      const friendly = toFriendlyNetworkError(msg);
      if (friendly) {
        useDiscoveryStore.getState().setLastError(friendly);
      }
      return null;
    }
  }

  async sendEnvelopeToPeer<T>(
    peerUserId: string,
    envelope: PulseEnvelope<T>
  ): Promise<boolean> {
    const endpointId = useConnectionStore.getState().userIdToEndpoint[peerUserId];
    if (!endpointId) return false;

    const session = useConnectionStore.getState().activeSessions[endpointId];
    if (!session?.handshakeComplete) return false;

    try {
      await this.transport.sendBytes(endpointId, serializeEnvelope(envelope));
      return true;
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Failed to send envelope.";
      const friendly = toFriendlyNetworkError(msg);
      if (friendly) {
        useDiscoveryStore.getState().setLastError(friendly);
      }
      return false;
    }
  }

  private async sendHello(
    endpointId: string,
    type: "HELLO" | "HELLO_ACK",
    recipientId = "unknown"
  ): Promise<void> {
    const profile = this.localProfile ?? useAppStore.getState().profile;
    if (!profile) return;

    const payload: HelloPayload = {
      displayName: profile.displayName,
      avatarType: profile.avatarType,
      avatarValue: profile.avatarValue,
      publicKey: profile.publicKey,
      supportedFeatures: SUPPORTED_FEATURES,
      maxPayloadSize: MAX_CONTROL_PAYLOAD_BYTES,
    };

    const envelope = createEnvelope({
      type,
      senderId: profile.id,
      recipientId,
      payload,
    });

    try {
      await this.transport.sendBytes(endpointId, serializeEnvelope(envelope));
    } catch (error) {
      const msg = error instanceof Error ? error.message : `Failed to send ${type}.`;
      const friendly = toFriendlyNetworkError(msg);
      if (friendly) {
        useDiscoveryStore.getState().setLastError(friendly);
      }
    }
  }

  private handleEndpointFound(ev: EndpointFoundEvent): void {
    const decoded = decodeEndpointName(ev.endpointName);
    this.lastKnownNames.set(ev.endpointId, {
      displayName: decoded.displayName,
      avatarValue: decoded.avatarValue,
    });

    const connState = useConnectionStore.getState();
    const matchedPeer = this.findTrustedPeerByHint(decoded.idHint);

    if (matchedPeer) {
      useDiscoveryStore.getState().setPeerInRange(matchedPeer.id, ev.endpointId);
      return;
    }

    if (connState.activeSessions[ev.endpointId]) {
      useDiscoveryStore.getState().removeStranger(ev.endpointId);
      return;
    }

    if (decoded.idHint) {
      void GroupRepository.findKnownGroupMemberByHint(decoded.idHint).then(
        (groupMember) => {
          if (!groupMember) return;
          useDiscoveryStore
            .getState()
            .setPeerInRange(groupMember.userId, ev.endpointId);
          this.enqueueGroupAutoConnect(ev.endpointId, groupMember.userId);
        }
      );
    }

    useDiscoveryStore.getState().upsertStranger({
      endpointId: ev.endpointId,
      displayName: decoded.displayName,
      avatarValue: decoded.avatarValue,
      idHint: decoded.idHint,
    });
  }

  private handleEndpointLost(ev: EndpointLostEvent): void {
    const discovery = useDiscoveryStore.getState();
    discovery.removeStranger(ev.endpointId);
    discovery.removeEndpointFromInRange(ev.endpointId);
  }

  private handleConnectionInitiated(ev: ConnectionInitiatedEvent): void {
    const decoded = decodeEndpointName(ev.endpointName);
    this.lastKnownNames.set(ev.endpointId, {
      displayName: decoded.displayName,
      avatarValue: decoded.avatarValue,
    });

    // Initiator auto-accepts immediately; only receiver sees Accept / Decline prompt.
    if (!ev.isIncomingConnection) {
      this.transport.acceptConnection(ev.endpointId).catch((error: unknown) => {
        const msg =
          error instanceof Error ? error.message : "Auto-accept failed.";
        const friendly = toFriendlyNetworkError(msg);
        if (friendly) {
          useDiscoveryStore.getState().setLastError(friendly);
        }
      });
      return;
    }

    const connState = useConnectionStore.getState();
    if (connState.pendingIncoming[ev.endpointId]) {
      return;
    }

    const matchedPeer = this.findTrustedPeerByHint(decoded.idHint);

    // Already trusted peers reconnect seamlessly; TOFU key verification still runs on HELLO/HELLO_ACK.
    if (matchedPeer) {
      this.transport.acceptConnection(ev.endpointId).catch((error: unknown) => {
        const msg =
          error instanceof Error ? error.message : "Trusted auto-accept failed.";
        const friendly = toFriendlyNetworkError(msg);
        if (friendly) {
          useDiscoveryStore.getState().setLastError(friendly);
        }
      });
      return;
    }

    if (decoded.idHint) {
      void GroupRepository.findKnownGroupMemberByHint(decoded.idHint).then(
        (groupMember) => {
          if (groupMember) {
            this.transport.acceptConnection(ev.endpointId).catch((error: unknown) => {
              const msg =
                error instanceof Error ? error.message : "Group auto-accept failed.";
              const friendly = toFriendlyNetworkError(msg);
              if (friendly) {
                useDiscoveryStore.getState().setLastError(friendly);
              }
            });
            return;
          }
          this.promptIncomingConnection(ev, decoded);
        }
      );
      return;
    }

    this.promptIncomingConnection(ev, decoded);
  }

  private promptIncomingConnection(
    ev: ConnectionInitiatedEvent,
    decoded: ReturnType<typeof decodeEndpointName>
  ): void {
    const connState = useConnectionStore.getState();
    if (connState.pendingIncoming[ev.endpointId]) {
      return;
    }

    connState.addPendingIncoming({
      endpointId: ev.endpointId,
      endpointName: ev.endpointName,
      displayName: decoded.displayName,
      avatarValue: decoded.avatarValue,
      authenticationDigits: ev.authenticationDigits,
      receivedAt: Date.now(),
      matchedUserId: null,
    });

    useNotificationStore.getState().notify({
      title: `Connection request`,
      body: `${decoded.displayName} wants to connect`,
      avatarEmoji: decoded.avatarValue ?? "🦊",
      route: "/alerts",
      actionLabel: "View",
    });

    this.clearRequestTimeout(ev.endpointId);
    const timer = setTimeout(() => {
      if (useConnectionStore.getState().pendingIncoming[ev.endpointId]) {
        void this.declineIncoming(ev.endpointId);
      }
    }, INCOMING_REQUEST_TIMEOUT_MS);
    this.pendingTimeouts.set(ev.endpointId, timer);
  }

  private handleConnectionResult(ev: ConnectionResultEvent): void {
    this.clearRequestTimeout(ev.endpointId);
    const connState = useConnectionStore.getState();
    const wasOutgoing = Boolean(
      connState.outgoingRequestEndpointIds[ev.endpointId] ||
        connState.outgoingRequestEndpointId === ev.endpointId
    );
    connState.removePendingIncoming(ev.endpointId);

    if (wasOutgoing) {
      connState.removeOutgoingRequest(ev.endpointId);
    }

    if (ev.status !== "CONNECTED") {
      if (ev.status === "REJECTED" && wasOutgoing) {
        useDiscoveryStore
          .getState()
          .setLastError("Connection request was declined.");
      }
      return;
    }

    const knownMeta = this.lastKnownNames.get(ev.endpointId);
    useDiscoveryStore.getState().removeStranger(ev.endpointId);

    connState.upsertActiveSession({
      endpointId: ev.endpointId,
      userId: null,
      displayName: knownMeta?.displayName ?? "Pulse Peer",
      avatarValue: knownMeta?.avatarValue ?? "🦊",
      handshakeComplete: false,
      keyMismatchWarning: false,
      connectedAt: Date.now(),
      supportedFeatures: [],
    });

    void this.sendHello(ev.endpointId, "HELLO");
  }

  private async handlePayloadReceived(ev: PayloadReceivedEvent): Promise<void> {
    const parsed = parseEnvelope(ev.data);
    if (!parsed.ok) {
      return;
    }

    const { envelope } = parsed;

    if (envelope.type === "PEER_UNPAIRED") {
      const unpairedResult = peerUnpairedPayloadSchema.safeParse(
        envelope.payload
      );
      if (!unpairedResult.success) {
        return;
      }

      const connState = useConnectionStore.getState();
      const sessionName = connState.activeSessions[ev.endpointId]?.displayName;
      const trustedName = connState.trustedPeers.find(
        (p) => p.id === envelope.senderId
      )?.displayName;
      const peerName = sessionName ?? trustedName ?? "Peer";

      await UserRepository.revokePeerTrust(envelope.senderId);
      await this.disconnectPeer(envelope.senderId);
      await this.refreshTrustedPeers();
      useDiscoveryStore
        .getState()
        .setLastError(`${peerName} unpaired from this device.`);
      return;
    }

    if (envelope.type === "HELLO" || envelope.type === "HELLO_ACK") {
      const helloResult = helloPayloadSchema.safeParse(envelope.payload);
      if (!helloResult.success) {
        return;
      }

      const payload = helloResult.data;
      const now = Date.now();
      const connState = useConnectionStore.getState();
      const existingPeer = connState.trustedPeers.find(
        (p) => p.id === envelope.senderId
      );

      let keyMismatchWarning = Boolean(
        existingPeer?.publicKey && existingPeer.publicKey !== payload.publicKey
      );

      if (existingPeer) {
        await UserRepository.upsertPeer({
          id: envelope.senderId,
          displayName: payload.displayName,
          avatarType: payload.avatarType,
          avatarValue: payload.avatarValue,
          publicKey: payload.publicKey,
          isTrusted: true,
          lastSeenAt: now,
          createdAt: existingPeer.createdAt,
          updatedAt: now,
        });
      } else {
        const sharedGroups = await GroupRepository.getSharedActiveGroupsWithPeer(
          envelope.senderId
        );
        if (sharedGroups.length > 0) {
          // Group-introduced peer: keep isolated from 1-to-1 users table,
          // and verify their key against every shared group's stored public key.
          for (const g of sharedGroups) {
            const member = await GroupRepository.getMember(
              g.id,
              envelope.senderId
            );
            if (member && member.publicKey !== payload.publicKey) {
              keyMismatchWarning = true;
              await GroupRepository.setMemberKeyMismatchWarning(
                g.id,
                envelope.senderId,
                true
              );
            }
          }
        } else {
          await UserRepository.upsertPeer({
            id: envelope.senderId,
            displayName: payload.displayName,
            avatarType: payload.avatarType,
            avatarValue: payload.avatarValue,
            publicKey: payload.publicKey,
            isTrusted: true,
            lastSeenAt: now,
            createdAt: now,
            updatedAt: now,
          });
        }
      }

      const currentSession = useConnectionStore.getState().activeSessions[ev.endpointId];
      useConnectionStore.getState().upsertActiveSession({
        endpointId: ev.endpointId,
        userId: envelope.senderId,
        displayName: payload.displayName,
        avatarValue: payload.avatarValue ?? "🦊",
        handshakeComplete: true,
        keyMismatchWarning,
        connectedAt: currentSession?.connectedAt ?? now,
        supportedFeatures: payload.supportedFeatures,
      });

      await this.refreshTrustedPeers();

      if (envelope.type === "HELLO") {
        await this.sendHello(ev.endpointId, "HELLO_ACK", envelope.senderId);
      }

      for (const listener of this.sessionReadyListeners) {
        listener(envelope.senderId, ev.endpointId);
      }
      return;
    }

    for (const listener of this.appListeners) {
      listener(ev.endpointId, envelope);
    }
  }

  private handleDisconnected(ev: DisconnectedEvent): void {
    this.clearRequestTimeout(ev.endpointId);
    const connState = useConnectionStore.getState();
    connState.removePendingIncoming(ev.endpointId);
    connState.removeOutgoingRequest(ev.endpointId);
    connState.removeActiveSession(ev.endpointId);
    const discovery = useDiscoveryStore.getState();
    discovery.removeEndpointFromInRange(ev.endpointId);
    discovery.removeStranger(ev.endpointId);
    this.scheduleRediscovery(700);
  }

  private handleNetworkError(ev: NetworkErrorEvent): void {
    if (
      ev.message.includes("8007") ||
      ev.message.includes("STATUS_RADIO_ERROR")
    ) {
      // Refresh actual hardware radio state instead of showing a false toast on
      // transient Play Services 8007 glitches; index.tsx shows the yellow banner
      // if Bluetooth or Wi-Fi is genuinely turned off.
      void useAppStore.getState().refreshReadiness();
      return;
    }

    const friendly = toFriendlyNetworkError(ev.message);
    if (friendly) {
      useDiscoveryStore.getState().setLastError(friendly);
    }
  }
}

export const NetworkingCoordinator = new NetworkingCoordinatorImpl();
