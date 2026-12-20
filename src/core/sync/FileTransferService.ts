import * as Crypto from "expo-crypto";
import NativePulseApisModule from "../../../modules/native-pulse-apis/src/NativePulseApisModule";
import type { FilePayloadReceivedEvent } from "../../../modules/native-pulse-apis/src/NativePulseApis.types";
import { FileRepository } from "@/core/database/repositories/FileRepository";
import { MessageRepository } from "@/core/database/repositories/MessageRepository";
import { NetworkingCoordinator } from "@/core/networking/NetworkingCoordinator";
import {
  createEnvelope,
  type PulseEnvelope,
} from "@/core/networking/protocol/envelope";
import {
  DEFAULT_CHUNK_SIZE,
  fileAcceptPayloadSchema,
  fileAckPayloadSchema,
  fileCancelPayloadSchema,
  fileChunkMetaPayloadSchema,
  fileCompletePayloadSchema,
  fileOfferPayloadSchema,
  fileRejectPayloadSchema,
  fileResumePayloadSchema,
  serializeFileMessageContent,
  type FileAcceptPayload,
  type FileAckPayload,
  type FileCancelPayload,
  type FileChunkMetaPayload,
  type FileCompletePayload,
  type FileOfferPayload,
  type FileRejectPayload,
  type FileResumePayload,
} from "@/core/networking/protocol/files";
import { useAppStore } from "@/core/state/appStore";
import { useChatStore } from "@/core/state/chatStore";
import { useTransferStore } from "@/core/state/transferStore";
import type { FileRecord } from "@/core/types/models";

interface BufferedFileMatch {
  meta?: { senderId: string; meta: FileChunkMetaPayload };
  payload?: FilePayloadReceivedEvent;
}

/**
 * Coordinates resumable, SHA-256 verified 256 KB chunked file transfers over
 * Nearby Connections `Payload.fromFile`.
 */
class FileTransferServiceImpl {
  private started = false;
  private unsubEnvelope: (() => void) | null = null;
  private unsubReady: (() => void) | null = null;
  private unsubFilePayload: (() => void) | null = null;
  private inFlightSend = new Set<string>();
  private incomingBuffer = new Map<string, BufferedFileMatch>();
  private lastChunkTime = new Map<string, number>();

  private recordChunkSpeed(fileId: string, chunkSize: number): void {
    const now = Date.now();
    const prev = this.lastChunkTime.get(fileId);
    this.lastChunkTime.set(fileId, now);
    if (!prev) return;
    const elapsedSec = Math.max(0.05, (now - prev) / 1000);
    const instantBps = chunkSize / elapsedSec;
    const prevAvg = useTransferStore.getState().speedBytesPerSec[fileId] ?? instantBps;
    const smoothed = prevAvg * 0.4 + instantBps * 0.6;
    useTransferStore.getState().updateSpeed(fileId, smoothed);
  }

  start(): void {
    if (this.started) return;
    this.started = true;

    this.unsubEnvelope = NetworkingCoordinator.onApplicationEnvelope(
      (_endpointId, envelope) => {
        void this.handleEnvelope(envelope);
      }
    );

    this.unsubReady = NetworkingCoordinator.onPeerSessionReady((peerUserId) => {
      void this.handlePeerSessionReady(peerUserId);
    });

    this.unsubFilePayload = NetworkingCoordinator.onFilePayloadReceived((ev) => {
      void this.handleFilePayloadReceived(ev);
    });

    void useTransferStore.getState().refreshTransfers();
  }

  stop(): void {
    this.unsubEnvelope?.();
    this.unsubReady?.();
    this.unsubFilePayload?.();
    this.unsubEnvelope = null;
    this.unsubReady = null;
    this.unsubFilePayload = null;
    this.inFlightSend.clear();
    this.incomingBuffer.clear();
    this.started = false;
  }

