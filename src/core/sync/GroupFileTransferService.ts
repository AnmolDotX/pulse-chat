import * as Crypto from "expo-crypto";
import NativePulseApisModule from "../../../modules/native-pulse-apis/src/NativePulseApisModule";
import type { FilePayloadReceivedEvent } from "../../../modules/native-pulse-apis/src/NativePulseApis.types";
import { GroupFileRepository } from "@/core/database/repositories/GroupFileRepository";
import { GroupRepository } from "@/core/database/repositories/GroupRepository";
import { NetworkingCoordinator } from "@/core/networking/NetworkingCoordinator";
import {
  createEnvelope,
  type PulseEnvelope,
} from "@/core/networking/protocol/envelope";
import {
  DEFAULT_CHUNK_SIZE,
  fileAckPayloadSchema,
  fileCancelPayloadSchema,
  fileChunkMetaPayloadSchema,
  fileCompletePayloadSchema,
  serializeFileMessageContent,
  type FileAckPayload,
  type FileCancelPayload,
  type FileChunkMetaPayload,
  type FileCompletePayload,
} from "@/core/networking/protocol/files";
import {
  buildCanonicalGroupMessageSignString,
  groupFileRequestPayloadSchema,
  type GroupFileRequestPayload,
  type GroupMessagePayload,
} from "@/core/networking/protocol/groups";
import { useAppStore } from "@/core/state/appStore";
import { PermissionManager } from "../permissions/PermissionManager";
import { useConnectionStore } from "@/core/state/connectionStore";
import { useGroupStore } from "@/core/state/groupStore";
import type { GroupFileAssetRecord, GroupMessageRecord } from "@/core/types/models";

const MAX_CONCURRENT_GROUP_STREAMS = 2;

interface BufferedGroupMatch {
  meta?: { senderId: string; meta: FileChunkMetaPayload };
  payload?: FilePayloadReceivedEvent;
}

class GroupFileTransferServiceImpl {
  private started = false;
  private unsubEnvelope: (() => void) | null = null;
  private unsubFilePayload: (() => void) | null = null;
  private activeUploads = new Set<string>(); // `${fileId}:${recipientId}`
  private activeDownloads = new Set<string>(); // fileId
  private incomingBuffer = new Map<string, BufferedGroupMatch>();
  private lastChunkTime = new Map<string, number>();
  private foregroundActive = false;
  private lastFgUpdate = 0;

  private streamKey(fileId: string, recipientId: string): string {
    return `${fileId}:${recipientId}`;
  }

  hasActiveTransfers(): boolean {
    return this.activeUploads.size > 0 || this.activeDownloads.size > 0;
  }

  private async assertSufficientStorage(requiredBytes: number): Promise<void> {
    const reserve = Math.ceil(requiredBytes * 1.2) + 50 * 1024 * 1024;
    const available = await NativePulseApisModule.getAvailableStorageBytes();
    if (available < reserve) {
      const needMb = (reserve / (1024 * 1024)).toFixed(1);
      const availMb = (available / (1024 * 1024)).toFixed(1);
      throw new Error(
        `Not enough storage space. Need at least ${needMb} MB free (${availMb} MB available).`
      );
    }
  }

  private recordSpeed(fileId: string, chunkSize: number): void {
    const now = Date.now();
    const prev = this.lastChunkTime.get(fileId);
    this.lastChunkTime.set(fileId, now);
    if (!prev) return;
    const elapsedSec = Math.max(0.05, (now - prev) / 1000);
    const instant = chunkSize / elapsedSec;
    const prevAvg = useGroupStore.getState().speedByFileId[fileId] ?? instant;
    useGroupStore.getState().updateFileSpeed(fileId, prevAvg * 0.4 + instant * 0.6);
  }

