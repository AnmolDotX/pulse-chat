import { AppState } from "react-native";
import { GroupRepository } from "@/core/database/repositories/GroupRepository";
import { UserRepository } from "@/core/database/repositories/UserRepository";
import { HapticsManager } from "@/core/haptics/HapticsManager";
import { useAppStore } from "@/core/state/appStore";
import { useChatStore } from "@/core/state/chatStore";
import { useConnectionStore } from "@/core/state/connectionStore";
import { useDiscoveryStore } from "@/core/state/discoveryStore";
import { useGroupStore } from "@/core/state/groupStore";
import { useNotificationStore } from "@/core/state/notificationStore";
import { useTransferStore } from "@/core/state/transferStore";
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
  pairAcceptPayloadSchema,
  pairCancelPayloadSchema,
  pairDeclinePayloadSchema,
  pairRequestPayloadSchema,
  parseEnvelope,
  peerUnpairedPayloadSchema,
  serializeEnvelope,
  type HelloPayload,
  type PairAcceptPayload,
  type PairCancelPayload,
  type PairDeclinePayload,
  type PairRequestPayload,
  type PeerUnpairedPayload,
  type PeerUnpairedScope,
  type PulseEnvelope,
} from "./protocol/envelope";
import { NearbyTransport } from "./transport/NearbyTransport";
import type { P2PTransport } from "./transport/P2PTransport";

export const SERVICE_ID = "com.zarasana.pulsechat";
const DISCOVERY_TIMEOUT_MS = 20_000;
const INCOMING_REQUEST_TIMEOUT_MS = 45_000;
const PAIR_REQUEST_TIMEOUT_MS = 45_000;
const PAIR_DECLINE_COOLDOWN_MS = 30_000;
const MANUAL_DISCONNECT_PAUSE_MS = 5 * 60_000;
const REMOTE_DISCONNECT_BACKOFF_MS = 30_000;
const SUPPORTED_FEATURES = [
  "MESSAGING",
  "FILE_TRANSFER",
  "READ_RECEIPTS",
  "SYNC",
  "GROUP_CHAT_V1",
  "PAIR_OVER_GROUP_V1",
];