  async sendFileToPeer(
    peerId: string,
    input: { uri: string; name: string; mimeType: string }
  ): Promise<FileRecord> {
    const profile = useAppStore.getState().profile;
    if (!profile) {
      throw new Error("Local profile is not ready.");
    }

    const fileId = Crypto.randomUUID();
    const messageId = Crypto.randomUUID();
    const conversationId = MessageRepository.getConversationId(
      profile.id,
      peerId
    );

    const prepared = await NativePulseApisModule.prepareOutgoingFile(
      input.uri,
      fileId,
      input.name,
      DEFAULT_CHUNK_SIZE
    );

    const messageContent = serializeFileMessageContent({
      fileId,
      fileName: input.name,
      mimeType: input.mimeType || "application/octet-stream",
      fileSize: prepared.fileSize,
    });

    const createdMessage = await MessageRepository.insertOutgoingMessage({
      id: messageId,
      conversationId,
      senderId: profile.id,
      recipientId: peerId,
      messageType: "file",
      content: messageContent,
    });

    const record = await FileRepository.createFileWithChunks({
      id: fileId,
      ownerId: profile.id,
      recipientId: peerId,
      messageId,
      fileName: input.name,
      mimeType: input.mimeType || "application/octet-stream",
      fileSize: prepared.fileSize,
      localUri: prepared.localUri,
      checksumSha256: prepared.checksumSha256,
      chunkSize: DEFAULT_CHUNK_SIZE,
      totalChunks: prepared.totalChunks,
      direction: "OUTGOING",
      transferStatus: "QUEUED",
    });

    await useTransferStore.getState().refreshTransfers();
    await useChatStore.getState().loadMessagesForPeer(peerId);
    await useChatStore.getState().refreshConversations();

    await this.sendOfferEnvelope(record, createdMessage.senderSequence);
    return record;
  }

  async acceptIncomingOffer(fileId: string): Promise<void> {
    const profile = useAppStore.getState().profile;
    const offer = useTransferStore.getState().incomingOffers[fileId];
    const existing = await FileRepository.getFileById(fileId);
    const senderId = offer?.senderId ?? existing?.ownerId;
    if (!profile || !senderId) return;

    if (existing) {
      await FileRepository.updateTransferStatus(fileId, "TRANSFERRING");
    } else if (offer) {
      const conversationId = MessageRepository.getConversationId(
        profile.id,
        offer.senderId
      );
      const messageId = offer.messageId ?? Crypto.randomUUID();
      const fallbackSeq =
        (await MessageRepository.getMaxSequenceForSender(
          conversationId,
          offer.senderId
        )) + 1;

      await MessageRepository.insertIncomingMessageIdempotent({
        id: messageId,
        conversationId,
        senderId: offer.senderId,
        recipientId: profile.id,
        messageType: "file",
        content: serializeFileMessageContent({
          fileId: offer.fileId,
          fileName: offer.fileName,
          mimeType: offer.mimeType,
          fileSize: offer.fileSize,
        }),
        senderSequence: offer.senderSequence ?? fallbackSeq,
        createdAt: offer.receivedAt,
      }).catch(() => undefined);

      await FileRepository.createFileWithChunks({
        id: offer.fileId,
        ownerId: offer.senderId,
        recipientId: profile.id,
        messageId,
        fileName: offer.fileName,
        mimeType: offer.mimeType,
        fileSize: offer.fileSize,
        localUri: "",
        checksumSha256: offer.checksumSha256,
        chunkSize: offer.chunkSize,
        totalChunks: offer.totalChunks,
        direction: "INCOMING",
        transferStatus: "TRANSFERRING",
      });
    }

    this.lastChunkTime.set(fileId, Date.now());
    useTransferStore.getState().removeIncomingOffer(fileId);
    await useTransferStore.getState().refreshTransfers();
    await useChatStore.getState().loadMessagesForPeer(senderId);
    await useChatStore.getState().refreshConversations();

    await NetworkingCoordinator.sendEnvelopeToPeer(
      senderId,
      createEnvelope<FileAcceptPayload>({
        type: "FILE_ACCEPT",
        senderId: profile.id,
        recipientId: senderId,
        payload: { fileId, nextChunkIndex: 0 },
      })
    );
  }

