import { MessageRepository } from "@/core/database/repositories/MessageRepository";
import { NetworkingCoordinator } from "@/core/networking/NetworkingCoordinator";
import {
  createEnvelope,
  MAX_CONTROL_PAYLOAD_BYTES,
  type PulseEnvelope,
} from "@/core/networking/protocol/envelope";
import {
  messageAckPayloadSchema,
  messagePayloadSchema,
  readReceiptPayloadSchema,
  syncRequestPayloadSchema,
  syncResponsePayloadSchema,
  type MessageAckPayload,
  type MessagePayload,
  type ReadReceiptPayload,
  type SyncMessageItem,
  type SyncRequestPayload,
  type SyncResponsePayload,
} from "@/core/networking/protocol/messages";
import { useAppStore } from "@/core/state/appStore";
import { useChatStore } from "@/core/state/chatStore";
import { useConnectionStore } from "@/core/state/connectionStore";
import { useNotificationStore } from "@/core/state/notificationStore";

const SYNC_BATCH_MAX_BYTES = MAX_CONTROL_PAYLOAD_BYTES - 2048;

function estimateBytes(value: unknown): number {
  const s = JSON.stringify(value);
  return s.length * 2;
}

class SyncCoordinatorImpl {
  private started = false;
  private unsubEnvelope: (() => void) | null = null;
  private unsubReady: (() => void) | null = null;
  private flushingPeers = new Set<string>();

  start(): void {
    if (this.started) return;
    this.started = true;

    this.unsubEnvelope = NetworkingCoordinator.onApplicationEnvelope(
      (_endpointId, envelope) => {
        void this.handleEnvelope(envelope);
      }
    );

    this.unsubReady = NetworkingCoordinator.onPeerSessionReady((peerUserId) => {
      void this.onPeerConnected(peerUserId);
    });

    void useChatStore.getState().refreshConversations();
  }

  stop(): void {
    this.unsubEnvelope?.();
    this.unsubReady?.();
    this.unsubEnvelope = null;
    this.unsubReady = null;
    this.started = false;
  }

  private async onPeerConnected(peerUserId: string): Promise<void> {
    await this.flushOutboxForPeer(peerUserId);
    await this.sendSyncRequest(peerUserId);
    await useChatStore.getState().refreshConversations();
  }

  async flushOutboxForPeer(peerUserId: string): Promise<void> {
    const selfId = useAppStore.getState().profile?.id;
    if (!selfId) return;
    if (this.flushingPeers.has(peerUserId)) return;

    this.flushingPeers.add(peerUserId);
    try {
      const pending =
        await MessageRepository.getPendingOutboxForRecipient(peerUserId);
      for (const msg of pending) {
        if (msg.messageType === "file") continue;
        const payload: MessagePayload = {
          messageId: msg.id,
          sequence: msg.senderSequence,
          content: msg.content ?? "",
          messageType: msg.messageType === "system" ? "system" : "text",
        };
        const envelope = createEnvelope({
          type: "MESSAGE",
          senderId: selfId,
          recipientId: peerUserId,
          conversationId: msg.conversationId,
          payload,
        });
        const sent = await NetworkingCoordinator.sendEnvelopeToPeer(
          peerUserId,
          envelope
        );
        if (!sent) break;
      }
    } finally {
      this.flushingPeers.delete(peerUserId);
    }
  }

  private async sendSyncRequest(peerUserId: string): Promise<void> {
    const selfId = useAppStore.getState().profile?.id;
    if (!selfId) return;

    const conversationId = MessageRepository.getConversationId(
      selfId,
      peerUserId
    );
    const lastReceivedSequence =
      await MessageRepository.getMaxSequenceForSender(
        conversationId,
        peerUserId
      );

    const payload: SyncRequestPayload = {
      lastReceivedSequence,
      missingMessageIds: [],
    };
    const envelope = createEnvelope({
      type: "SYNC_REQUEST",
      senderId: selfId,
      recipientId: peerUserId,
      conversationId,
      payload,
    });

    await NetworkingCoordinator.sendEnvelopeToPeer(peerUserId, envelope);
  }

  private async sendMessageAck(
    peerUserId: string,
    conversationId: string,
    messageId: string
  ): Promise<void> {
    const selfId = useAppStore.getState().profile?.id;
    if (!selfId) return;

    const payload: MessageAckPayload = { messageId, status: "DELIVERED" };
    const envelope = createEnvelope({
      type: "MESSAGE_ACK",
      senderId: selfId,
      recipientId: peerUserId,
      conversationId,
      payload,
    });
    await NetworkingCoordinator.sendEnvelopeToPeer(peerUserId, envelope);
  }

  async sendReadReceipt(
    peerUserId: string,
    conversationId: string,
    messageId: string
  ): Promise<void> {
    const selfId = useAppStore.getState().profile?.id;
    if (!selfId) return;

    const payload: ReadReceiptPayload = { messageId, status: "READ" };
    const envelope = createEnvelope({
      type: "READ_RECEIPT",
      senderId: selfId,
      recipientId: peerUserId,
      conversationId,
      payload,
    });
    await NetworkingCoordinator.sendEnvelopeToPeer(peerUserId, envelope);
  }

