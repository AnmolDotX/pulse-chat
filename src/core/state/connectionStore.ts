import { create } from "zustand";
import type { PeerUser } from "@/core/types/models";

export interface IncomingConnectionRequest {
  endpointId: string;
  endpointName: string;
  displayName: string;
  avatarValue: string;
  authenticationDigits: string;
  receivedAt: number;
  matchedUserId: string | null;
}

export interface ActiveSession {
  endpointId: string;
  userId: string | null;
  displayName: string;
  avatarValue: string;
  publicKey?: string;
  handshakeComplete: boolean;
  keyMismatchWarning: boolean;
  connectedAt: number;
  supportedFeatures: string[];
}

export interface IncomingPairRequest {
  peerUserId: string;
  endpointId: string;
  displayName: string;
  avatarType: "emoji" | "image";
  avatarValue: string;
  publicKey: string;
  sharedGroupId: string | null;
  sharedGroupName: string | null;
  keyMismatchWarning: boolean;
  receivedAt: number;
}

export interface OutgoingPairRequest {
  peerUserId: string;
  displayName: string;
  sentAt: number;
  status: "connecting" | "pending";
}

interface ConnectionStoreState {
  trustedPeers: PeerUser[];
  pendingIncoming: Record<string, IncomingConnectionRequest>;
  pendingPairRequests: Record<string, IncomingPairRequest>;
  outgoingPairRequests: Record<string, OutgoingPairRequest>;
  pairDeclinedCooldowns: Record<string, number>;
  manualDisconnectUntil: Record<string, number>;
  outgoingRequestEndpointId: string | null;
  outgoingRequestEndpointIds: Record<string, true>;
  activeSessions: Record<string, ActiveSession>;
  endpointToUserId: Record<string, string>;
  userIdToEndpoint: Record<string, string>;

  setTrustedPeers: (peers: PeerUser[]) => void;
  addPendingIncoming: (request: IncomingConnectionRequest) => void;
  removePendingIncoming: (endpointId: string) => void;
  addPendingPairRequest: (request: IncomingPairRequest) => void;
  removePendingPairRequest: (peerUserId: string) => void;
  setOutgoingPairRequest: (request: OutgoingPairRequest) => void;
  removeOutgoingPairRequest: (peerUserId: string) => void;
  setPairDeclinedCooldown: (peerUserId: string, until: number) => void;
  clearPairDeclinedCooldown: (peerUserId: string) => void;
  setManualDisconnectUntil: (peerUserId: string, until: number) => void;
  clearManualDisconnectUntil: (peerUserId: string) => void;
  setOutgoingRequestEndpointId: (endpointId: string | null) => void;
  addOutgoingRequest: (endpointId: string) => void;
  removeOutgoingRequest: (endpointId: string) => void;
  upsertActiveSession: (session: ActiveSession) => void;
  removeActiveSession: (endpointId: string) => void;
  resetConnections: () => void;
}

