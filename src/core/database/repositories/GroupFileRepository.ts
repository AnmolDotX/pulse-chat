import { DatabaseManager } from "../DatabaseManager";
import type {
  FileChunkStatus,
  FileTransferStatus,
  GroupFileAssetRecord,
  GroupFileChunkRecord,
  GroupFileDeliveryRecord,
  GroupFileLocalStatus,
} from "../../types/models";

interface GroupFileAssetRow {
  file_id: string;
  group_id: string;
  message_id: string;
  owner_id: string;
  file_name: string;
  mime_type: string;
  file_size: number;
  checksum_sha256: string;
  chunk_size: number;
  total_chunks: number;
  transferred_chunks: number;
  local_uri: string | null;
  local_status: GroupFileLocalStatus;
  duration_ms: number | null;
  thumbnail_base64: string | null;
  created_at: number;
  updated_at: number;
  completed_at: number | null;
}

interface GroupFileDeliveryRow {
  file_id: string;
  recipient_id: string;
  next_chunk_index: number;
  transferred_chunks: number;
  transfer_status: FileTransferStatus;
  updated_at: number;
}

interface GroupFileChunkRow {
  file_id: string;
  chunk_index: number;
  byte_offset: number;
  chunk_size: number;
  checksum_sha256: string;
  status: FileChunkStatus;
  updated_at: number;
}

function mapAsset(row: GroupFileAssetRow): GroupFileAssetRecord {
  return {
    fileId: row.file_id,
    groupId: row.group_id,
    messageId: row.message_id,
    ownerId: row.owner_id,
    fileName: row.file_name,
    mimeType: row.mime_type,
    fileSize: row.file_size,
    checksumSha256: row.checksum_sha256,
    chunkSize: row.chunk_size,
    totalChunks: row.total_chunks,
    transferredChunks: row.transferred_chunks,
    localUri: row.local_uri,
    localStatus: row.local_status,
    durationMs: row.duration_ms,
    thumbnailBase64: row.thumbnail_base64,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
  };
}

function mapDelivery(row: GroupFileDeliveryRow): GroupFileDeliveryRecord {
  return {
    fileId: row.file_id,
    recipientId: row.recipient_id,
    nextChunkIndex: row.next_chunk_index,
    transferredChunks: row.transferred_chunks,
    transferStatus: row.transfer_status,
    updatedAt: row.updated_at,
  };
}

function mapChunk(row: GroupFileChunkRow): GroupFileChunkRecord {
  return {
    fileId: row.file_id,
    chunkIndex: row.chunk_index,
    byteOffset: row.byte_offset,
    chunkSize: row.chunk_size,
    checksumSha256: row.checksum_sha256,
    status: row.status,
    updatedAt: row.updated_at,
  };
}

