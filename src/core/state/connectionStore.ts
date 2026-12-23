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
  handshakeComplete: boolean;
  keyMismatchWarning: boolean;
  connectedAt: number;
  supportedFeatures: string[];
}

interface ConnectionStoreState {
  trustedPeers: PeerUser[];
  pendingIncoming: Record<string, IncomingConnectionRequest>;
  outgoingRequestEndpointId: string | null;
  outgoingRequestEndpointIds: Record<string, true>;
  activeSessions: Record<string, ActiveSession>;
  endpointToUserId: Record<string, string>;
  userIdToEndpoint: Record<string, string>;

  setTrustedPeers: (peers: PeerUser[]) => void;
  addPendingIncoming: (request: IncomingConnectionRequest) => void;
  removePendingIncoming: (endpointId: string) => void;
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
      outgoingRequestEndpointId: null,
      outgoingRequestEndpointIds: {},
      activeSessions: {},
      endpointToUserId: {},
      userIdToEndpoint: {},
    }),
}));