export type SendPairRequestResult =
  | "sent"
  | "connecting"
  | "auto_accepted"
  | "key_mismatch"
  | "cooldown"
  | "unsupported"
  | "offline";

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
  private lastKnownNames = new Map<
    string,
    { displayName: string; avatarValue: string; idHint?: string | null }
  >();
  private appListeners = new Set<ApplicationEnvelopeListener>();
  private sessionReadyListeners = new Set<PeerSessionReadyListener>();
  private peerPairedListeners = new Set<PeerSessionReadyListener>();
  private filePayloadListeners = new Set<FilePayloadListener>();
  private outgoingPairTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private incomingPairTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private pairCooldownTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private pendingPairAfterConnect = new Map<
    string,
    {
      sharedGroupId?: string;
      sharedGroupName?: string;
      ignoreKeyMismatch?: boolean;
    }
  >();
  private remoteDisconnectBackoff = new Map<string, number>();
  private recentDeclinesByPeer = new Map<string, number>();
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
  private discoveryTimeoutTimer: ReturnType<typeof setTimeout> | null = null;

  private clearDiscoveryTimeout(): void {
    if (this.discoveryTimeoutTimer) {
      clearTimeout(this.discoveryTimeoutTimer);
      this.discoveryTimeoutTimer = null;
    }
  }

  private scheduleDiscoveryTimeout(): void {
    this.clearDiscoveryTimeout();
    this.discoveryTimeoutTimer = setTimeout(() => {
      this.discoveryTimeoutTimer = null;
      void this.pauseDiscoveryScan();
    }, DISCOVERY_TIMEOUT_MS);
  }

  async pauseDiscoveryScan(): Promise<void> {
    this.clearDiscoveryTimeout();
    this.clearDiscoveryRetryTimer();
    try {
      await this.transport.stopDiscovery();
    } catch {
      // Ignore stop errors when discovery is already stopped
    }
    useDiscoveryStore.getState().setDiscovering(false);
  }

  async triggerDiscoveryScan(profile: LocalProfile): Promise<void> {
    this.userPaused = false;
    await this.start(profile);
    if (useDiscoveryStore.getState().isDiscovering) {
      this.scheduleDiscoveryTimeout();
    }
  }

  private enqueueGroupAutoConnect(endpointId: string, peerUserId: string): void {
    const selfId = (this.localProfile ?? useAppStore.getState().profile)?.id;
    if (!selfId || selfId >= peerUserId) return;

    const now = Date.now();
    const connState = useConnectionStore.getState();
    const manualUntil = connState.manualDisconnectUntil[peerUserId] ?? 0;
    if (manualUntil > now) return;

    const remoteBackoffUntil = this.remoteDisconnectBackoff.get(peerUserId) ?? 0;
    if (remoteBackoffUntil > now) return;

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
    for (const timer of this.outgoingPairTimers.values()) {
      clearTimeout(timer);
    }
    this.outgoingPairTimers.clear();
    for (const timer of this.incomingPairTimers.values()) {
      clearTimeout(timer);
    }
    this.incomingPairTimers.clear();
    for (const timer of this.pairCooldownTimers.values()) {
      clearTimeout(timer);
    }
    this.pairCooldownTimers.clear();
    this.pendingPairAfterConnect.clear();
  }

  private clearOutgoingPairTimer(peerUserId: string): void {
    const timer = this.outgoingPairTimers.get(peerUserId);
    if (timer) {
      clearTimeout(timer);
      this.outgoingPairTimers.delete(peerUserId);
    }
  }

  private clearIncomingPairTimer(peerUserId: string): void {
    const timer = this.incomingPairTimers.get(peerUserId);
    if (timer) {
      clearTimeout(timer);
      this.incomingPairTimers.delete(peerUserId);
    }
  }

  private clearPairStateForPeer(peerUserId: string): void {
    this.clearOutgoingPairTimer(peerUserId);
    this.clearIncomingPairTimer(peerUserId);
    this.pendingPairAfterConnect.delete(peerUserId);
    const connState = useConnectionStore.getState();
    connState.removeOutgoingPairRequest(peerUserId);
    connState.removePendingPairRequest(peerUserId);
  }

  private async refreshLoadedSharedGroups(peerUserId: string): Promise<void> {
    const groupState = useGroupStore.getState();
    const loadedGroupIds = Object.keys(groupState.membersByGroup);
    if (loadedGroupIds.length === 0) return;

    const toReload = loadedGroupIds.filter((groupId) =>
      groupState.membersByGroup[groupId]?.some((m) => m.userId === peerUserId)
    );
    await Promise.allSettled(
      toReload.map((groupId) => groupState.loadGroupDetail(groupId))
    );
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
      if (useDiscoveryStore.getState().isDiscovering) {
        this.scheduleDiscoveryTimeout();
      }
    } finally {
      this.transitionInFlight = false;
      useDiscoveryStore.getState().setTransitioning(false);
    }
  }

  async stop(): Promise<void> {
    this.clearRediscoverTimer();
    this.clearDiscoveryRetryTimer();
    this.clearDiscoveryTimeout();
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
      this.scheduleDiscoveryTimeout();
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : "Failed to restart discovery.";
      if (isAlreadyActiveError(msg, "discovery")) {
        useDiscoveryStore.getState().setDiscovering(true);
        this.discoveryRetryCount = 0;
        this.scheduleDiscoveryTimeout();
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

    // Explicit reconnect clears any manual disconnect pause for this peer.
    const inRangeEntries = Object.entries(
      useDiscoveryStore.getState().inRangePeerEndpoints
    );
    const matchedInRange = inRangeEntries.find(
      ([, epId]) => epId === endpointId
    );
    if (matchedInRange) {
      const [peerUserId] = matchedInRange;
      useConnectionStore.getState().clearManualDisconnectUntil(peerUserId);
      this.remoteDisconnectBackoff.delete(peerUserId);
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
      HapticsManager.success();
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
      HapticsManager.light();
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Failed to decline connection.";
      const friendly = toFriendlyNetworkError(msg);
      if (friendly) {
        useDiscoveryStore.getState().setLastError(friendly);
      }
    }
  }

  async disconnectPeer(
    userId: string,
    options?: { manual?: boolean }
  ): Promise<void> {
    const isManual = options?.manual ?? true;
    if (isManual) {
      HapticsManager.warning();
      useConnectionStore
        .getState()
        .setManualDisconnectUntil(
          userId,
          Date.now() + MANUAL_DISCONNECT_PAUSE_MS
        );
    }
    this.clearPairStateForPeer(userId);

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

  async forgetPeer(
    userId: string,
    scope: PeerUnpairedScope = "DIRECT_ONLY"
  ): Promise<void> {
    HapticsManager.warning();
    const profile = this.localProfile ?? useAppStore.getState().profile;
    const sharedGroups = await GroupRepository.getSharedActiveGroupsWithPeer(
      userId
    );
    const effectiveScope: PeerUnpairedScope =
      sharedGroups.length === 0 ? "ALL" : scope;

    // When leaving shared groups too, flush GROUP_MEMBER_LEAVE tombstones while link is still up.
    if (effectiveScope === "ALL" && sharedGroups.length > 0) {
      const { GroupMessagingService } = await import(
        "@/core/sync/GroupMessagingService"
      );
      for (const group of sharedGroups) {
        try {
          await GroupMessagingService.leaveGroup(group.id);
        } catch {
          // Continue leaving remaining shared groups cleanly.
        }
      }
    }

    const endpointId = useConnectionStore.getState().userIdToEndpoint[userId];
    const hasActiveSession = Boolean(
      endpointId && useConnectionStore.getState().activeSessions[endpointId]
    );

    if (profile && hasActiveSession) {
      const envelope = createEnvelope<PeerUnpairedPayload>({
        type: "PEER_UNPAIRED",
        senderId: profile.id,
        recipientId: userId,
        payload: { reason: "FORGOT_DEVICE", scope: effectiveScope },
      });
      await this.sendEnvelopeToPeer(userId, envelope);
      if (effectiveScope === "ALL") {
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    }

    this.clearPairStateForPeer(userId);

    if (effectiveScope === "ALL") {
      await this.disconnectPeer(userId, { manual: false });
      useDiscoveryStore.getState().clearPeerInRange(userId);
    }

    await GroupRepository.downgradePeerTrustSourceToGroupIntroduced(userId);
    await UserRepository.deletePeer(userId);
    useChatStore.getState().clearPeerMessages(userId);
    await useChatStore.getState().refreshConversations();
    void useTransferStore.getState().refreshTransfers();
    await this.refreshTrustedPeers();
    await this.refreshLoadedSharedGroups(userId);

    if (effectiveScope === "ALL") {
      void this.restartDiscovery();
    }
  }

  private async commitMutualPairTrust(params: {
    userId: string;
    displayName: string;
    avatarType: "emoji" | "image";
    avatarValue: string | null;
    publicKey: string;
    clearMismatch?: boolean;
  }): Promise<void> {
    const now = Date.now();
    await UserRepository.upsertPeer({
      id: params.userId,
      displayName: params.displayName,
      avatarType: params.avatarType,
      avatarValue: params.avatarValue ?? "🦊",
      publicKey: params.publicKey,
      isTrusted: true,
      lastSeenAt: now,
      createdAt: now,
      updatedAt: now,
    });
    await GroupRepository.upgradePeerTrustSourceToDirectTofu(params.userId);
    if (params.clearMismatch) {
      await GroupRepository.clearMemberKeyMismatchWarningForPeer(params.userId);
      const connState = useConnectionStore.getState();
      const epId = connState.userIdToEndpoint[params.userId];
      const session = epId ? connState.activeSessions[epId] : undefined;
      if (session) {
        connState.upsertActiveSession({
          ...session,
          publicKey: params.publicKey,
          keyMismatchWarning: false,
        });
      }
    }

    await this.refreshTrustedPeers();
    await this.refreshLoadedSharedGroups(params.userId);

    const endpointId =
      useConnectionStore.getState().userIdToEndpoint[params.userId];
    if (endpointId) {
      for (const listener of this.peerPairedListeners) {
        listener(params.userId, endpointId);
      }
    }
  }

  private async hasKeyMismatchForPeer(
    peerUserId: string,
    presentedPublicKey?: string
  ): Promise<boolean> {
    const connState = useConnectionStore.getState();
    const epId = connState.userIdToEndpoint[peerUserId];
    const session = epId ? connState.activeSessions[epId] : undefined;
    if (session?.keyMismatchWarning) return true;
    if (
      presentedPublicKey &&
      session?.publicKey &&
      session.publicKey !== presentedPublicKey
    ) {
      return true;
    }

    const sharedGroups = await GroupRepository.getSharedActiveGroupsWithPeer(
      peerUserId
    );
    for (const g of sharedGroups) {
      const member = await GroupRepository.getMember(g.id, peerUserId);
      if (!member) continue;
      if (member.keyMismatchWarning) return true;
      const compareKey = presentedPublicKey ?? session?.publicKey;
      if (compareKey && member.publicKey !== compareKey) {
        return true;
      }
    }
    return false;
  }

  async sendPairRequest(
    peerUserId: string,
    options?: {
      sharedGroupId?: string;
      sharedGroupName?: string;
      ignoreKeyMismatch?: boolean;
    }
  ): Promise<SendPairRequestResult> {
    const profile = this.localProfile ?? useAppStore.getState().profile;
    if (!profile) return "offline";

    const connState = useConnectionStore.getState();
    if (connState.trustedPeers.some((p) => p.id === peerUserId && p.isTrusted)) {
      return "auto_accepted";
    }

    const cooldownUntil = connState.pairDeclinedCooldowns[peerUserId] ?? 0;
    if (cooldownUntil > Date.now()) {
      return "cooldown";
    }

    // Glare check: if peer already sent us an incoming request, accept it immediately.
    const existingIncoming = connState.pendingPairRequests[peerUserId];
    if (existingIncoming) {
      if (existingIncoming.keyMismatchWarning && !options?.ignoreKeyMismatch) {
        return "key_mismatch";
      }
      const accepted = await this.acceptPairRequest(peerUserId, {
        ignoreKeyMismatch: options?.ignoreKeyMismatch,
      });
      return accepted ? "auto_accepted" : "offline";
    }

    const endpointId = connState.userIdToEndpoint[peerUserId];
    const session = endpointId ? connState.activeSessions[endpointId] : undefined;

    // If not currently linked, attempt to bring up the group Nearby link if in range.
    if (!endpointId || !session?.handshakeComplete) {
      const inRangeEndpointId =
        useDiscoveryStore.getState().inRangePeerEndpoints[peerUserId];
      if (!inRangeEndpointId) {
        return "offline";
      }

      const sharedGroups = await GroupRepository.getSharedActiveGroupsWithPeer(
        peerUserId
      );
      let fallbackName = "Peer";
      for (const g of sharedGroups) {
        const m = await GroupRepository.getMember(g.id, peerUserId);
        if (m?.displayName) {
          fallbackName = m.displayName;
          break;
        }
      }

      this.pendingPairAfterConnect.set(peerUserId, {
        sharedGroupId: options?.sharedGroupId ?? sharedGroups[0]?.id,
        sharedGroupName: options?.sharedGroupName ?? sharedGroups[0]?.name,
        ignoreKeyMismatch: options?.ignoreKeyMismatch,
      });
      connState.setOutgoingPairRequest({
        peerUserId,
        displayName: fallbackName,
        sentAt: Date.now(),
        status: "connecting",
      });
      try {
        await this.requestConnection(inRangeEndpointId);
      } catch {
        this.pendingPairAfterConnect.delete(peerUserId);
        useConnectionStore.getState().removeOutgoingPairRequest(peerUserId);
        return "offline";
      }
      return "connecting";
    }

    if (!this.peerSupportsFeature(peerUserId, "PAIR_OVER_GROUP_V1")) {
      return "unsupported";
    }

    const mismatch = await this.hasKeyMismatchForPeer(peerUserId);
    if (mismatch && !options?.ignoreKeyMismatch) {
      return "key_mismatch";
    }

    let sharedGroupId = options?.sharedGroupId;
    let sharedGroupName = options?.sharedGroupName;
    if (!sharedGroupName) {
      const sharedGroups = await GroupRepository.getSharedActiveGroupsWithPeer(
        peerUserId
      );
      sharedGroupId = sharedGroupId ?? sharedGroups[0]?.id;
      sharedGroupName = sharedGroups[0]?.name;
    }

    const payload: PairRequestPayload = {
      displayName: profile.displayName,
      avatarType: profile.avatarType,
      avatarValue: profile.avatarValue,
      publicKey: profile.publicKey,
      ...(sharedGroupId ? { sharedGroupId } : {}),
      ...(sharedGroupName ? { sharedGroupName } : {}),
    };

    const envelope = createEnvelope({
      type: "PAIR_REQUEST",
      senderId: profile.id,
      recipientId: peerUserId,
      payload,
    });

    const sent = await this.sendEnvelopeToPeer(peerUserId, envelope);
    if (!sent) {
      return "offline";
    }

    const peerName = session.displayName;
    useConnectionStore.getState().setOutgoingPairRequest({
      peerUserId,
      displayName: peerName,
      sentAt: Date.now(),
      status: "pending",
    });

    this.clearOutgoingPairTimer(peerUserId);
    const timer = setTimeout(() => {
      this.outgoingPairTimers.delete(peerUserId);
      const pending =
        useConnectionStore.getState().outgoingPairRequests[peerUserId];
      if (!pending) return;
      useConnectionStore.getState().removeOutgoingPairRequest(peerUserId);
      useNotificationStore.getState().notify({
        title: "No response",
        body: `${pending.displayName} didn't respond`,
      });
    }, PAIR_REQUEST_TIMEOUT_MS);
    this.outgoingPairTimers.set(peerUserId, timer);

    return "sent";
  }

  async cancelPairRequest(peerUserId: string): Promise<void> {
    const profile = this.localProfile ?? useAppStore.getState().profile;
    this.clearOutgoingPairTimer(peerUserId);
    this.pendingPairAfterConnect.delete(peerUserId);
    useConnectionStore.getState().removeOutgoingPairRequest(peerUserId);

    if (!profile) return;
    const envelope = createEnvelope<PairCancelPayload>({
      type: "PAIR_CANCEL",
      senderId: profile.id,
      recipientId: peerUserId,
      payload: { reason: "CANCELLED" },
    });
    await this.sendEnvelopeToPeer(peerUserId, envelope);
  }

  async acceptPairRequest(
    peerUserId: string,
    options?: { ignoreKeyMismatch?: boolean }
  ): Promise<boolean> {
    const profile = this.localProfile ?? useAppStore.getState().profile;
    const connState = useConnectionStore.getState();
    const req = connState.pendingPairRequests[peerUserId];
    if (!profile || !req) return false;

    if (req.keyMismatchWarning && !options?.ignoreKeyMismatch) {
      return false;
    }

    this.clearIncomingPairTimer(peerUserId);

    const payload: PairAcceptPayload = {
      displayName: profile.displayName,
      avatarType: profile.avatarType,
      avatarValue: profile.avatarValue,
      publicKey: profile.publicKey,
    };
    const envelope = createEnvelope({
      type: "PAIR_ACCEPT",
      senderId: profile.id,
      recipientId: peerUserId,
      payload,
    });

    const sent = await this.sendEnvelopeToPeer(peerUserId, envelope);
    if (!sent) {
      connState.removePendingPairRequest(peerUserId);
      useNotificationStore.getState().notify({
        title: `${req.displayName} went offline`,
        body: "Pair request expired",
        avatarEmoji: req.avatarValue,
      });
      return false;
    }

    this.clearOutgoingPairTimer(peerUserId);
    connState.removePendingPairRequest(peerUserId);
    connState.removeOutgoingPairRequest(peerUserId);

    await this.commitMutualPairTrust({
      userId: peerUserId,
      displayName: req.displayName,
      avatarType: req.avatarType,
      avatarValue: req.avatarValue,
      publicKey: req.publicKey,
      clearMismatch: Boolean(options?.ignoreKeyMismatch),
    });

    return true;
  }

  async declinePairRequest(
    peerUserId: string,
    reason: PairDeclinePayload["reason"] = "DECLINED"
  ): Promise<void> {
    const profile = this.localProfile ?? useAppStore.getState().profile;
    this.clearIncomingPairTimer(peerUserId);
    useConnectionStore.getState().removePendingPairRequest(peerUserId);

    if (reason === "DECLINED") {
      this.recentDeclinesByPeer.set(
        peerUserId,
        Date.now() + PAIR_DECLINE_COOLDOWN_MS
      );
    }

    if (!profile) return;
    const envelope = createEnvelope<PairDeclinePayload>({
      type: "PAIR_DECLINE",
      senderId: profile.id,
      recipientId: peerUserId,
      payload: { reason },
    });
    await this.sendEnvelopeToPeer(peerUserId, envelope);
  }

  onPeerPaired(listener: PeerSessionReadyListener): () => void {
    this.peerPairedListeners.add(listener);
    return () => {
      this.peerPairedListeners.delete(listener);
    };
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

    let isFreshPair = false;
    if (type === "HELLO") {
      const idHint = this.lastKnownNames.get(endpointId)?.idHint;
      const trustedMatch =
        recipientId !== "unknown"
          ? useConnectionStore
              .getState()
              .trustedPeers.find((p) => p.id === recipientId && p.isTrusted)
          : idHint
            ? this.findTrustedPeerByHint(idHint)
            : undefined;
      const hasSharedGroup =
        recipientId !== "unknown"
          ? (await GroupRepository.getSharedActiveGroupsWithPeer(recipientId))
              .length > 0
          : idHint
            ? Boolean(await GroupRepository.findKnownGroupMemberByHint(idHint))
            : false;
      isFreshPair = !trustedMatch && !hasSharedGroup;
    }

    const payload: HelloPayload = {
      displayName: profile.displayName,
      avatarType: profile.avatarType,
      avatarValue: profile.avatarValue,
      publicKey: profile.publicKey,
      supportedFeatures: SUPPORTED_FEATURES,
      maxPayloadSize: MAX_CONTROL_PAYLOAD_BYTES,
      isFreshPair,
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
      idHint: decoded.idHint,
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
      idHint: decoded.idHint,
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
      const activeSession = connState.activeSessions[ev.endpointId];
      const trustedPeer = connState.trustedPeers.find(
        (p) => p.id === envelope.senderId
      );
      const peerName =
        activeSession?.displayName ?? trustedPeer?.displayName ?? "Peer";
      const avatarEmoji =
        activeSession?.avatarValue ?? trustedPeer?.avatarValue ?? "🦊";
      const sharedGroups = await GroupRepository.getSharedActiveGroupsWithPeer(
        envelope.senderId
      );

      await GroupRepository.downgradePeerTrustSourceToGroupIntroduced(
        envelope.senderId
      );
      await UserRepository.deletePeer(envelope.senderId);
      this.clearPairStateForPeer(envelope.senderId);
      useChatStore.getState().clearPeerMessages(envelope.senderId);
      await useChatStore.getState().refreshConversations();
      void useTransferStore.getState().refreshTransfers();
      await this.refreshTrustedPeers();
      await this.refreshLoadedSharedGroups(envelope.senderId);

      const keepGroupLink =
        unpairedResult.data.scope === "DIRECT_ONLY" && sharedGroups.length > 0;

      if (keepGroupLink) {
        const groupNote =
          sharedGroups.length === 1
            ? `Still connected in ${sharedGroups[0].name}`
            : `Still connected in ${sharedGroups.length} shared groups`;
        useNotificationStore.getState().notify({
          title: `${peerName} ended 1-to-1 pairing`,
          body: groupNote,
          avatarEmoji,
        });
      } else {
        await this.disconnectPeer(envelope.senderId, { manual: false });
        useDiscoveryStore.getState().clearPeerInRange(envelope.senderId);
        void this.restartDiscovery();
        useNotificationStore.getState().notify({
          title: `${peerName} unpaired`,
          body: "Chat cleared and disconnected",
          avatarEmoji,
        });
      }
      return;
    }

    if (envelope.type === "PAIR_REQUEST") {
      const parsedReq = pairRequestPayloadSchema.safeParse(envelope.payload);
      if (!parsedReq.success) return;

      const payload = parsedReq.data;
      const senderId = envelope.senderId;
      const profile = this.localProfile ?? useAppStore.getState().profile;
      if (!profile) return;

      const connState = useConnectionStore.getState();
      // Already paired 1-to-1: reply idempotently so remote stays in sync.
      if (connState.trustedPeers.some((p) => p.id === senderId && p.isTrusted)) {
        const ack = createEnvelope<PairAcceptPayload>({
          type: "PAIR_ACCEPT",
          senderId: profile.id,
          recipientId: senderId,
          payload: {
            displayName: profile.displayName,
            avatarType: profile.avatarType,
            avatarValue: profile.avatarValue,
            publicKey: profile.publicKey,
          },
        });
        await this.sendEnvelopeToPeer(senderId, ack);
        return;
      }

      // Anti-spam rate limit after recent decline.
      const declinedUntil = this.recentDeclinesByPeer.get(senderId) ?? 0;
      if (declinedUntil > Date.now()) {
        const declineEnv = createEnvelope<PairDeclinePayload>({
          type: "PAIR_DECLINE",
          senderId: profile.id,
          recipientId: senderId,
          payload: { reason: "DECLINED" },
        });
        await this.sendEnvelopeToPeer(senderId, declineEnv);
        return;
      }

      const keyMismatchWarning = await this.hasKeyMismatchForPeer(
        senderId,
        payload.publicKey
      );

      // Simultaneous glare resolution: both sides tapped Pair and keys match -> auto-accept!
      const outgoing = connState.outgoingPairRequests[senderId];
      if (outgoing && !keyMismatchWarning) {
        this.clearOutgoingPairTimer(senderId);
        this.clearIncomingPairTimer(senderId);
        connState.removeOutgoingPairRequest(senderId);
        connState.removePendingPairRequest(senderId);

        const acceptEnv = createEnvelope<PairAcceptPayload>({
          type: "PAIR_ACCEPT",
          senderId: profile.id,
          recipientId: senderId,
          payload: {
            displayName: profile.displayName,
            avatarType: profile.avatarType,
            avatarValue: profile.avatarValue,
            publicKey: profile.publicKey,
          },
        });
        await this.sendEnvelopeToPeer(senderId, acceptEnv);
        await this.commitMutualPairTrust({
          userId: senderId,
          displayName: payload.displayName,
          avatarType: payload.avatarType,
          avatarValue: payload.avatarValue,
          publicKey: payload.publicKey,
        });
        useNotificationStore.getState().notify({
          title: `Paired with ${payload.displayName}`,
          body: "1-to-1 chat ready",
          avatarEmoji: payload.avatarValue ?? "🦊",
          route: `/chat/${senderId}`,
          actionLabel: "Chat",
        });
        return;
      }

      const sharedGroups = await GroupRepository.getSharedActiveGroupsWithPeer(
        senderId
      );
      const resolvedGroup =
        (payload.sharedGroupId
          ? sharedGroups.find((g) => g.id === payload.sharedGroupId)
          : undefined) ?? sharedGroups[0];
      const sharedGroupName =
        resolvedGroup?.name ?? payload.sharedGroupName ?? null;
      const sharedGroupId = resolvedGroup?.id ?? payload.sharedGroupId ?? null;

      connState.addPendingPairRequest({
        peerUserId: senderId,
        endpointId: ev.endpointId,
        displayName: payload.displayName,
        avatarType: payload.avatarType,
        avatarValue: payload.avatarValue ?? "🦊",
        publicKey: payload.publicKey,
        sharedGroupId,
        sharedGroupName,
        keyMismatchWarning,
        receivedAt: Date.now(),
      });

      useNotificationStore.getState().notify({
        title: "1-to-1 pair request",
        body: sharedGroupName
          ? `${payload.displayName} · via ${sharedGroupName}`
          : `${payload.displayName} wants to pair 1-to-1`,
        avatarEmoji: payload.avatarValue ?? "🦊",
        route: "/alerts",
        actionLabel: "View",
      });

      this.clearIncomingPairTimer(senderId);
      const timer = setTimeout(() => {
        this.incomingPairTimers.delete(senderId);
        if (useConnectionStore.getState().pendingPairRequests[senderId]) {
          void this.declinePairRequest(senderId, "TIMEOUT");
        }
      }, PAIR_REQUEST_TIMEOUT_MS);
      this.incomingPairTimers.set(senderId, timer);
      return;
    }

    if (envelope.type === "PAIR_ACCEPT") {
      const parsedAccept = pairAcceptPayloadSchema.safeParse(envelope.payload);
      if (!parsedAccept.success) return;

      const payload = parsedAccept.data;
      const senderId = envelope.senderId;
      const connState = useConnectionStore.getState();
      const alreadyTrusted = connState.trustedPeers.some(
        (p) => p.id === senderId && p.isTrusted
      );
      const hadOutgoing = Boolean(connState.outgoingPairRequests[senderId]);

      if (!hadOutgoing && !alreadyTrusted) {
        // Sender cancelled or timed out before Accept arrived; roll back remote symmetrically.
        const profile = this.localProfile ?? useAppStore.getState().profile;
        if (profile) {
          const rollback = createEnvelope<PeerUnpairedPayload>({
            type: "PEER_UNPAIRED",
            senderId: profile.id,
            recipientId: senderId,
            payload: { reason: "FORGOT_DEVICE", scope: "DIRECT_ONLY" },
          });
          await this.sendEnvelopeToPeer(senderId, rollback);
        }
        return;
      }

      this.clearOutgoingPairTimer(senderId);
      this.clearIncomingPairTimer(senderId);
      connState.removeOutgoingPairRequest(senderId);
      connState.removePendingPairRequest(senderId);

      if (!alreadyTrusted) {
        await this.commitMutualPairTrust({
          userId: senderId,
          displayName: payload.displayName,
          avatarType: payload.avatarType,
          avatarValue: payload.avatarValue,
          publicKey: payload.publicKey,
          clearMismatch: true,
        });
        useNotificationStore.getState().notify({
          title: `Paired with ${payload.displayName}`,
          body: "1-to-1 chat ready",
          avatarEmoji: payload.avatarValue ?? "🦊",
          route: `/chat/${senderId}`,
          actionLabel: "Chat",
        });
      }
      return;
    }

    if (envelope.type === "PAIR_DECLINE") {
      const parsedDecline = pairDeclinePayloadSchema.safeParse(
        envelope.payload
      );
      if (!parsedDecline.success) return;

      const senderId = envelope.senderId;
      const connState = useConnectionStore.getState();
      const outgoing = connState.outgoingPairRequests[senderId];
      this.clearOutgoingPairTimer(senderId);
      connState.removeOutgoingPairRequest(senderId);
      if (!outgoing) return;

      const { reason } = parsedDecline.data;
      if (reason === "DECLINED") {
        const until = Date.now() + PAIR_DECLINE_COOLDOWN_MS;
        connState.setPairDeclinedCooldown(senderId, until);
        const existingCooldownTimer = this.pairCooldownTimers.get(senderId);
        if (existingCooldownTimer) clearTimeout(existingCooldownTimer);
        const cooldownTimer = setTimeout(() => {
          this.pairCooldownTimers.delete(senderId);
          useConnectionStore.getState().clearPairDeclinedCooldown(senderId);
        }, PAIR_DECLINE_COOLDOWN_MS);
        this.pairCooldownTimers.set(senderId, cooldownTimer);

        useNotificationStore.getState().notify({
          title: "Request declined",
          body: `${outgoing.displayName} declined 1-to-1 pairing`,
        });
      } else if (reason === "TIMEOUT") {
        useNotificationStore.getState().notify({
          title: "No response",
          body: `${outgoing.displayName} didn't respond`,
        });
      } else {
        useNotificationStore.getState().notify({
          title: "Key mismatch",
          body: `${outgoing.displayName} declined due to key change`,
        });
      }
      return;
    }

    if (envelope.type === "PAIR_CANCEL") {
      const parsedCancel = pairCancelPayloadSchema.safeParse(envelope.payload);
      if (!parsedCancel.success) return;

      this.clearIncomingPairTimer(envelope.senderId);
      useConnectionStore.getState().removePendingPairRequest(envelope.senderId);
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

      if (
        envelope.type === "HELLO" &&
        payload.isFreshPair &&
        existingPeer?.isTrusted
      ) {
        // Remote peer forgot us while we were offline — symmetrically wipe stale state so their next attempt prompts Accept/Decline.
        await GroupRepository.downgradePeerTrustSourceToGroupIntroduced(
          envelope.senderId
        );
        await UserRepository.deletePeer(envelope.senderId);
        this.clearPairStateForPeer(envelope.senderId);
        useChatStore.getState().clearPeerMessages(envelope.senderId);
        await useChatStore.getState().refreshConversations();
        void useTransferStore.getState().refreshTransfers();
        await this.refreshTrustedPeers();
        await this.disconnectPeer(envelope.senderId, { manual: false });
        useDiscoveryStore.getState().clearPeerInRange(envelope.senderId);
        void this.restartDiscovery();
        return;
      }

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
      const wasHandshakeComplete = Boolean(currentSession?.handshakeComplete);
      useConnectionStore.getState().upsertActiveSession({
        endpointId: ev.endpointId,
        userId: envelope.senderId,
        displayName: payload.displayName,
        avatarValue: payload.avatarValue ?? "🦊",
        publicKey: payload.publicKey,
        handshakeComplete: true,
        keyMismatchWarning,
        connectedAt: currentSession?.connectedAt ?? now,
        supportedFeatures: payload.supportedFeatures,
      });

      await this.refreshTrustedPeers();

      if (envelope.type === "HELLO") {
        await this.sendHello(ev.endpointId, "HELLO_ACK", envelope.senderId);
      }

      if (!wasHandshakeComplete) {
        HapticsManager.success();
        for (const listener of this.sessionReadyListeners) {
          listener(envelope.senderId, ev.endpointId);
        }
      }

      const deferredPair = this.pendingPairAfterConnect.get(envelope.senderId);
      if (deferredPair) {
        this.pendingPairAfterConnect.delete(envelope.senderId);
        void this.sendPairRequest(envelope.senderId, deferredPair);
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
    const disconnectedUserId =
      connState.activeSessions[ev.endpointId]?.userId ??
      connState.endpointToUserId[ev.endpointId];

    if (disconnectedUserId) {
      const manualUntil = connState.manualDisconnectUntil[disconnectedUserId] ?? 0;
      if (manualUntil <= Date.now()) {
        this.remoteDisconnectBackoff.set(
          disconnectedUserId,
          Date.now() + REMOTE_DISCONNECT_BACKOFF_MS
        );
      }

      const outgoingPair = connState.outgoingPairRequests[disconnectedUserId];
      if (outgoingPair) {
        this.clearOutgoingPairTimer(disconnectedUserId);
        this.pendingPairAfterConnect.delete(disconnectedUserId);
        connState.removeOutgoingPairRequest(disconnectedUserId);
        useNotificationStore.getState().notify({
          title: `${outgoingPair.displayName} went offline`,
          body: "Pair request cancelled",
        });
      }

      if (connState.pendingPairRequests[disconnectedUserId]) {
        this.clearIncomingPairTimer(disconnectedUserId);
        connState.removePendingPairRequest(disconnectedUserId);
      }
    }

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