  private syncForegroundService(label: string, progress: number, force = false): void {
    const activeCount = this.activeUploads.size + this.activeDownloads.size;
    if (activeCount === 0) {
      if (this.foregroundActive) {
        this.foregroundActive = false;
        this.lastFgUpdate = 0;
        void NativePulseApisModule.stopTransferForegroundService().catch(
          () => undefined
        );
      }
      return;
    }

    const now = Date.now();
    if (this.foregroundActive && !force && now - this.lastFgUpdate < 1000) {
      return;
    }
    this.lastFgUpdate = now;

    const title = activeCount > 1 ? `Transferring ${activeCount} group files` : label;
    const subtitle = progress >= 0 ? `${progress}% complete` : "In progress…";

    if (!this.foregroundActive) {
      this.foregroundActive = true;
      void NativePulseApisModule.startTransferForegroundService(
        title,
        subtitle,
        progress
      ).catch(() => undefined);
    } else {
      void NativePulseApisModule.updateTransferForegroundService(
        title,
        subtitle,
        progress
      ).catch(() => undefined);
    }
  }

  start(): void {
    if (this.started) return;
    this.started = true;

    this.unsubEnvelope = NetworkingCoordinator.onApplicationEnvelope(
      (_endpointId, envelope) => {
        void this.handleEnvelope(envelope);
      }
    );

    this.unsubFilePayload = NetworkingCoordinator.onFilePayloadReceived((ev) => {
      void this.handleFilePayloadReceived(ev);
    });
  }

  stop(): void {
    this.unsubEnvelope?.();
    this.unsubFilePayload?.();
    this.unsubEnvelope = null;
    this.unsubFilePayload = null;
    this.activeUploads.clear();
    this.activeDownloads.clear();
    this.incomingBuffer.clear();
    if (this.foregroundActive) {
      this.foregroundActive = false;
      void NativePulseApisModule.stopTransferForegroundService().catch(
        () => undefined
      );
    }
    this.started = false;
  }

  async sendGroupFile(
    groupId: string,
    input: {
      uri: string;
      name: string;
      mimeType: string;
      durationMs?: number;
    }
  ): Promise<GroupFileAssetRecord | null> {
    const profile = useAppStore.getState().profile;
    if (!profile) return null;

    const group = await GroupRepository.getGroupById(groupId);
    if (!group || group.localStatus !== "ACTIVE") return null;

    await PermissionManager.requestNotificationPermission();

    const fileId = Crypto.randomUUID();
    const prepared = await NativePulseApisModule.prepareOutgoingFile(
      input.uri,
      fileId,
      input.name,
      DEFAULT_CHUNK_SIZE
    );
    await this.assertSufficientStorage(prepared.fileSize);

    const { lamportTs, senderSeq } =
      await GroupRepository.allocateLocalMessageMeta(groupId, profile.id);
    const messageId = Crypto.randomUUID();
    const now = Date.now();
    const content = serializeFileMessageContent({
      fileId,
      fileName: input.name,
      mimeType: input.mimeType,
      fileSize: prepared.fileSize,
    });

    const canonical = await buildCanonicalGroupMessageSignString({
      groupId,
      messageId,
      originSenderId: profile.id,
      senderSeq,
      lamportTs,
      createdAt: now,
      messageType: "file",
      content,
      fileChecksumSha256: prepared.checksumSha256,
    });
    const originSignature = await NativePulseApisModule.signData(canonical);

    const members = await GroupRepository.getActiveMembers(groupId);
    const recipientIds = members
      .filter((m) => m.userId !== profile.id)
      .map((m) => m.userId);

    const msgRecord: GroupMessageRecord = {
      id: messageId,
      groupId,
      senderId: profile.id,
      senderSeq,
      lamportTs,
      messageType: "file",
      content,
      fileId,
      originSignature,
      receivedViaRelay: false,
      localReadAt: now,
      createdAt: now,
      receivedAt: now,
    };

    const assetRecord: GroupFileAssetRecord = {
      fileId,
      groupId,
      messageId,
      ownerId: profile.id,
      fileName: input.name,
      mimeType: input.mimeType,
      fileSize: prepared.fileSize,
      checksumSha256: prepared.checksumSha256,
      chunkSize: DEFAULT_CHUNK_SIZE,
      totalChunks: prepared.totalChunks,
      transferredChunks: prepared.totalChunks,
      localUri: prepared.localUri,
      localStatus: "COMPLETED",
      durationMs: input.durationMs ?? null,
      thumbnailBase64: null,
      createdAt: now,
      updatedAt: now,
      completedAt: now,
    };

    await GroupRepository.insertGroupMessageIdempotent(msgRecord, recipientIds);
    await GroupFileRepository.createAsset(assetRecord);

    await useGroupStore.getState().loadGroupDetail(groupId);
    void useGroupStore.getState().refreshGroups();

    const payload: GroupMessagePayload = {
      groupId,
      messageId,
      originSenderId: profile.id,
      senderSeq,
      lamportTs,
      createdAt: now,
      messageType: "file",
      content,
      fileMeta: {
        fileId,
        fileName: input.name,
        mimeType: input.mimeType,
        fileSize: prepared.fileSize,
        checksumSha256: prepared.checksumSha256,
        chunkSize: DEFAULT_CHUNK_SIZE,
        totalChunks: prepared.totalChunks,
        ...(input.durationMs !== undefined ? { durationMs: input.durationMs } : {}),
      },
      originSignature,
    };

    const userIdToEndpoint = useConnectionStore.getState().userIdToEndpoint;
    await Promise.allSettled(
      recipientIds.map(async (peerId) => {
        if (
          !userIdToEndpoint[peerId] ||
          !NetworkingCoordinator.peerSupportsFeature(peerId, "GROUP_CHAT_V1")
        ) {
          return;
        }
        await NetworkingCoordinator.sendEnvelopeToPeer(
          peerId,
          createEnvelope({
            type: "GROUP_MESSAGE",
            senderId: profile.id,
            recipientId: peerId,
            conversationId: groupId,
            payload,
          })
        );
      })
    );

    return assetRecord;
  }