export const useConnectionStore = create<ConnectionStoreState>((set) => ({
  trustedPeers: [],
  pendingIncoming: {},
  pendingPairRequests: {},
  outgoingPairRequests: {},
  pairDeclinedCooldowns: {},
  manualDisconnectUntil: {},
  outgoingRequestEndpointId: null,
  outgoingRequestEndpointIds: {},
  activeSessions: {},
  endpointToUserId: {},
  userIdToEndpoint: {},

  setTrustedPeers: (trustedPeers) => set({ trustedPeers }),

  addPendingIncoming: (request) =>
    set((state) => ({
      pendingIncoming: {
        ...state.pendingIncoming,
        [request.endpointId]: request,
      },
    })),

  removePendingIncoming: (endpointId) =>
    set((state) => {
      if (!state.pendingIncoming[endpointId]) return state;
      const next = { ...state.pendingIncoming };
      delete next[endpointId];
      return { pendingIncoming: next };
    }),

  addPendingPairRequest: (request) =>
    set((state) => ({
      pendingPairRequests: {
        ...state.pendingPairRequests,
        [request.peerUserId]: request,
      },
    })),

  removePendingPairRequest: (peerUserId) =>
    set((state) => {
      if (!state.pendingPairRequests[peerUserId]) return state;
      const next = { ...state.pendingPairRequests };
      delete next[peerUserId];
      return { pendingPairRequests: next };
    }),

  setOutgoingPairRequest: (request) =>
    set((state) => ({
      outgoingPairRequests: {
        ...state.outgoingPairRequests,
        [request.peerUserId]: request,
      },
    })),

  removeOutgoingPairRequest: (peerUserId) =>
    set((state) => {
      if (!state.outgoingPairRequests[peerUserId]) return state;
      const next = { ...state.outgoingPairRequests };
      delete next[peerUserId];
      return { outgoingPairRequests: next };
    }),

  setPairDeclinedCooldown: (peerUserId, until) =>
    set((state) => ({
      pairDeclinedCooldowns: {
        ...state.pairDeclinedCooldowns,
        [peerUserId]: until,
      },
    })),

  clearPairDeclinedCooldown: (peerUserId) =>
    set((state) => {
      if (!state.pairDeclinedCooldowns[peerUserId]) return state;
      const next = { ...state.pairDeclinedCooldowns };
      delete next[peerUserId];
      return { pairDeclinedCooldowns: next };
    }),

  setManualDisconnectUntil: (peerUserId, until) =>
    set((state) => ({
      manualDisconnectUntil: {
        ...state.manualDisconnectUntil,
        [peerUserId]: until,
      },
    })),

  clearManualDisconnectUntil: (peerUserId) =>
    set((state) => {
      if (!state.manualDisconnectUntil[peerUserId]) return state;
      const next = { ...state.manualDisconnectUntil };
      delete next[peerUserId];
      return { manualDisconnectUntil: next };
    }),

  setOutgoingRequestEndpointId: (outgoingRequestEndpointId) =>
    set((state) => {
      if (outgoingRequestEndpointId) {
        return {
          outgoingRequestEndpointId,
          outgoingRequestEndpointIds: {
            ...state.outgoingRequestEndpointIds,
            [outgoingRequestEndpointId]: true,
          },
        };
      }
      return {
        outgoingRequestEndpointId: null,
        outgoingRequestEndpointIds: {},
      };
    }),

  addOutgoingRequest: (endpointId) =>
    set((state) => ({
      outgoingRequestEndpointId: endpointId,
      outgoingRequestEndpointIds: {
        ...state.outgoingRequestEndpointIds,
        [endpointId]: true,
      },
    })),

  removeOutgoingRequest: (endpointId) =>
    set((state) => {
      if (!state.outgoingRequestEndpointIds[endpointId]) {
        return state.outgoingRequestEndpointId === endpointId
          ? { outgoingRequestEndpointId: null }
          : state;
      }
      const next = { ...state.outgoingRequestEndpointIds };
      delete next[endpointId];
      const remaining = Object.keys(next);
      return {
        outgoingRequestEndpointIds: next,
        outgoingRequestEndpointId:
          state.outgoingRequestEndpointId === endpointId
            ? remaining[remaining.length - 1] ?? null
            : state.outgoingRequestEndpointId,
      };
    }),

  upsertActiveSession: (session) =>
    set((state) => {
      const nextEndpointToUser = { ...state.endpointToUserId };
      const nextUserToEndpoint = { ...state.userIdToEndpoint };

      if (session.userId) {
        nextEndpointToUser[session.endpointId] = session.userId;
        nextUserToEndpoint[session.userId] = session.endpointId;
      }

      return {
        activeSessions: {
          ...state.activeSessions,
          [session.endpointId]: session,
        },
        endpointToUserId: nextEndpointToUser,
        userIdToEndpoint: nextUserToEndpoint,
      };
    }),

  removeActiveSession: (endpointId) =>
    set((state) => {
      const existing = state.activeSessions[endpointId];
      const nextSessions = { ...state.activeSessions };
      delete nextSessions[endpointId];

      const nextEndpointToUser = { ...state.endpointToUserId };
      const userId = existing?.userId ?? nextEndpointToUser[endpointId];
      delete nextEndpointToUser[endpointId];

      const nextUserToEndpoint = { ...state.userIdToEndpoint };
      if (userId && nextUserToEndpoint[userId] === endpointId) {
        delete nextUserToEndpoint[userId];
      }

      return {
        activeSessions: nextSessions,
        endpointToUserId: nextEndpointToUser,
        userIdToEndpoint: nextUserToEndpoint,
      };
    }),

  resetConnections: () =>
    set({
      pendingIncoming: {},
      pendingPairRequests: {},
      outgoingPairRequests: {},
      pairDeclinedCooldowns: {},
      manualDisconnectUntil: {},
      outgoingRequestEndpointId: null,
      outgoingRequestEndpointIds: {},
      activeSessions: {},
      endpointToUserId: {},
      userIdToEndpoint: {},
    }),
}));
