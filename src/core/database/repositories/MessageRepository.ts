import type {
  AvatarType,
  MessageRecord,
  MessageStatus,
  MessageType,
} from "../../types/models";
import { DatabaseManager } from "../DatabaseManager";

interface MessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  recipient_id: string;
  message_type: MessageType;
  content: string | null;
  sender_sequence: number;
  status: MessageStatus;
  created_at: number;
  delivered_at: number | null;
  read_at: number | null;
  retry_count: number;
  last_attempt_at: number | null;
}

export interface ConversationSummary {
  peerId: string;
  conversationId: string;
  displayName: string;
  avatarType: AvatarType;
  avatarValue: string | null;
  lastSeenAt: number | null;
  lastMessageId: string | null;
  lastMessageContent: string | null;
  lastMessageSenderId: string | null;
  lastMessageStatus: MessageStatus | null;
  lastMessageAt: number | null;
  unreadCount: number;
}

interface SummaryRow {
  peer_id: string;
  display_name: string;
  avatar_type: AvatarType;
  avatar_value: string | null;
  last_seen_at: number | null;
  last_message_id: string | null;
  last_message_content: string | null;
  last_message_sender_id: string | null;
  last_message_status: MessageStatus | null;
  last_message_at: number | null;
  unread_count: number;
}

function mapRowToMessage(row: MessageRow): MessageRecord {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    recipientId: row.recipient_id,
    messageType: row.message_type,
    content: row.content,
    senderSequence: row.sender_sequence,
    status: row.status,
    createdAt: row.created_at,
    deliveredAt: row.delivered_at,
    readAt: row.read_at,
    retryCount: row.retry_count,
    lastAttemptAt: row.last_attempt_at,
  };
}

/**
 * Deterministic conversation key shared identically by both peers.
 */
export function getConversationId(selfId: string, peerId: string): string {
  return [selfId, peerId].sort().join(":");
}

/**
 * Durable SQLite repository for 1-to-1 messages, idempotent inbox writes,
 * outbox replay queries, and conversation summaries.
 */