  async downloadGroupFile(groupId: string, fileId: string): Promise<void> {
    const profile = useAppStore.getState().profile;
    if (!profile) return;

    const asset = await GroupFileRepository.getAsset(fileId);
    if (!asset || asset.localStatus === "COMPLETED") return;

    await PermissionManager.requestNotificationPermission();

    await this.assertSufficientStorage(asset.fileSize);

    // Prefer original owner if connected; fall back to any connected active member (peer-assisted pull!)
    const members = await GroupRepository.getActiveMembers(groupId);
    const userIdToEndpoint = useConnectionStore.getState().userIdToEndpoint;
    const connectedCandidates = members
      .filter(
        (m) =>
          m.userId !== profile.id &&
          !m.keyMismatchWarning &&
          Boolean(userIdToEndpoint[m.userId]) &&
          NetworkingCoordinator.peerSupportsFeature(m.userId, "GROUP_CHAT_V1")
      )
      .map((m) => m.userId);

    const sourcePeerId = connectedCandidates.includes(asset.ownerId)
      ? asset.ownerId
      : connectedCandidates[0];

    if (!sourcePeerId) {
      throw new Error(
        "No group member with this file is connected right now."
      );
    }

    const existingChunks = await GroupFileRepository.getChunks(fileId);
    if (existingChunks.length === 0 && asset.totalChunks > 0) {
      const now = Date.now();
      const rows = Array.from({ length: asset.totalChunks }, (_, idx) => {
        const offset = idx * asset.chunkSize;
        const size = Math.min(asset.chunkSize, Math.max(0, asset.fileSize - offset));
        return {
          fileId,
          chunkIndex: idx,
          byteOffset: offset,
          chunkSize: size,
          checksumSha256: "",
          status: "PENDING" as const,
          updatedAt: now,
        };
      });
      await GroupFileRepository.initChunks(rows);
    }

    const chunks = await GroupFileRepository.getChunks(fileId);
    const nextPending = chunks.find((c) => c.status !== "COMPLETED");
    const nextChunkIndex = nextPending?.chunkIndex ?? 0;

    this.activeDownloads.add(fileId);
    await GroupFileRepository.updateAssetStatus({
      fileId,
      localStatus: "DOWNLOADING",
    });
    this.syncForegroundService(`Downloading ${asset.fileName}`, 0, true);
    await useGroupStore.getState().loadGroupDetail(groupId);

    const req: GroupFileRequestPayload = {
      groupId,
      fileId,
      messageId: asset.messageId,
      nextChunkIndex,
    };
    const sent = await NetworkingCoordinator.sendEnvelopeToPeer(
      sourcePeerId,
      createEnvelope({
        type: "GROUP_FILE_REQUEST",
        senderId: profile.id,
        recipientId: sourcePeerId,
        conversationId: groupId,
        payload: req,
      })
    );

    if (!sent) {
      this.activeDownloads.delete(fileId);
      await GroupFileRepository.updateAssetStatus({
        fileId,
        localStatus: "FAILED",
      });
      this.syncForegroundService("", 0, true);
      await useGroupStore.getState().loadGroupDetail(groupId);
    }
  }

