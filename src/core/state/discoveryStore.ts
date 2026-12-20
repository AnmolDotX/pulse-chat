import { create } from "zustand";

export interface NearbyStranger {
  endpointId: string;
  displayName: string;
  avatarValue: string;
  idHint: string | null;
  discoveredAt: number;
  lastSeenAt: number;
  angle: number;
  radiusFactor: number;
}

interface DiscoveryStoreState {
  isAdvertising: boolean;
  isDiscovering: boolean;
  isTransitioning: boolean;
  lastError: string | null;
  nearbyStrangers: Record<string, NearbyStranger>;
  /** Maps trusted peer userId -> currently discoverable Nearby endpointId */
  inRangePeerEndpoints: Record<string, string>;

  setAdvertising: (value: boolean) => void;
  setDiscovering: (value: boolean) => void;
  setTransitioning: (value: boolean) => void;
  setLastError: (message: string | null) => void;
  upsertStranger: (params: {
    endpointId: string;
    displayName: string;
    avatarValue: string;
    idHint: string | null;
  }) => void;
  removeStranger: (endpointId: string) => void;
  setPeerInRange: (userId: string, endpointId: string) => void;
  removeEndpointFromInRange: (endpointId: string) => void;
  clearPeerInRange: (userId: string) => void;
  resetDiscovery: () => void;
}

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function angularDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % (Math.PI * 2);
  return diff > Math.PI ? Math.PI * 2 - diff : diff;
}

export function computeStableRadarPosition(
  endpointId: string,
  existing: NearbyStranger[]
): { angle: number; radiusFactor: number } {
  const hash = hashString(endpointId);
  let angle = ((hash % 360) / 360) * Math.PI * 2;
  const radiusFactor = 0.42 + ((hash >>> 9) % 100) / 100 * 0.42;

  for (let attempt = 0; attempt < 12; attempt++) {
    const tooClose = existing.some(
      (peer) =>
        angularDistance(peer.angle, angle) < 0.45 &&
        Math.abs(peer.radiusFactor - radiusFactor) < 0.22
    );
    if (!tooClose) break;
    angle = (angle + 0.55) % (Math.PI * 2);
  }

  return { angle, radiusFactor };
}

export const useDiscoveryStore = create<DiscoveryStoreState>((set) => ({
  isAdvertising: false,
  isDiscovering: false,
  isTransitioning: false,
  lastError: null,
  nearbyStrangers: {},
  inRangePeerEndpoints: {},

  setAdvertising: (isAdvertising) => set({ isAdvertising }),
  setDiscovering: (isDiscovering) => set({ isDiscovering }),
  setTransitioning: (isTransitioning) => set({ isTransitioning }),
  setLastError: (lastError) => set({ lastError }),

  upsertStranger: ({ endpointId, displayName, avatarValue, idHint }) =>
    set((state) => {
      const now = Date.now();
      const existing = state.nearbyStrangers[endpointId];
      if (existing) {
        return {
          nearbyStrangers: {
            ...state.nearbyStrangers,
            [endpointId]: {
              ...existing,
              displayName,
              avatarValue,
              idHint,
              lastSeenAt: now,
            },
          },
        };
      }

      const position = computeStableRadarPosition(
        endpointId,
        Object.values(state.nearbyStrangers)
      );

      return {
        nearbyStrangers: {
          ...state.nearbyStrangers,
          [endpointId]: {
            endpointId,
            displayName,
            avatarValue,
            idHint,
            discoveredAt: now,
            lastSeenAt: now,
            angle: position.angle,
            radiusFactor: position.radiusFactor,
          },
        },
      };
    }),

  removeStranger: (endpointId) =>
    set((state) => {
      if (!state.nearbyStrangers[endpointId]) return state;
      const next = { ...state.nearbyStrangers };
      delete next[endpointId];
      return { nearbyStrangers: next };
    }),

  setPeerInRange: (userId, endpointId) =>
    set((state) => {
      const nextStrangers = state.nearbyStrangers[endpointId]
        ? { ...state.nearbyStrangers }
        : state.nearbyStrangers;
      if (nextStrangers !== state.nearbyStrangers) {
        delete nextStrangers[endpointId];
      }
      return {
        nearbyStrangers: nextStrangers,
        inRangePeerEndpoints: {
          ...state.inRangePeerEndpoints,
          [userId]: endpointId,
        },
      };
    }),

  removeEndpointFromInRange: (endpointId) =>
    set((state) => {
      let changed = false;
      const next: Record<string, string> = {};
      for (const [userId, epId] of Object.entries(state.inRangePeerEndpoints)) {
        if (epId === endpointId) {
          changed = true;
        } else {
          next[userId] = epId;
        }
      }
      return changed ? { inRangePeerEndpoints: next } : state;
    }),

  clearPeerInRange: (userId) =>
    set((state) => {
      if (!state.inRangePeerEndpoints[userId]) return state;
      const next = { ...state.inRangePeerEndpoints };
      delete next[userId];
      return { inRangePeerEndpoints: next };
    }),

  resetDiscovery: () =>
    set({
      isAdvertising: false,
      isDiscovering: false,
      isTransitioning: false,
      lastError: null,
      nearbyStrangers: {},
      inRangePeerEndpoints: {},
    }),
}));