  async declineIncomingOffer(fileId: string): Promise<void> {
    const profile = useAppStore.getState().profile;
    const offer = useTransferStore.getState().incomingOffers[fileId];
    const existing = await FileRepository.getFileById(fileId);
    const senderId = offer?.senderId ?? existing?.ownerId;

    useTransferStore.getState().removeIncomingOffer(fileId);
    useTransferStore.getState().clearSpeed(fileId);
    if (existing) {
      await FileRepository.updateTransferStatus(fileId, "CANCELLED");
      await useTransferStore.getState().refreshTransfers();
    }
    if (!profile || !senderId) return;

    await NetworkingCoordinator.sendEnvelopeToPeer(
      senderId,
      createEnvelope<FileRejectPayload>({
        type: "FILE_REJECT",
        senderId: profile.id,
        recipientId: senderId,
        payload: { fileId, reason: "DECLINED" },
      })
    );
  }

  async pauseTransfer(fileId: string): Promise<void> {
    this.inFlightSend.delete(fileId);
    this.lastChunkTime.delete(fileId);
    useTransferStore.getState().clearSpeed(fileId);
    await FileRepository.updateTransferStatus(fileId, "PAUSED");
    await useTransferStore.getState().refreshTransfers();
  }

  async resumeTransfer(fileId: string): Promise<void> {
    const profile = useAppStore.getState().profile;
    const file = await FileRepository.getFileById(fileId);
    if (!profile || !file) return;

    await FileRepository.updateTransferStatus(fileId, "TRANSFERRING");
    await useTransferStore.getState().refreshTransfers();

    if (file.direction === "INCOMING") {
      const nextChunkIndex = await FileRepository.getFirstIncompleteChunkIndex(
        fileId
      );
      await NetworkingCoordinator.sendEnvelopeToPeer(
        file.ownerId,
        createEnvelope<FileResumePayload>({
          type: "FILE_RESUME",
          senderId: profile.id,
          recipientId: file.ownerId,
          payload: { fileId, nextChunkIndex },
        })
      );
    } else {
      await this.pumpNextChunk(fileId);
    }
  }

  async cancelTransfer(fileId: string): Promise<void> {
    const profile = useAppStore.getState().profile;
    const file = await FileRepository.getFileById(fileId);
    this.inFlightSend.delete(fileId);
    this.lastChunkTime.delete(fileId);
    useTransferStore.getState().clearSpeed(fileId);

    if (file) {
      await FileRepository.updateTransferStatus(fileId, "CANCELLED");
      await useTransferStore.getState().refreshTransfers();
      if (profile) {
        const targetPeerId =
          file.direction === "OUTGOING" ? file.recipientId : file.ownerId;
        await NetworkingCoordinator.sendEnvelopeToPeer(
          targetPeerId,
          createEnvelope<FileCancelPayload>({
            type: "FILE_CANCEL",
            senderId: profile.id,
            recipientId: targetPeerId,
            payload: { fileId },
          })
        );
      }
    }

    await NativePulseApisModule.deleteFileArtifacts(fileId).catch(() => undefined);
  }

  private async sendOfferEnvelope(
    file: FileRecord,
    knownSenderSequence?: number
  ): Promise<void> {
    const profile = useAppStore.getState().profile;
    if (!profile) return;

    let senderSequence = knownSenderSequence;
    if (!senderSequence && file.messageId) {
      const conversationId = MessageRepository.getConversationId(
        file.ownerId,
        file.recipientId
      );
      const msgs = await MessageRepository.getConversationMessages(
        conversationId,
        200,
        0
      );
      senderSequence = msgs.find((m) => m.id === file.messageId)?.senderSequence;
    }

    const payload: FileOfferPayload = {
      fileId: file.id,
      fileName: file.fileName,
      mimeType: file.mimeType,
      fileSize: file.fileSize,
      checksumSha256: file.checksumSha256,
      chunkSize: file.chunkSize,
      totalChunks: file.totalChunks,
      messageId: file.messageId ?? undefined,
      senderSequence,
    };

    await NetworkingCoordinator.sendEnvelopeToPeer(
      file.recipientId,
      createEnvelope<FileOfferPayload>({
        type: "FILE_OFFER",
        senderId: profile.id,
        recipientId: file.recipientId,
        payload,
      })
    );
  }