  async cancelGroupDownload(groupId: string, fileId: string): Promise<void> {
    this.activeDownloads.delete(fileId);
    await GroupFileRepository.updateAssetStatus({
      fileId,
      localStatus: "CANCELLED",
    });
    this.syncForegroundService("", 0, true);
    await useGroupStore.getState().loadGroupDetail(groupId);
  }

  private async drainUploadScheduler(): Promise<void> {
    if (this.activeUploads.size >= MAX_CONCURRENT_GROUP_STREAMS) return;
    const queued = await GroupFileRepository.getQueuedDeliveries();
    for (const delivery of queued) {
      if (this.activeUploads.size >= MAX_CONCURRENT_GROUP_STREAMS) break;
      const key = this.streamKey(delivery.fileId, delivery.recipientId);
      if (this.activeUploads.has(key)) continue;
      this.activeUploads.add(key);
      void this.pumpNextChunk(delivery.fileId, delivery.recipientId);
    }
  }

  private async pumpNextChunk(fileId: string, recipientId: string): Promise<void> {
    const profile = useAppStore.getState().profile;
    const key = this.streamKey(fileId, recipientId);
    if (!profile) {
      this.activeUploads.delete(key);
      return;
    }

    const asset = await GroupFileRepository.getAsset(fileId);
    const deliveries = await GroupFileRepository.getDeliveriesForFile(fileId);
    const delivery = deliveries.find((d) => d.recipientId === recipientId);
    if (!asset || !asset.localUri || asset.localStatus !== "COMPLETED" || !delivery) {
      this.activeUploads.delete(key);
      void this.drainUploadScheduler();
      return;
    }

    if (delivery.nextChunkIndex >= asset.totalChunks) {
      await GroupFileRepository.updateDeliveryProgress({
        fileId,
        recipientId,
        nextChunkIndex: asset.totalChunks,
        transferredChunks: asset.totalChunks,
        transferStatus: "COMPLETED",
      });
      this.activeUploads.delete(key);
      this.syncForegroundService("", 0, true);
      void this.drainUploadScheduler();
      return;
    }

    const chunkIndex = delivery.nextChunkIndex;
    const byteOffset = chunkIndex * asset.chunkSize;
    try {
      await GroupFileRepository.updateDeliveryProgress({
        fileId,
        recipientId,
        nextChunkIndex: chunkIndex,
        transferredChunks: chunkIndex,
        transferStatus: "TRANSFERRING",
      });

      const pct =
        asset.totalChunks > 0
          ? Math.round((chunkIndex / asset.totalChunks) * 100)
          : 0;
      this.syncForegroundService(`Sending ${asset.fileName}`, pct);

      const extracted = await NativePulseApisModule.extractChunk(
        asset.localUri,
        fileId,
        chunkIndex,
        byteOffset,
        asset.chunkSize
      );

      const payloadId = await NetworkingCoordinator.sendFileToPeer(
        recipientId,
        extracted.chunkPath
      );
      if (!payloadId) {
        await GroupFileRepository.updateDeliveryProgress({
          fileId,
          recipientId,
          nextChunkIndex: chunkIndex,
          transferredChunks: chunkIndex,
          transferStatus: "PAUSED",
        });
        this.activeUploads.delete(key);
        this.syncForegroundService("", 0, true);
        void this.drainUploadScheduler();
        return;
      }

      const meta: FileChunkMetaPayload = {
        groupId: asset.groupId,
        fileId,
        chunkIndex,
        byteOffset,
        chunkSize: extracted.chunkSize,
        checksumSha256: extracted.checksumSha256,
        payloadId,
      };

      const sent = await NetworkingCoordinator.sendEnvelopeToPeer(
        recipientId,
        createEnvelope({
          type: "FILE_CHUNK_META",
          senderId: profile.id,
          recipientId,
          conversationId: asset.groupId,
          payload: meta,
        })
      );

      if (!sent) {
        await GroupFileRepository.updateDeliveryProgress({
          fileId,
          recipientId,
          nextChunkIndex: chunkIndex,
          transferredChunks: chunkIndex,
          transferStatus: "PAUSED",
        });
        this.activeUploads.delete(key);
        this.syncForegroundService("", 0, true);
        void this.drainUploadScheduler();
      }
    } catch {
      await GroupFileRepository.updateDeliveryProgress({
        fileId,
        recipientId,
        nextChunkIndex: chunkIndex,
        transferredChunks: chunkIndex,
        transferStatus: "FAILED",
      });
      this.activeUploads.delete(key);
      this.syncForegroundService("", 0, true);
      void this.drainUploadScheduler();
    }
  }

