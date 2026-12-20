import { create } from "zustand";
import {
  MessageRepository,
  type ConversationSummary,
} from "@/core/database/repositories/MessageRepository";
import { useAppStore } from "@/core/state/appStore";
import type { MessageRecord } from "@/core/types/models";

interface ChatStoreState {
  conversations: ConversationSummary[];
  messagesByPeer: Record<string, MessageRecord[]>;
  activePeerId: string | null;
  unreadTotal: number;

  refreshConversations: () => Promise<void>;
  loadMessagesForPeer: (peerId: string) => Promise<void>;
  clearPeerMessages: (peerId: string) => void;
  setActivePeerId: (peerId: string | null) => void;
}

/**
 * Lightweight reactive projection hydrated strictly from SQLite MessageRepository.
 * SQLite remains the single source of truth for all durable messages.
 */
export const useChatStore = create<ChatStoreState>((set) => ({
  conversations: [],
  messagesByPeer: {},
  activePeerId: null,
  unreadTotal: 0,

  refreshConversations: async () => {
    const selfId = useAppStore.getState().profile?.id;
    if (!selfId) return;

    const conversations = await MessageRepository.getConversationSummaries(selfId);
    const unreadTotal = conversations.reduce(
      (sum, item) => sum + item.unreadCount,
      0
    );

    set({ conversations, unreadTotal });
  },

  loadMessagesForPeer: async (peerId: string) => {
    const selfId = useAppStore.getState().profile?.id;
    if (!selfId) return;

    const conversationId = MessageRepository.getConversationId(selfId, peerId);
    const messages = await MessageRepository.getConversationMessages(
      conversationId,
      200,
      0
    );

    set((state) => ({
      messagesByPeer: {
        ...state.messagesByPeer,
        [peerId]: messages,
      },
    }));
  },

  clearPeerMessages: (peerId: string) =>
    set((state) => {
      if (!state.messagesByPeer[peerId]) return state;
      const next = { ...state.messagesByPeer };
      delete next[peerId];
      return {
        messagesByPeer: next,
        activePeerId: state.activePeerId === peerId ? null : state.activePeerId,
      };
    }),

  setActivePeerId: (activePeerId) => set({ activePeerId }),
}));
