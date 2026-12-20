import type {
  FileChunkRecord,
  FileChunkStatus,
  FileDirection,
  FileRecord,
  FileTransferStatus,
} from "../../types/models";
import { DatabaseManager } from "../DatabaseManager";

interface FileRow {
  id: string;
  owner_id: string;
  recipient_id: string;
  message_id: string | null;
  file_name: string;
  mime_type: string;
  file_size: number;
  local_uri: string;
  checksum_sha256: string;
  chunk_size: number;
  total_chunks: number;
  transferred_chunks: number;
  direction: FileDirection;
  transfer_status: FileTransferStatus;
  created_at: number;
  updated_at: number;
  completed_at: number | null;
}

interface FileChunkRow {
  id: string;
  file_id: string;
  chunk_index: number;
  byte_offset: number;
  chunk_size: number;
  checksum_sha256: string;
  status: FileChunkStatus;
  updated_at: number;
}

function mapFileRow(row: FileRow): FileRecord {
  return {
    id: row.id,
    ownerId: row.owner_id,
    recipientId: row.recipient_id,
    messageId: row.message_id,
    fileName: row.file_name,
    mimeType: row.mime_type,
    fileSize: row.file_size,
    localUri: row.local_uri,
    checksumSha256: row.checksum_sha256,
    chunkSize: row.chunk_size,
    totalChunks: row.total_chunks,
    transferredChunks: row.transferred_chunks,
    direction: row.direction,
    transferStatus: row.transfer_status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
  };
}

function mapChunkRow(row: FileChunkRow): FileChunkRecord {
  return {
    id: row.id,
    fileId: row.file_id,
    chunkIndex: row.chunk_index,
    byteOffset: row.byte_offset,
    chunkSize: row.chunk_size,
    checksumSha256: row.checksum_sha256,
    status: row.status,
    updatedAt: row.updated_at,
  };
}

/**
 * Persistence boundary for file transfer metadata & per-chunk resume checkpoints.
 */