  private async handlePeerSessionReady(peerUserId: string): Promise<void> {
    const profile = useAppStore.getState().profile;
    if (!profile) return;

    const resumable = await FileRepository.getResumableFilesForPeer(peerUserId);
    for (const file of resumable) {
      if (file.direction === "OUTGOING" && file.transferStatus === "QUEUED") {
        await this.sendOfferEnvelope(file);
      } else if (
        file.direction === "INCOMING" &&
        file.transferStatus === "TRANSFERRING"
      ) {
        const nextChunkIndex =
          await FileRepository.getFirstIncompleteChunkIndex(file.id);
        await NetworkingCoordinator.sendEnvelopeToPeer(
          file.ownerId,
          createEnvelope<FileResumePayload>({
            type: "FILE_RESUME",
            senderId: profile.id,
            recipientId: file.ownerId,
            payload: { fileId: file.id, nextChunkIndex },
          })
        );
      } else if (
        file.direction === "OUTGOING" &&
        file.transferStatus === "TRANSFERRING"
      ) {
        this.inFlightSend.delete(file.id);
        await this.pumpNextChunk(file.id);
      }
    }
  }

  private async pumpNextChunk(fileId: string): Promise<void> {
    if (this.inFlightSend.has(fileId)) return;

    const profile = useAppStore.getState().profile;
    const file = await FileRepository.getFileById(fileId);
    if (!profile || !file) return;
    if (file.direction !== "OUTGOING" || file.transferStatus !== "TRANSFERRING") {
      return;
    }

    const nextChunk = await FileRepository.getNextPendingChunk(fileId);
    if (!nextChunk) {
      await FileRepository.markFileCompleted(fileId);
      await useTransferStore.getState().refreshTransfers();
      return;
    }

    this.inFlightSend.add(fileId);
    if (!this.lastChunkTime.has(fileId)) {
      this.lastChunkTime.set(fileId, Date.now());
    }

    try {
      const extracted = await NativePulseApisModule.extractChunk(
        file.localUri,
        file.id,
        nextChunk.chunkIndex,
        nextChunk.byteOffset,
        nextChunk.chunkSize
      );

      await FileRepository.markChunkStatus(
        file.id,
        nextChunk.chunkIndex,
        "IN_FLIGHT",
        extracted.checksumSha256
      );

      const payloadId = await NetworkingCoordinator.sendFileToPeer(
        file.recipientId,
        extracted.chunkPath
      );

      if (!payloadId) {
        await FileRepository.markChunkStatus(
          file.id,
          nextChunk.chunkIndex,
          "PENDING"
        );
        this.inFlightSend.delete(fileId);
        return;
      }

      const metaSent = await NetworkingCoordinator.sendEnvelopeToPeer(
        file.recipientId,
        createEnvelope<FileChunkMetaPayload>({
          type: "FILE_CHUNK_META",
          senderId: profile.id,
          recipientId: file.recipientId,
          payload: {
            fileId: file.id,
            chunkIndex: nextChunk.chunkIndex,
            byteOffset: nextChunk.byteOffset,
            chunkSize: extracted.chunkSize,
            checksumSha256: extracted.checksumSha256,
            payloadId,
          },
        })
      );

      if (!metaSent) {
        await FileRepository.markChunkStatus(
          file.id,
          nextChunk.chunkIndex,
          "PENDING"
        );
        this.inFlightSend.delete(fileId);
      }
    } catch {
      await FileRepository.markChunkStatus(
        file.id,
        nextChunk.chunkIndex,
        "PENDING"
      );
      this.inFlightSend.delete(fileId);
    }
  }