  private async handleFilePayloadReceived(
    ev: FilePayloadReceivedEvent
  ): Promise<void> {
    const existing = this.incomingBuffer.get(ev.payloadId) ?? {};
    existing.payload = ev;
    this.incomingBuffer.set(ev.payloadId, existing);
    if (existing.meta) {
      this.incomingBuffer.delete(ev.payloadId);
      await this.processIncomingChunk(existing.meta.senderId, existing.meta.meta, ev);
    }
  }

  private async processIncomingChunk(
    senderId: string,
    meta: FileChunkMetaPayload,
    payload: FilePayloadReceivedEvent
  ): Promise<void> {
    const profile = useAppStore.getState().profile;
    if (!profile || !meta.groupId) return;

    const asset = await GroupFileRepository.getAsset(meta.fileId);
    if (!asset || asset.localStatus === "COMPLETED") return;

    const ok = await NativePulseApisModule.verifyAndWriteIncomingChunk(
      meta.fileId,
      payload.tempPath,
      meta.byteOffset,
      meta.checksumSha256
    );

    const ackPayload: FileAckPayload = {
      groupId: meta.groupId,
      fileId: meta.fileId,
      chunkIndex: meta.chunkIndex,
      ok,
    };

    await NetworkingCoordinator.sendEnvelopeToPeer(
      senderId,
      createEnvelope({
        type: "FILE_ACK",
        senderId: profile.id,
        recipientId: senderId,
        conversationId: meta.groupId,
        payload: ackPayload,
      })
    );

    if (!ok) {
      this.activeDownloads.delete(meta.fileId);
      await GroupFileRepository.updateAssetStatus({
        fileId: meta.fileId,
        localStatus: "FAILED",
      });
      this.syncForegroundService("", 0, true);
      await useGroupStore.getState().loadGroupDetail(meta.groupId);
      return;
    }

    this.recordSpeed(meta.fileId, meta.chunkSize);
    await GroupFileRepository.markChunkStatus(
      meta.fileId,
      meta.chunkIndex,
      "COMPLETED"
    );

    const chunks = await GroupFileRepository.getChunks(meta.fileId);
    const doneCount = chunks.filter((c) => c.status === "COMPLETED").length;

    if (doneCount >= asset.totalChunks) {
      try {
        const finalized = await NativePulseApisModule.finalizeReceivedFile(
          meta.fileId,
          asset.fileName,
          asset.checksumSha256
        );
        this.activeDownloads.delete(meta.fileId);
        await GroupFileRepository.updateAssetStatus({
          fileId: meta.fileId,
          localStatus: "COMPLETED",
          transferredChunks: asset.totalChunks,
          localUri: finalized.localUri,
          completedAt: Date.now(),
        });

        const completePayload: FileCompletePayload = {
          groupId: meta.groupId,
          fileId: meta.fileId,
          verified: true,
        };
        await NetworkingCoordinator.sendEnvelopeToPeer(
          senderId,
          createEnvelope({
            type: "FILE_COMPLETE",
            senderId: profile.id,
            recipientId: senderId,
            conversationId: meta.groupId,
            payload: completePayload,
          })
        );
      } catch {
        this.activeDownloads.delete(meta.fileId);
        await GroupFileRepository.updateAssetStatus({
          fileId: meta.fileId,
          localStatus: "FAILED",
        });
      }
      this.syncForegroundService("", 0, true);
    } else {
      await GroupFileRepository.updateAssetStatus({
        fileId: meta.fileId,
        localStatus: "DOWNLOADING",
        transferredChunks: doneCount,
      });
      const pct = Math.round((doneCount / asset.totalChunks) * 100);
      this.syncForegroundService(`Downloading ${asset.fileName}`, pct);
    }

    await useGroupStore.getState().loadGroupDetail(meta.groupId);
  }

