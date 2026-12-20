import type { MessageRecord } from "../../types/models";
import { DatabaseManager } from "../DatabaseManager";

/**
 * Persistence boundary for durable chat messages (expanded in Stage 3).
 */
export const MessageRepository = {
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
    const row = await db.getFirstAsync<Pick<MessageRecord, "id">>(
      "SELECT id FROM messages WHERE id = ? LIMIT 1",
      [id]
    );
    return Boolean(row);
  },
};
