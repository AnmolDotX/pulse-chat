import * as Crypto from "expo-crypto";
import { MessageRepository } from "@/core/database/repositories/MessageRepository";
import { useAppStore } from "@/core/state/appStore";
import { useChatStore } from "@/core/state/chatStore";
import type { MessageRecord } from "@/core/types/models";
import { SyncCoordinator } from "./SyncCoordinator";

export const MessagingService = {
  async sendTextMessage(
    peerUserId: string,
    rawText: string
  ): Promise<MessageRecord | null> {
    const content = rawText.trim();
    if (!content) return null;

    const selfId = useAppStore.getState().profile?.id;
    if (!selfId) {
      throw new Error("Local identity is not initialized.");
    }

    const conversationId = MessageRepository.getConversationId(
      selfId,
      peerUserId
    );
    const record = await MessageRepository.insertOutgoingMessage({
      id: Crypto.randomUUID(),
      conversationId,
      senderId: selfId,
      recipientId: peerUserId,
      content,
      messageType: "text",
      createdAt: Date.now(),
    });

    await useChatStore.getState().loadMessagesForPeer(peerUserId);
    await useChatStore.getState().refreshConversations();

    // Flush immediately if peer session is currently active; otherwise remains PENDING in SQLite outbox.
    void SyncCoordinator.flushOutboxForPeer(peerUserId);

    return record;
  },

  async markConversationRead(peerUserId: string): Promise<void> {
    const selfId = useAppStore.getState().profile?.id;
    if (!selfId) return;

    const conversationId = MessageRepository.getConversationId(
      selfId,
      peerUserId
    );
    const newlyReadIds = await MessageRepository.markIncomingConversationRead(
      conversationId,
      selfId,
      Date.now()
    );

    if (newlyReadIds.length === 0) return;

    await useChatStore.getState().refreshConversations();
    await useChatStore.getState().loadMessagesForPeer(peerUserId);

    for (const messageId of newlyReadIds) {
      await SyncCoordinator.sendReadReceipt(
        peerUserId,
        conversationId,
        messageId
      );
    }
  },

  async deleteMessage(peerUserId: string, messageId: string): Promise<void> {
    await MessageRepository.deleteMessage(messageId);
    await useChatStore.getState().loadMessagesForPeer(peerUserId);
    await useChatStore.getState().refreshConversations();
  },
};