  private async handleEnvelope(envelope: PulseEnvelope<unknown>): Promise<void> {
    if (envelope.type === "GROUP_FILE_REQUEST") {
      const parsed = groupFileRequestPayloadSchema.safeParse(envelope.payload);
      if (!parsed.success) return;
      const req = parsed.data;
      const asset = await GroupFileRepository.getAsset(req.fileId);
      if (!asset || asset.localStatus !== "COMPLETED" || !asset.localUri) {
        return;
      }

      await GroupFileRepository.upsertDelivery({
        fileId: req.fileId,
        recipientId: envelope.senderId,
        nextChunkIndex: req.nextChunkIndex,
        transferredChunks: req.nextChunkIndex,
        transferStatus: "QUEUED",
        updatedAt: Date.now(),
      });
      void this.drainUploadScheduler();
      return;
    }

    const hasGroupId =
      envelope.payload &&
      typeof envelope.payload === "object" &&
      "groupId" in envelope.payload &&
      typeof (envelope.payload as { groupId?: unknown }).groupId === "string";
    if (!hasGroupId) return;

    switch (envelope.type) {
      case "FILE_CHUNK_META": {
        const parsed = fileChunkMetaPayloadSchema.safeParse(envelope.payload);
        if (!parsed.success) return;
        const meta = parsed.data;
        const existing = this.incomingBuffer.get(meta.payloadId) ?? {};
        existing.meta = { senderId: envelope.senderId, meta };
        this.incomingBuffer.set(meta.payloadId, existing);
        if (existing.payload) {
          this.incomingBuffer.delete(meta.payloadId);
          await this.processIncomingChunk(
            envelope.senderId,
            meta,
            existing.payload
          );
        }
        break;
      }

      case "FILE_ACK": {
        const parsed = fileAckPayloadSchema.safeParse(envelope.payload);
        if (!parsed.success) return;
        const { fileId, chunkIndex, ok } = parsed.data;
        const recipientId = envelope.senderId;
        const key = this.streamKey(fileId, recipientId);

        if (!ok) {
          await GroupFileRepository.updateDeliveryProgress({
            fileId,
            recipientId,
            nextChunkIndex: chunkIndex,
            transferredChunks: chunkIndex,
            transferStatus: "FAILED",
          });
          this.activeUploads.delete(key);
          this.syncForegroundService("", 0, true);
          void this.drainUploadScheduler();
          return;
        }

        const asset = await GroupFileRepository.getAsset(fileId);
        const nextIndex = chunkIndex + 1;
        await GroupFileRepository.updateDeliveryProgress({
          fileId,
          recipientId,
          nextChunkIndex: nextIndex,
          transferredChunks: nextIndex,
          transferStatus:
            asset && nextIndex >= asset.totalChunks
              ? "COMPLETED"
              : "TRANSFERRING",
        });

        if (asset && nextIndex >= asset.totalChunks) {
          this.activeUploads.delete(key);
          this.syncForegroundService("", 0, true);
          void this.drainUploadScheduler();
        } else {
          await this.pumpNextChunk(fileId, recipientId);
        }
        break;
      }

      case "FILE_COMPLETE": {
        const parsed = fileCompletePayloadSchema.safeParse(envelope.payload);
        if (!parsed.success) return;
        const { fileId, groupId } = parsed.data;
        const key = this.streamKey(fileId, envelope.senderId);
        this.activeUploads.delete(key);
        this.syncForegroundService("", 0, true);
        void this.drainUploadScheduler();
        if (groupId) {
          await useGroupStore.getState().loadGroupDetail(groupId);
        }
        break;
      }

      case "FILE_CANCEL": {
        const parsed = fileCancelPayloadSchema.safeParse(envelope.payload);
        if (!parsed.success) return;
        const key = this.streamKey(parsed.data.fileId, envelope.senderId);
        this.activeUploads.delete(key);
        this.activeDownloads.delete(parsed.data.fileId);
        this.syncForegroundService("", 0, true);
        void this.drainUploadScheduler();
        break;
      }

      default:
        break;
    }
  }
}

export const GroupFileTransferService = new GroupFileTransferServiceImpl();