export const FileRepository = {
  async createFileWithChunks(params: {
    id: string;
    ownerId: string;
    recipientId: string;
    messageId: string | null;
    fileName: string;
    mimeType: string;
    fileSize: number;
    localUri: string;
    checksumSha256: string;
    chunkSize: number;
    totalChunks: number;
    direction: FileDirection;
    transferStatus: FileTransferStatus;
  }): Promise<FileRecord> {
    const now = Date.now();

    await DatabaseManager.runInTransaction(async (db) => {
      await db.runAsync(
        `INSERT OR REPLACE INTO files (
          id, owner_id, recipient_id, message_id, file_name, mime_type,
          file_size, local_uri, checksum_sha256, chunk_size, total_chunks,
          transferred_chunks, direction, transfer_status, created_at, updated_at, completed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, NULL)`,
        [
          params.id,
          params.ownerId,
          params.recipientId,
          params.messageId,
          params.fileName,
          params.mimeType,
          params.fileSize,
          params.localUri,
          params.checksumSha256,
          params.chunkSize,
          params.totalChunks,
          params.direction,
          params.transferStatus,
          now,
          now,
        ]
      );

      for (let index = 0; index < params.totalChunks; index++) {
        const byteOffset = index * params.chunkSize;
        const size = Math.min(
          params.chunkSize,
          Math.max(0, params.fileSize - byteOffset)
        );
        await db.runAsync(
          `INSERT OR IGNORE INTO file_chunks (
            id, file_id, chunk_index, byte_offset, chunk_size,
            checksum_sha256, status, updated_at
          ) VALUES (?, ?, ?, ?, ?, '', 'PENDING', ?)`,
          [`${params.id}:${index}`, params.id, index, byteOffset, size, now]
        );
      }
    });

    return {
      id: params.id,
      ownerId: params.ownerId,
      recipientId: params.recipientId,
      messageId: params.messageId,
      fileName: params.fileName,
      mimeType: params.mimeType,
      fileSize: params.fileSize,
      localUri: params.localUri,
      checksumSha256: params.checksumSha256,
      chunkSize: params.chunkSize,
      totalChunks: params.totalChunks,
      transferredChunks: 0,
      direction: params.direction,
      transferStatus: params.transferStatus,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
    };
  },

  async getFileById(fileId: string): Promise<FileRecord | null> {
    const db = await DatabaseManager.getDatabase();
    const row = await db.getFirstAsync<FileRow>(
      "SELECT * FROM files WHERE id = ? LIMIT 1",
      [fileId]
    );
    return row ? mapFileRow(row) : null;
  },

  async getFileByMessageId(messageId: string): Promise<FileRecord | null> {
    const db = await DatabaseManager.getDatabase();
    const row = await db.getFirstAsync<FileRow>(
      "SELECT * FROM files WHERE message_id = ? LIMIT 1",
      [messageId]
    );
    return row ? mapFileRow(row) : null;
  },

  async getAllFiles(): Promise<FileRecord[]> {
    const db = await DatabaseManager.getDatabase();
    const rows = await db.getAllAsync<FileRow>(
      "SELECT * FROM files ORDER BY updated_at DESC"
    );
    return rows.map(mapFileRow);
  },

  async getResumableFilesForPeer(peerId: string): Promise<FileRecord[]> {
    const db = await DatabaseManager.getDatabase();
    const rows = await db.getAllAsync<FileRow>(
      `SELECT * FROM files
       WHERE (owner_id = ? OR recipient_id = ?)
         AND transfer_status IN ('QUEUED', 'TRANSFERRING')
       ORDER BY created_at ASC`,
      [peerId, peerId]
    );
    return rows.map(mapFileRow);
  },

  async getNextPendingChunk(fileId: string): Promise<FileChunkRecord | null> {
    const db = await DatabaseManager.getDatabase();
    const row = await db.getFirstAsync<FileChunkRow>(
      `SELECT * FROM file_chunks
       WHERE file_id = ? AND status != 'COMPLETED'
       ORDER BY chunk_index ASC
       LIMIT 1`,
      [fileId]
    );
    return row ? mapChunkRow(row) : null;
  },

  async getFirstIncompleteChunkIndex(fileId: string): Promise<number> {
    const next = await this.getNextPendingChunk(fileId);
    if (next) return next.chunkIndex;
    const file = await this.getFileById(fileId);
    return file?.totalChunks ?? 0;
  },

  async markChunkStatus(
    fileId: string,
    chunkIndex: number,
    status: FileChunkStatus,
    checksumSha256?: string
  ): Promise<void> {
    const db = await DatabaseManager.getDatabase();
    const now = Date.now();
    if (checksumSha256 !== undefined) {
      await db.runAsync(
        `UPDATE file_chunks
         SET status = ?, checksum_sha256 = ?, updated_at = ?
         WHERE file_id = ? AND chunk_index = ?`,
        [status, checksumSha256, now, fileId, chunkIndex]
      );
      return;
    }
    await db.runAsync(
      `UPDATE file_chunks
       SET status = ?, updated_at = ?
       WHERE file_id = ? AND chunk_index = ?`,
      [status, now, fileId, chunkIndex]
    );
  },

  async markChunkCompleted(
    fileId: string,
    chunkIndex: number,
    checksumSha256?: string
  ): Promise<{ transferredChunks: number; totalChunks: number }> {
    const now = Date.now();
    return DatabaseManager.runInTransaction(async (db) => {
      if (checksumSha256 !== undefined) {
        await db.runAsync(
          `UPDATE file_chunks
           SET status = 'COMPLETED', checksum_sha256 = ?, updated_at = ?
           WHERE file_id = ? AND chunk_index = ?`,
          [checksumSha256, now, fileId, chunkIndex]
        );
      } else {
        await db.runAsync(
          `UPDATE file_chunks
           SET status = 'COMPLETED', updated_at = ?
           WHERE file_id = ? AND chunk_index = ?`,
          [now, fileId, chunkIndex]
        );
      }

      const countRow = await db.getFirstAsync<{ completed: number }>(
        "SELECT COUNT(*) as completed FROM file_chunks WHERE file_id = ? AND status = 'COMPLETED'",
        [fileId]
      );
      const transferredChunks = countRow?.completed ?? 0;

      const fileRow = await db.getFirstAsync<{ total_chunks: number }>(
        "SELECT total_chunks FROM files WHERE id = ? LIMIT 1",
        [fileId]
      );
      const totalChunks = fileRow?.total_chunks ?? 0;

      await db.runAsync(
        "UPDATE files SET transferred_chunks = ?, updated_at = ? WHERE id = ?",
        [transferredChunks, now, fileId]
      );

      return { transferredChunks, totalChunks };
    });
  },

  async resetChunksFrom(fileId: string, fromChunkIndex: number): Promise<void> {
    const now = Date.now();
    await DatabaseManager.runInTransaction(async (db) => {
      await db.runAsync(
        `UPDATE file_chunks
         SET status = 'COMPLETED', updated_at = ?
         WHERE file_id = ? AND chunk_index < ?`,
        [now, fileId, fromChunkIndex]
      );
      await db.runAsync(
        `UPDATE file_chunks
         SET status = 'PENDING', updated_at = ?
         WHERE file_id = ? AND chunk_index >= ?`,
        [now, fileId, fromChunkIndex]
      );
      await db.runAsync(
        "UPDATE files SET transferred_chunks = ?, updated_at = ? WHERE id = ?",
        [fromChunkIndex, now, fileId]
      );
    });
  },

  async updateTransferStatus(
    fileId: string,
    status: FileTransferStatus
  ): Promise<void> {
    const db = await DatabaseManager.getDatabase();
    const now = Date.now();
    await db.runAsync(
      "UPDATE files SET transfer_status = ?, updated_at = ? WHERE id = ?",
      [status, now, fileId]
    );
  },

  async markFileCompleted(fileId: string, localUri?: string): Promise<void> {
    const db = await DatabaseManager.getDatabase();
    const now = Date.now();
    if (localUri !== undefined) {
      await db.runAsync(
        `UPDATE files
         SET transfer_status = 'COMPLETED',
             local_uri = ?,
             transferred_chunks = total_chunks,
             completed_at = ?,
             updated_at = ?
         WHERE id = ?`,
        [localUri, now, now, fileId]
      );
      return;
    }
    await db.runAsync(
      `UPDATE files
       SET transfer_status = 'COMPLETED',
           transferred_chunks = total_chunks,
           completed_at = ?,
           updated_at = ?
       WHERE id = ?`,
      [now, now, fileId]
    );
  },

  async getActiveTransferCount(): Promise<number> {
    const db = await DatabaseManager.getDatabase();
    const row = await db.getFirstAsync<{ count: number }>(
      "SELECT COUNT(*) as count FROM files WHERE transfer_status IN ('QUEUED', 'TRANSFERRING', 'PAUSED')"
    );
    return row?.count ?? 0;
  },

  async deleteFileRecord(fileId: string): Promise<void> {
    const db = await DatabaseManager.getDatabase();
    await db.runAsync("DELETE FROM files WHERE id = ?", [fileId]);
  },
};