  private async handleEnvelope(envelope: PulseEnvelope<unknown>): Promise<void> {
    const profile = useAppStore.getState().profile;
    if (!profile) return;

    switch (envelope.type) {
      case "FILE_OFFER": {
        const parsed = fileOfferPayloadSchema.safeParse(envelope.payload);
        if (!parsed.success) return;
        const data = parsed.data;

        useTransferStore.getState().upsertIncomingOffer({
          ...data,
          senderId: envelope.senderId,
          receivedAt: envelope.timestamp,
        });

        const existing = await FileRepository.getFileById(data.fileId);
        if (!existing) {
          const conversationId = MessageRepository.getConversationId(
            profile.id,
            envelope.senderId
          );
          const messageId = data.messageId ?? Crypto.randomUUID();
          const fallbackSeq =
            (await MessageRepository.getMaxSequenceForSender(
              conversationId,
              envelope.senderId
            )) + 1;

          await MessageRepository.insertIncomingMessageIdempotent({
            id: messageId,
            conversationId,
            senderId: envelope.senderId,
            recipientId: profile.id,
            messageType: "file",
            content: serializeFileMessageContent({
              fileId: data.fileId,
              fileName: data.fileName,
              mimeType: data.mimeType,
              fileSize: data.fileSize,
            }),
            senderSequence: data.senderSequence ?? fallbackSeq,
            createdAt: envelope.timestamp,
          }).catch(() => undefined);

          await FileRepository.createFileWithChunks({
            id: data.fileId,
            ownerId: envelope.senderId,
            recipientId: profile.id,
            messageId,
            fileName: data.fileName,
            mimeType: data.mimeType,
            fileSize: data.fileSize,
            localUri: "",
            checksumSha256: data.checksumSha256,
            chunkSize: data.chunkSize,
            totalChunks: data.totalChunks,
            direction: "INCOMING",
            transferStatus: "QUEUED",
          });

          await useTransferStore.getState().refreshTransfers();
          await useChatStore.getState().loadMessagesForPeer(envelope.senderId);
          await useChatStore.getState().refreshConversations();
        }
        return;
      }

      case "FILE_ACCEPT": {
        const parsed = fileAcceptPayloadSchema.safeParse(envelope.payload);
        if (!parsed.success) return;
        const { fileId, nextChunkIndex } = parsed.data;
        const file = await FileRepository.getFileById(fileId);
        if (!file || file.direction !== "OUTGOING") return;

        await FileRepository.resetChunksFrom(fileId, nextChunkIndex);
        await FileRepository.updateTransferStatus(fileId, "TRANSFERRING");
        await useTransferStore.getState().refreshTransfers();
        this.inFlightSend.delete(fileId);
        await this.pumpNextChunk(fileId);
        return;
      }

      case "FILE_REJECT": {
        const parsed = fileRejectPayloadSchema.safeParse(envelope.payload);
        if (!parsed.success) return;
        this.inFlightSend.delete(parsed.data.fileId);
        await FileRepository.updateTransferStatus(
          parsed.data.fileId,
          "CANCELLED"
        );
        await useTransferStore.getState().refreshTransfers();
        return;
      }

      case "FILE_CHUNK_META": {
        const parsed = fileChunkMetaPayloadSchema.safeParse(envelope.payload);
        if (!parsed.success) return;
        const existing = this.incomingBuffer.get(parsed.data.payloadId) ?? {};
        existing.meta = { senderId: envelope.senderId, meta: parsed.data };
        this.incomingBuffer.set(parsed.data.payloadId, existing);
        await this.tryProcessBufferedChunk(parsed.data.payloadId);
        return;
      }

      case "FILE_ACK": {
        const parsed = fileAckPayloadSchema.safeParse(envelope.payload);
        if (!parsed.success) return;
        const { fileId, chunkIndex, ok } = parsed.data;
        this.inFlightSend.delete(fileId);

        if (ok) {
          const existing = await FileRepository.getFileById(fileId);
          if (existing) {
            this.recordChunkSpeed(fileId, existing.chunkSize);
          }
          await FileRepository.markChunkCompleted(fileId, chunkIndex);
          await useTransferStore.getState().refreshTransfers();
        } else {
          await FileRepository.markChunkStatus(fileId, chunkIndex, "PENDING");
        }
        await this.pumpNextChunk(fileId);
        return;
      }

      case "FILE_RESUME": {
        const parsed = fileResumePayloadSchema.safeParse(envelope.payload);
        if (!parsed.success) return;
        const { fileId, nextChunkIndex } = parsed.data;
        const file = await FileRepository.getFileById(fileId);
        if (!file || file.direction !== "OUTGOING") return;

        await FileRepository.resetChunksFrom(fileId, nextChunkIndex);
        await FileRepository.updateTransferStatus(fileId, "TRANSFERRING");
        await useTransferStore.getState().refreshTransfers();
        this.inFlightSend.delete(fileId);
        await this.pumpNextChunk(fileId);
        return;
      }

      case "FILE_COMPLETE": {
        const parsed = fileCompletePayloadSchema.safeParse(envelope.payload);
        if (!parsed.success) return;
        const { fileId, verified } = parsed.data;
        this.inFlightSend.delete(fileId);
        this.lastChunkTime.delete(fileId);
        useTransferStore.getState().clearSpeed(fileId);
        if (verified) {
          await FileRepository.markFileCompleted(fileId);
        } else {
          await FileRepository.updateTransferStatus(fileId, "FAILED");
        }
        await useTransferStore.getState().refreshTransfers();
        return;
      }

      case "FILE_CANCEL": {
        const parsed = fileCancelPayloadSchema.safeParse(envelope.payload);
        if (!parsed.success) return;
        this.inFlightSend.delete(parsed.data.fileId);
        useTransferStore.getState().removeIncomingOffer(parsed.data.fileId);
        await FileRepository.updateTransferStatus(
          parsed.data.fileId,
          "CANCELLED"
        );
        await NativePulseApisModule.deleteFileArtifacts(
          parsed.data.fileId
        ).catch(() => undefined);
        await useTransferStore.getState().refreshTransfers();
        return;
      }

      default:
        return;
    }
  }