  private async refreshUiForPeer(peerUserId: string): Promise<void> {
    const chatState = useChatStore.getState();
    await chatState.refreshConversations();
    if (
      chatState.activePeerId === peerUserId ||
      chatState.messagesByPeer[peerUserId]
    ) {
      await chatState.loadMessagesForPeer(peerUserId);
    }
  }

  private async handleEnvelope(envelope: PulseEnvelope<unknown>): Promise<void> {
    const selfId = useAppStore.getState().profile?.id;
    if (!selfId) return;

    switch (envelope.type) {
      case "MESSAGE": {
        const parsed = messagePayloadSchema.safeParse(envelope.payload);
        if (!parsed.success) return;

        const payload = parsed.data;
        const peerId = envelope.senderId;
        const conversationId = MessageRepository.getConversationId(
          selfId,
          peerId
        );

        const { inserted } =
          await MessageRepository.insertIncomingMessageIdempotent({
            id: payload.messageId,
            conversationId,
            senderId: peerId,
            recipientId: selfId,
            content: payload.content,
            messageType: payload.messageType,
            senderSequence: payload.sequence,
            createdAt: envelope.timestamp,
          });

        // Always ACK after persistence commit (even on duplicates so lost ACKs self-heal).
        await this.sendMessageAck(peerId, conversationId, payload.messageId);

        if (useChatStore.getState().activePeerId === peerId) {
          await MessageRepository.markRead(payload.messageId, Date.now());
          await this.sendReadReceipt(peerId, conversationId, payload.messageId);
        }

        await this.refreshUiForPeer(peerId);
        if (inserted && useChatStore.getState().activePeerId !== peerId) {
          const peer = useConnectionStore
            .getState()
            .trustedPeers.find((p) => p.id === peerId);
          useNotificationStore.getState().notify({
            title: peer?.displayName ?? "New message",
            body: payload.content || "New message",
            avatarEmoji: peer?.avatarValue ?? "🦊",
            route: `/chat/${peerId}`,
          });
        }
        break;
      }

      case "MESSAGE_ACK": {
        const parsed = messageAckPayloadSchema.safeParse(envelope.payload);
        if (!parsed.success) return;

        await MessageRepository.markDelivered(
          parsed.data.messageId,
          envelope.timestamp
        );
        await this.refreshUiForPeer(envelope.senderId);
        break;
      }

      case "READ_RECEIPT": {
        const parsed = readReceiptPayloadSchema.safeParse(envelope.payload);
        if (!parsed.success) return;

        await MessageRepository.markRead(
          parsed.data.messageId,
          envelope.timestamp
        );
        await this.refreshUiForPeer(envelope.senderId);
        break;
      }

      case "SYNC_REQUEST": {
        const parsed = syncRequestPayloadSchema.safeParse(envelope.payload);
        if (!parsed.success) return;

        const peerId = envelope.senderId;
        const conversationId = MessageRepository.getConversationId(
          selfId,
          peerId
        );
        const missing = await MessageRepository.getMessagesAfterSequence(
          conversationId,
          selfId,
          parsed.data.lastReceivedSequence
        );

        if (missing.length === 0) return;

        let batch: SyncMessageItem[] = [];
        const flushBatch = async () => {
          if (batch.length === 0) return;
          const payload: SyncResponsePayload = { messages: batch };
          const response = createEnvelope({
            type: "SYNC_RESPONSE",
            senderId: selfId,
            recipientId: peerId,
            conversationId,
            payload,
          });
          await NetworkingCoordinator.sendEnvelopeToPeer(peerId, response);
          batch = [];
        };

        for (const msg of missing) {
          if (msg.messageType === "file") continue;
          const item: SyncMessageItem = {
            messageId: msg.id,
            sequence: msg.senderSequence,
            senderId: msg.senderId,
            recipientId: msg.recipientId,
            content: msg.content ?? "",
            messageType: msg.messageType === "system" ? "system" : "text",
            createdAt: msg.createdAt,
          };
          if (
            batch.length > 0 &&
            estimateBytes([...batch, item]) > SYNC_BATCH_MAX_BYTES
          ) {
            await flushBatch();
          }
          batch.push(item);
        }
        await flushBatch();
        break;
      }

      case "SYNC_RESPONSE": {
        const parsed = syncResponsePayloadSchema.safeParse(envelope.payload);
        if (!parsed.success) return;

        const peerId = envelope.senderId;
        const conversationId = MessageRepository.getConversationId(
          selfId,
          peerId
        );

        for (const item of parsed.data.messages) {
          await MessageRepository.insertIncomingMessageIdempotent({
            id: item.messageId,
            conversationId,
            senderId: item.senderId,
            recipientId: item.recipientId,
            content: item.content,
            messageType: item.messageType,
            senderSequence: item.sequence,
            createdAt: item.createdAt,
          });
          await this.sendMessageAck(peerId, conversationId, item.messageId);
        }

        await this.refreshUiForPeer(peerId);
        break;
      }

      default:
        break;
    }
  }
}

export const SyncCoordinator = new SyncCoordinatorImpl();
