import { create } from "zustand";

const TYPING_TTL_MS = 4500;

const directTimers = new Map<string, ReturnType<typeof setTimeout>>();
const groupTimers = new Map<string, ReturnType<typeof setTimeout>>();

interface TypingStoreState {
  directTyping: Record<string, boolean>;
  groupTyping: Record<string, Record<string, boolean>>;
  setDirectTyping: (peerId: string, isTyping: boolean) => void;
  setGroupTyping: (groupId: string, senderId: string, isTyping: boolean) => void;
  clearPeer: (peerId: string) => void;
}

/**
 * Ephemeral in-memory typing indicator state with automatic TTL expiry so stale
 * indicators disappear automatically if a peer walks out of range mid-sentence.
 */
export const useTypingStore = create<TypingStoreState>((set) => ({
  directTyping: {},
  groupTyping: {},

  setDirectTyping: (peerId, isTyping) => {
    const existing = directTimers.get(peerId);
    if (existing) {
      clearTimeout(existing);
      directTimers.delete(peerId);
    }

    if (!isTyping) {
      set((state) => {
        if (!state.directTyping[peerId]) return state;
        const next = { ...state.directTyping };
        delete next[peerId];
        return { directTyping: next };
      });
      return;
    }

    set((state) => {
      if (state.directTyping[peerId]) return state;
      return { directTyping: { ...state.directTyping, [peerId]: true } };
    });

    const timer = setTimeout(() => {
      directTimers.delete(peerId);
      set((state) => {
        if (!state.directTyping[peerId]) return state;
        const next = { ...state.directTyping };
        delete next[peerId];
        return { directTyping: next };
      });
    }, TYPING_TTL_MS);
    directTimers.set(peerId, timer);
  },

  setGroupTyping: (groupId, senderId, isTyping) => {
    const key = `${groupId}:${senderId}`;
    const existing = groupTimers.get(key);
    if (existing) {
      clearTimeout(existing);
      groupTimers.delete(key);
    }

    if (!isTyping) {
      set((state) => {
        const groupMap = state.groupTyping[groupId];
        if (!groupMap || !groupMap[senderId]) return state;
        const nextGroup = { ...groupMap };
        delete nextGroup[senderId];
        const nextAll = { ...state.groupTyping };
        if (Object.keys(nextGroup).length === 0) {
          delete nextAll[groupId];
        } else {
          nextAll[groupId] = nextGroup;
        }
        return { groupTyping: nextAll };
      });
      return;
    }

    set((state) => {
      const groupMap = state.groupTyping[groupId];
      if (groupMap && groupMap[senderId]) return state;
      return {
        groupTyping: {
          ...state.groupTyping,
          [groupId]: { ...(groupMap ?? {}), [senderId]: true },
        },
      };
    });

    const timer = setTimeout(() => {
      groupTimers.delete(key);
      set((state) => {
        const groupMap = state.groupTyping[groupId];
        if (!groupMap || !groupMap[senderId]) return state;
        const nextGroup = { ...groupMap };
        delete nextGroup[senderId];
        const nextAll = { ...state.groupTyping };
        if (Object.keys(nextGroup).length === 0) {
          delete nextAll[groupId];
        } else {
          nextAll[groupId] = nextGroup;
        }
        return { groupTyping: nextAll };
      });
    }, TYPING_TTL_MS);
    groupTimers.set(key, timer);
  },

  clearPeer: (peerId) => {
    const directTimer = directTimers.get(peerId);
    if (directTimer) {
      clearTimeout(directTimer);
      directTimers.delete(peerId);
    }

    for (const [key, timer] of groupTimers.entries()) {
      if (key.endsWith(`:${peerId}`)) {
        clearTimeout(timer);
        groupTimers.delete(key);
      }
    }

    set((state) => {
      let changed = false;
      const nextDirect = { ...state.directTyping };
      if (nextDirect[peerId]) {
        delete nextDirect[peerId];
        changed = true;
      }

      const nextGroup = { ...state.groupTyping };
      for (const [groupId, map] of Object.entries(nextGroup)) {
        if (map[peerId]) {
          const updated = { ...map };
          delete updated[peerId];
          if (Object.keys(updated).length === 0) {
            delete nextGroup[groupId];
          } else {
            nextGroup[groupId] = updated;
          }
          changed = true;
        }
      }

      if (!changed) return state;
      return { directTyping: nextDirect, groupTyping: nextGroup };
    });
  },
}));
