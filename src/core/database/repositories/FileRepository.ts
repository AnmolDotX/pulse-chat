import { DatabaseManager } from "../DatabaseManager";

/**
 * Persistence boundary for file transfer metadata & chunk checkpoints (expanded in Stage 4).
 */
export const FileRepository = {
  async getActiveTransferCount(): Promise<number> {
    const db = await DatabaseManager.getDatabase();
    const row = await db.getFirstAsync<{ count: number }>(
      "SELECT COUNT(*) as count FROM files WHERE transfer_status IN ('QUEUED', 'TRANSFERRING', 'PAUSED')"
    );
    return row?.count ?? 0;
  },
};
