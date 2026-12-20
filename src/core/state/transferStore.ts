import { create } from "zustand";
import { FileRepository } from "@/core/database/repositories/FileRepository";
import type { FileRecord } from "@/core/types/models";

export interface IncomingFileOffer {
  fileId: string;
  senderId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  checksumSha256: string;
  chunkSize: number;
  totalChunks: number;
  messageId?: string;
  senderSequence?: number;
  receivedAt: number;
}

interface TransferStoreState {
  files: FileRecord[];
  incomingOffers: Record<string, IncomingFileOffer>;
  speedBytesPerSec: Record<string, number>;
  activeCount: number;

  refreshTransfers: () => Promise<void>;
  upsertIncomingOffer: (offer: IncomingFileOffer) => void;
  removeIncomingOffer: (fileId: string) => void;
  updateSpeed: (fileId: string, bytesPerSec: number) => void;
  clearSpeed: (fileId: string) => void;
}

/**
 * Lightweight reactive projection hydrated from SQLite FileRepository.
 */
export const useTransferStore = create<TransferStoreState>((set) => ({
  files: [],
  incomingOffers: {},
  speedBytesPerSec: {},
  activeCount: 0,

  refreshTransfers: async () => {
    const files = await FileRepository.getAllFiles();
    const activeCount = files.filter(
      (f) =>
        f.transferStatus === "QUEUED" ||
        f.transferStatus === "TRANSFERRING" ||
        f.transferStatus === "PAUSED"
    ).length;
    set({ files, activeCount });
  },

  upsertIncomingOffer: (offer) =>
    set((state) => ({
      incomingOffers: {
        ...state.incomingOffers,
        [offer.fileId]: offer,
      },
    })),

  removeIncomingOffer: (fileId) =>
    set((state) => {
      if (!state.incomingOffers[fileId]) return state;
      const next = { ...state.incomingOffers };
      delete next[fileId];
      return { incomingOffers: next };
    }),

  updateSpeed: (fileId, bytesPerSec) =>
    set((state) => ({
      speedBytesPerSec: {
        ...state.speedBytesPerSec,
        [fileId]: bytesPerSec,
      },
    })),

  clearSpeed: (fileId) =>
    set((state) => {
      if (state.speedBytesPerSec[fileId] === undefined) return state;
      const next = { ...state.speedBytesPerSec };
      delete next[fileId];
      return { speedBytesPerSec: next };
    }),
}));