export const GroupFileRepository = {
  async createAsset(asset: GroupFileAssetRecord): Promise<void> {
    const db = await DatabaseManager.getDatabase();
    await db.runAsync(
      `INSERT OR IGNORE INTO group_file_assets (
        file_id, group_id, message_id, owner_id, file_name, mime_type,
        file_size, checksum_sha256, chunk_size, total_chunks,
        transferred_chunks, local_uri, local_status, duration_ms,
        thumbnail_base64, created_at, updated_at, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        asset.fileId,
        asset.groupId,
        asset.messageId,
        asset.ownerId,
        asset.fileName,
        asset.mimeType,
        asset.fileSize,
        asset.checksumSha256,
        asset.chunkSize,
        asset.totalChunks,
        asset.transferredChunks,
        asset.localUri,
        asset.localStatus,
        asset.durationMs,
        asset.thumbnailBase64,
        asset.createdAt,
        asset.updatedAt,
        asset.completedAt,
      ]
    );
  },

  async getAsset(fileId: string): Promise<GroupFileAssetRecord | null> {
    const db = await DatabaseManager.getDatabase();
    const row = await db.getFirstAsync<GroupFileAssetRow>(
      "SELECT * FROM group_file_assets WHERE file_id = ?",
      [fileId]
    );
    return row ? mapAsset(row) : null;
  },

  async getAssetsByGroup(groupId: string): Promise<GroupFileAssetRecord[]> {
    const db = await DatabaseManager.getDatabase();
    const rows = await db.getAllAsync<GroupFileAssetRow>(
      "SELECT * FROM group_file_assets WHERE group_id = ? ORDER BY created_at DESC",
      [groupId]
    );
    return rows.map(mapAsset);
  },

  async updateAssetStatus(params: {
    fileId: string;
    localStatus: GroupFileLocalStatus;
    transferredChunks?: number;
    localUri?: string | null;
    completedAt?: number | null;
  }): Promise<void> {
    const db = await DatabaseManager.getDatabase();
    const now = Date.now();
    await db.runAsync(
      `UPDATE group_file_assets
       SET local_status = ?,
           transferred_chunks = COALESCE(?, transferred_chunks),
           local_uri = COALESCE(?, local_uri),
           completed_at = COALESCE(?, completed_at),
           updated_at = ?
       WHERE file_id = ?`,
      [
        params.localStatus,
        params.transferredChunks ?? null,
        params.localUri ?? null,
        params.completedAt ?? null,
        now,
        params.fileId,
      ]
    );
  },

  async getActiveAssetFileIds(): Promise<string[]> {
    const db = await DatabaseManager.getDatabase();
    const rows = await db.getAllAsync<{ file_id: string }>(
      `SELECT DISTINCT file_id FROM group_file_assets
       WHERE local_status IN ('QUEUED', 'DOWNLOADING', 'PAUSED', 'COMPLETED')
       UNION
       SELECT DISTINCT file_id FROM group_file_deliveries
       WHERE transfer_status IN ('QUEUED', 'TRANSFERRING', 'PAUSED')`
    );
    return rows.map((r) => r.file_id);
  },

  // --------------------------------------------------------------------------
  // Per-Recipient Outgoing Deliveries
  // --------------------------------------------------------------------------

  async upsertDelivery(delivery: GroupFileDeliveryRecord): Promise<void> {
    const db = await DatabaseManager.getDatabase();
    await db.runAsync(
      `INSERT INTO group_file_deliveries (
        file_id, recipient_id, next_chunk_index, transferred_chunks,
        transfer_status, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(file_id, recipient_id) DO UPDATE SET
        next_chunk_index = excluded.next_chunk_index,
        transferred_chunks = excluded.transferred_chunks,
        transfer_status = excluded.transfer_status,
        updated_at = excluded.updated_at`,
      [
        delivery.fileId,
        delivery.recipientId,
        delivery.nextChunkIndex,
        delivery.transferredChunks,
        delivery.transferStatus,
        delivery.updatedAt,
      ]
    );
  },

  async getDeliveriesForFile(
    fileId: string
  ): Promise<GroupFileDeliveryRecord[]> {
    const db = await DatabaseManager.getDatabase();
    const rows = await db.getAllAsync<GroupFileDeliveryRow>(
      "SELECT * FROM group_file_deliveries WHERE file_id = ? ORDER BY updated_at ASC",
      [fileId]
    );
    return rows.map(mapDelivery);
  },

  async getQueuedDeliveries(): Promise<GroupFileDeliveryRecord[]> {
    const db = await DatabaseManager.getDatabase();
    const rows = await db.getAllAsync<GroupFileDeliveryRow>(
      "SELECT * FROM group_file_deliveries WHERE transfer_status = 'QUEUED' ORDER BY updated_at ASC"
    );
    return rows.map(mapDelivery);
  },

  async updateDeliveryProgress(params: {
    fileId: string;
    recipientId: string;
    nextChunkIndex: number;
    transferredChunks: number;
    transferStatus: FileTransferStatus;
  }): Promise<void> {
    const db = await DatabaseManager.getDatabase();
    await db.runAsync(
      `UPDATE group_file_deliveries
       SET next_chunk_index = ?,
           transferred_chunks = ?,
           transfer_status = ?,
           updated_at = ?
       WHERE file_id = ? AND recipient_id = ?`,
      [
        params.nextChunkIndex,
        params.transferredChunks,
        params.transferStatus,
        Date.now(),
        params.fileId,
        params.recipientId,
      ]
    );
  },

  // --------------------------------------------------------------------------
  // Incoming Chunk Checkpoints
  // --------------------------------------------------------------------------

  async initChunks(chunks: GroupFileChunkRecord[]): Promise<void> {
    if (chunks.length === 0) return;
    await DatabaseManager.runInTransaction(async (db) => {
      for (const chunk of chunks) {
        await db.runAsync(
          `INSERT OR IGNORE INTO group_file_chunks (
            file_id, chunk_index, byte_offset, chunk_size,
            checksum_sha256, status, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            chunk.fileId,
            chunk.chunkIndex,
            chunk.byteOffset,
            chunk.chunkSize,
            chunk.checksumSha256,
            chunk.status,
            chunk.updatedAt,
          ]
        );
      }
    });
  },

  async getChunks(fileId: string): Promise<GroupFileChunkRecord[]> {
    const db = await DatabaseManager.getDatabase();
    const rows = await db.getAllAsync<GroupFileChunkRow>(
      "SELECT * FROM group_file_chunks WHERE file_id = ? ORDER BY chunk_index ASC",
      [fileId]
    );
    return rows.map(mapChunk);
  },

  async markChunkStatus(
    fileId: string,
    chunkIndex: number,
    status: FileChunkStatus
  ): Promise<void> {
    const db = await DatabaseManager.getDatabase();
    await db.runAsync(
      "UPDATE group_file_chunks SET status = ?, updated_at = ? WHERE file_id = ? AND chunk_index = ?",
      [status, Date.now(), fileId, chunkIndex]
    );
  },

  async deleteGroupFilesForGroup(groupId: string): Promise<void> {
    const db = await DatabaseManager.getDatabase();
    await db.runAsync("DELETE FROM group_file_assets WHERE group_id = ?", [
      groupId,
    ]);
  },
};