  private async handleFilePayloadReceived(
    event: FilePayloadReceivedEvent
  ): Promise<void> {
    const existing = this.incomingBuffer.get(event.payloadId) ?? {};
    existing.payload = event;
    this.incomingBuffer.set(event.payloadId, existing);
    await this.tryProcessBufferedChunk(event.payloadId);
  }

  private async tryProcessBufferedChunk(payloadId: string): Promise<void> {
    const entry = this.incomingBuffer.get(payloadId);
    if (!entry?.meta || !entry.payload) return;
    this.incomingBuffer.delete(payloadId);

    const profile = useAppStore.getState().profile;
    if (!profile) return;

    const { senderId, meta } = entry.meta;
    const file = await FileRepository.getFileById(meta.fileId);
    if (!file || file.transferStatus === "CANCELLED") return;

    const ok = await NativePulseApisModule.verifyAndWriteIncomingChunk(
      meta.fileId,
      entry.payload.tempPath,
      meta.byteOffset,
      meta.checksumSha256
    );

    if (ok) {
      this.recordChunkSpeed(meta.fileId, meta.chunkSize);
      const counts = await FileRepository.markChunkCompleted(
        meta.fileId,
        meta.chunkIndex,
        meta.checksumSha256
      );
      await useTransferStore.getState().refreshTransfers();

      await NetworkingCoordinator.sendEnvelopeToPeer(
        senderId,
        createEnvelope<FileAckPayload>({
          type: "FILE_ACK",
          senderId: profile.id,
          recipientId: senderId,
          payload: { fileId: meta.fileId, chunkIndex: meta.chunkIndex, ok: true },
        })
      );

      if (counts.totalChunks > 0 && counts.transferredChunks >= counts.totalChunks) {
        this.lastChunkTime.delete(file.id);
        useTransferStore.getState().clearSpeed(file.id);
        const finalized = await NativePulseApisModule.finalizeReceivedFile(
          file.id,
          file.fileName,
          file.checksumSha256
        );
        if (finalized.verified) {
          await FileRepository.markFileCompleted(file.id, finalized.localUri);
        } else {
          await FileRepository.updateTransferStatus(file.id, "FAILED");
        }
        await useTransferStore.getState().refreshTransfers();
        await useChatStore.getState().loadMessagesForPeer(senderId);

        await NetworkingCoordinator.sendEnvelopeToPeer(
          senderId,
          createEnvelope<FileCompletePayload>({
            type: "FILE_COMPLETE",
            senderId: profile.id,
            recipientId: senderId,
            payload: { fileId: file.id, verified: finalized.verified },
          })
        );
      }
      return;
    }

    await NetworkingCoordinator.sendEnvelopeToPeer(
      senderId,
      createEnvelope<FileAckPayload>({
        type: "FILE_ACK",
        senderId: profile.id,
        recipientId: senderId,
        payload: { fileId: meta.fileId, chunkIndex: meta.chunkIndex, ok: false },
      })
    );
  }
}

export const FileTransferService = new FileTransferServiceImpl();
