import { create } from "zustand";
import { GroupFileRepository } from "@/core/database/repositories/GroupFileRepository";
import { GroupRepository } from "@/core/database/repositories/GroupRepository";
import type {
  GroupFileAssetRecord,
  GroupMemberRecord,
  GroupMessageRecord,
  GroupReceiptSummary,
  GroupRecord,
  GroupSummary,
} from "@/core/types/models";

interface GroupStoreState {
  groups: GroupSummary[];
  pendingInvites: GroupRecord[];
  membersByGroup: Record<string, GroupMemberRecord[]>;
  messagesByGroup: Record<string, GroupMessageRecord[]>;
  receiptSummaryByGroup: Record<string, Record<string, GroupReceiptSummary>>;
  assetsByGroup: Record<string, Record<string, GroupFileAssetRecord>>;
  speedByFileId: Record<string, number>;
  activeGroupId: string | null;
  unreadGroupTotal: number;

  setActiveGroupId: (groupId: string | null) => void;
  refreshGroups: () => Promise<void>;
  refreshPendingInvites: () => Promise<void>;
  loadGroupDetail: (groupId: string) => Promise<void>;
  updateFileSpeed: (fileId: string, bytesPerSec: number) => void;
  refreshAll: () => Promise<void>;
  clearGroup: (groupId: string) => void;
}

export const useGroupStore = create<GroupStoreState>((set, get) => ({
  groups: [],
  pendingInvites: [],
  membersByGroup: {},
  messagesByGroup: {},
  receiptSummaryByGroup: {},
  assetsByGroup: {},
  speedByFileId: {},
  activeGroupId: null,
  unreadGroupTotal: 0,

  setActiveGroupId: (activeGroupId) => set({ activeGroupId }),

  refreshGroups: async () => {
    const groups = await GroupRepository.getGroupSummaries();
    const unreadGroupTotal = groups.reduce((acc, s) => acc + s.unreadCount, 0);
    set({ groups, unreadGroupTotal });
  },

  refreshPendingInvites: async () => {
    const pendingInvites = await GroupRepository.getPendingInvites();
    set({ pendingInvites });
  },

  loadGroupDetail: async (groupId) => {
    const [members, messages, receiptSummaries, assets] = await Promise.all([
      GroupRepository.getMembers(groupId),
      GroupRepository.getGroupMessages(groupId),
      GroupRepository.getReceiptSummariesForGroup(groupId),
      GroupFileRepository.getAssetsByGroup(groupId),
    ]);

    const assetMap: Record<string, GroupFileAssetRecord> = {};
    for (const a of assets) {
      assetMap[a.fileId] = a;
    }

    set((state) => ({
      membersByGroup: {
        ...state.membersByGroup,
        [groupId]: members,
      },
      messagesByGroup: {
        ...state.messagesByGroup,
        [groupId]: messages,
      },
      receiptSummaryByGroup: {
        ...state.receiptSummaryByGroup,
        [groupId]: receiptSummaries,
      },
      assetsByGroup: {
        ...state.assetsByGroup,
        [groupId]: assetMap,
      },
    }));
  },

  updateFileSpeed: (fileId, bytesPerSec) =>
    set((state) => ({
      speedByFileId: {
        ...state.speedByFileId,
        [fileId]: bytesPerSec,
      },
    })),

  refreshAll: async () => {
    await Promise.all([get().refreshGroups(), get().refreshPendingInvites()]);
    const activeGroupId = get().activeGroupId;
    if (activeGroupId) {
      await get().loadGroupDetail(activeGroupId);
    }
  },

  clearGroup: (groupId) =>
    set((state) => {
      const nextMembers = { ...state.membersByGroup };
      const nextMessages = { ...state.messagesByGroup };
      const nextReceipts = { ...state.receiptSummaryByGroup };
      const nextAssets = { ...state.assetsByGroup };
      delete nextMembers[groupId];
      delete nextMessages[groupId];
      delete nextReceipts[groupId];
      delete nextAssets[groupId];
      return {
        membersByGroup: nextMembers,
        messagesByGroup: nextMessages,
        receiptSummaryByGroup: nextReceipts,
        assetsByGroup: nextAssets,
        activeGroupId:
          state.activeGroupId === groupId ? null : state.activeGroupId,
      };
    }),
}));