export const MessageRepository = {
  getConversationId,

  async getMaxSequenceForSender(
    conversationId: string,
    senderId: string
  ): Promise<number> {
    const db = await DatabaseManager.getDatabase();
    const row = await db.getFirstAsync<{ max_seq: number | null }>(
      "SELECT MAX(sender_sequence) as max_seq FROM messages WHERE conversation_id = ? AND sender_id = ?",
      [conversationId, senderId]
    );
    return row?.max_seq ?? 0;
  },

  async insertOutgoingMessage(params: {
    id: string;
    conversationId: string;
    senderId: string;
    recipientId: string;
    content: string;
    messageType?: "text" | "system";
    createdAt?: number;
  }): Promise<MessageRecord> {
    const db = await DatabaseManager.getDatabase();
    const now = params.createdAt ?? Date.now();
    const messageType = params.messageType ?? "text";

    let insertedRecord: MessageRecord | null = null;

    await db.withTransactionAsync(async () => {
      const seqRow = await db.getFirstAsync<{ max_seq: number | null }>(
        "SELECT MAX(sender_sequence) as max_seq FROM messages WHERE conversation_id = ? AND sender_id = ?",
        [params.conversationId, params.senderId]
      );
      const nextSequence = (seqRow?.max_seq ?? 0) + 1;

      await db.runAsync(
        `INSERT INTO messages (
          id, conversation_id, sender_id, recipient_id, message_type,
          content, sender_sequence, status, created_at, delivered_at, read_at,
          retry_count, last_attempt_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, NULL, NULL, 0, NULL)`,
        [
          params.id,
          params.conversationId,
          params.senderId,
          params.recipientId,
          messageType,
          params.content,
          nextSequence,
          now,
        ]
      );

      insertedRecord = {
        id: params.id,
        conversationId: params.conversationId,
        senderId: params.senderId,
        recipientId: params.recipientId,
        messageType,
        content: params.content,
        senderSequence: nextSequence,
        status: "PENDING",
        createdAt: now,
        deliveredAt: null,
        readAt: null,
        retryCount: 0,
        lastAttemptAt: null,
      };
    });

    if (!insertedRecord) {
      throw new Error("Failed to persist outgoing message.");
    }
    return insertedRecord;
  },

  async insertIncomingMessageIdempotent(params: {
    id: string;
    conversationId: string;
    senderId: string;
    recipientId: string;
    content: string;
    messageType?: "text" | "system";
    senderSequence: number;
    createdAt: number;
  }): Promise<{ inserted: boolean; record: MessageRecord }> {
    const db = await DatabaseManager.getDatabase();
    const messageType = params.messageType ?? "text";
    const deliveredAt = Date.now();

    let result: { inserted: boolean; record: MessageRecord } | null = null;

    await db.withTransactionAsync(async () => {
      const existing = await db.getFirstAsync<MessageRow>(
        "SELECT * FROM messages WHERE id = ? LIMIT 1",
        [params.id]
      );
      if (existing) {
        result = { inserted: false, record: mapRowToMessage(existing) };
        return;
      }

      // Guard against duplicate (sender_id, conversation_id, sender_sequence)
      const existingSeq = await db.getFirstAsync<MessageRow>(
        "SELECT * FROM messages WHERE sender_id = ? AND conversation_id = ? AND sender_sequence = ? LIMIT 1",
        [params.senderId, params.conversationId, params.senderSequence]
      );
      if (existingSeq) {
        result = { inserted: false, record: mapRowToMessage(existingSeq) };
        return;
      }

      await db.runAsync(
        `INSERT INTO messages (
          id, conversation_id, sender_id, recipient_id, message_type,
          content, sender_sequence, status, created_at, delivered_at, read_at,
          retry_count, last_attempt_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'DELIVERED', ?, ?, NULL, 0, NULL)`,
        [
          params.id,
          params.conversationId,
          params.senderId,
          params.recipientId,
          messageType,
          params.content,
          params.senderSequence,
          params.createdAt,
          deliveredAt,
        ]
      );

      result = {
        inserted: true,
        record: {
          id: params.id,
          conversationId: params.conversationId,
          senderId: params.senderId,
          recipientId: params.recipientId,
          messageType,
          content: params.content,
          senderSequence: params.senderSequence,
          status: "DELIVERED",
          createdAt: params.createdAt,
          deliveredAt,
          readAt: null,
          retryCount: 0,
          lastAttemptAt: null,
        },
      };
    });

    if (!result) {
      throw new Error("Failed to persist incoming message.");
    }
    return result;
  },

  async markDelivered(messageId: string, deliveredAt: number): Promise<void> {
    const db = await DatabaseManager.getDatabase();
    await db.runAsync(
      `UPDATE messages
       SET status = 'DELIVERED',
           delivered_at = COALESCE(delivered_at, ?)
       WHERE id = ? AND status = 'PENDING'`,
      [deliveredAt, messageId]
    );
  },

  async markRead(messageId: string, readAt: number): Promise<void> {
    const db = await DatabaseManager.getDatabase();
    await db.runAsync(
      `UPDATE messages
       SET status = 'READ',
           delivered_at = COALESCE(delivered_at, ?),
           read_at = COALESCE(read_at, ?)
       WHERE id = ? AND status IN ('PENDING', 'DELIVERED')`,
      [readAt, readAt, messageId]
    );
  },

  async markIncomingConversationRead(
    conversationId: string,
    selfId: string,
    readAt: number
  ): Promise<string[]> {
    const db = await DatabaseManager.getDatabase();
    let messageIds: string[] = [];

    await db.withTransactionAsync(async () => {
      const rows = await db.getAllAsync<{ id: string }>(
        "SELECT id FROM messages WHERE conversation_id = ? AND recipient_id = ? AND status != 'READ'",
        [conversationId, selfId]
      );
      if (rows.length === 0) return;

      messageIds = rows.map((r) => r.id);
      await db.runAsync(
        `UPDATE messages
         SET status = 'READ',
             read_at = COALESCE(read_at, ?)
         WHERE conversation_id = ? AND recipient_id = ? AND status != 'READ'`,
        [readAt, conversationId, selfId]
      );
    });

    return messageIds;
  },

  async getConversationMessages(
    conversationId: string,
    limit = 100,
    offset = 0
  ): Promise<MessageRecord[]> {
    const db = await DatabaseManager.getDatabase();
    const rows = await db.getAllAsync<MessageRow>(
      `SELECT * FROM messages
       WHERE conversation_id = ?
       ORDER BY created_at ASC, sender_sequence ASC
       LIMIT ? OFFSET ?`,
      [conversationId, limit, offset]
    );
    return rows.map(mapRowToMessage);
  },

  async getPendingOutboxForRecipient(
    recipientId: string
  ): Promise<MessageRecord[]> {
    const db = await DatabaseManager.getDatabase();
    const rows = await db.getAllAsync<MessageRow>(
      `SELECT * FROM messages
       WHERE recipient_id = ? AND status = 'PENDING'
       ORDER BY created_at ASC, sender_sequence ASC`,
      [recipientId]
    );
    return rows.map(mapRowToMessage);
  },

  async getMessagesAfterSequence(
    conversationId: string,
    senderId: string,
    afterSequence: number
  ): Promise<MessageRecord[]> {
    const db = await DatabaseManager.getDatabase();
    const rows = await db.getAllAsync<MessageRow>(
      `SELECT * FROM messages
       WHERE conversation_id = ? AND sender_id = ? AND sender_sequence > ?
       ORDER BY sender_sequence ASC`,
      [conversationId, senderId, afterSequence]
    );
    return rows.map(mapRowToMessage);
  },

  async getConversationSummaries(
    selfId: string
  ): Promise<ConversationSummary[]> {
    const db = await DatabaseManager.getDatabase();
    const rows = await db.getAllAsync<SummaryRow>(
      `SELECT
        u.id AS peer_id,
        u.display_name AS display_name,
        u.avatar_type AS avatar_type,
        u.avatar_value AS avatar_value,
        u.last_seen_at AS last_seen_at,
        (
          SELECT m.id FROM messages m
          WHERE m.conversation_id = CASE WHEN ? < u.id THEN ? || ':' || u.id ELSE u.id || ':' || ? END
          ORDER BY m.created_at DESC, m.sender_sequence DESC
          LIMIT 1
        ) AS last_message_id,
        (
          SELECT m.content FROM messages m
          WHERE m.conversation_id = CASE WHEN ? < u.id THEN ? || ':' || u.id ELSE u.id || ':' || ? END
          ORDER BY m.created_at DESC, m.sender_sequence DESC
          LIMIT 1
        ) AS last_message_content,
        (
          SELECT m.sender_id FROM messages m
          WHERE m.conversation_id = CASE WHEN ? < u.id THEN ? || ':' || u.id ELSE u.id || ':' || ? END
          ORDER BY m.created_at DESC, m.sender_sequence DESC
          LIMIT 1
        ) AS last_message_sender_id,
        (
          SELECT m.status FROM messages m
          WHERE m.conversation_id = CASE WHEN ? < u.id THEN ? || ':' || u.id ELSE u.id || ':' || ? END
          ORDER BY m.created_at DESC, m.sender_sequence DESC
          LIMIT 1
        ) AS last_message_status,
        (
          SELECT m.created_at FROM messages m
          WHERE m.conversation_id = CASE WHEN ? < u.id THEN ? || ':' || u.id ELSE u.id || ':' || ? END
          ORDER BY m.created_at DESC, m.sender_sequence DESC
          LIMIT 1
        ) AS last_message_at,
        (
          SELECT COUNT(*) FROM messages m
          WHERE m.conversation_id = CASE WHEN ? < u.id THEN ? || ':' || u.id ELSE u.id || ':' || ? END
            AND m.recipient_id = ?
            AND m.status != 'READ'
        ) AS unread_count
      FROM users u
      WHERE u.is_self = 0 AND u.is_trusted = 1
      ORDER BY COALESCE(last_message_at, u.last_seen_at, u.updated_at) DESC`,
      [
        selfId,
        selfId,
        selfId,
        selfId,
        selfId,
        selfId,
        selfId,
        selfId,
        selfId,
        selfId,
        selfId,
        selfId,
        selfId,
        selfId,
        selfId,
        selfId,
        selfId,
        selfId,
        selfId,
      ]
    );

    return rows.map((row) => ({
      peerId: row.peer_id,
      conversationId: getConversationId(selfId, row.peer_id),
      displayName: row.display_name,
      avatarType: row.avatar_type,
      avatarValue: row.avatar_value,
      lastSeenAt: row.last_seen_at,
      lastMessageId: row.last_message_id,
      lastMessageContent: row.last_message_content,
      lastMessageSenderId: row.last_message_sender_id,
      lastMessageStatus: row.last_message_status,
      lastMessageAt: row.last_message_at,
      unreadCount: row.unread_count ?? 0,
    }));
  },

  async countByConversation(conversationId: string): Promise<number> {
    const db = await DatabaseManager.getDatabase();
    const row = await db.getFirstAsync<{ count: number }>(
      "SELECT COUNT(*) as count FROM messages WHERE conversation_id = ?",
      [conversationId]
    );
    return row?.count ?? 0;
  },

  async getPendingCount(): Promise<number> {
    const db = await DatabaseManager.getDatabase();
    const row = await db.getFirstAsync<{ count: number }>(
      "SELECT COUNT(*) as count FROM messages WHERE status = 'PENDING'"
    );
    return row?.count ?? 0;
  },

  async hasMessageId(id: string): Promise<boolean> {
    const db = await DatabaseManager.getDatabase();
    const row = await db.getFirstAsync<{ id: string }>(
      "SELECT id FROM messages WHERE id = ? LIMIT 1",
      [id]
    );
    return Boolean(row);
  },

  async deleteMessage(messageId: string): Promise<void> {
    const db = await DatabaseManager.getDatabase();
    await db.runAsync("DELETE FROM messages WHERE id = ?", [messageId]);
  },
};
