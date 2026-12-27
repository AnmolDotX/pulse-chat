import type { AvatarType, LocalProfile, PeerUser } from "../../types/models";
import { DatabaseManager } from "../DatabaseManager";

interface UserRow {
  id: string;
  display_name: string;
  avatar_type: AvatarType;
  avatar_value: string | null;
  public_key: string | null;
  is_self: number;
  is_trusted: number;
  last_seen_at: number | null;
  created_at: number;
  updated_at: number;
}

function mapRowToLocalProfile(row: UserRow): LocalProfile {
  return {
    id: row.id,
    displayName: row.display_name,
    avatarType: row.avatar_type,
    avatarValue: row.avatar_value,
    publicKey: row.public_key ?? "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapRowToPeerUser(row: UserRow): PeerUser {
  return {
    id: row.id,
    displayName: row.display_name,
    avatarType: row.avatar_type,
    avatarValue: row.avatar_value,
    publicKey: row.public_key,
    isTrusted: row.is_trusted === 1,
    lastSeenAt: row.last_seen_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const UserRepository = {
  async getSelfProfile(): Promise<LocalProfile | null> {
    const db = await DatabaseManager.getDatabase();
    const row = await db.getFirstAsync<UserRow>(
      "SELECT * FROM users WHERE is_self = 1 LIMIT 1"
    );
    return row ? mapRowToLocalProfile(row) : null;
  },

  async createSelfProfile(profile: LocalProfile): Promise<LocalProfile> {
    const db = await DatabaseManager.getDatabase();
    await db.runAsync(
      `INSERT INTO users (
        id, display_name, avatar_type, avatar_value, public_key,
        is_self, is_trusted, last_seen_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 1, 1, NULL, ?, ?)`,
      [
        profile.id,
        profile.displayName,
        profile.avatarType,
        profile.avatarValue,
        profile.publicKey,
        profile.createdAt,
        profile.updatedAt,
      ]
    );
    return profile;
  },

  async updateSelfProfile(updates: {
    displayName: string;
    avatarType: AvatarType;
    avatarValue: string | null;
  }): Promise<LocalProfile> {
    const db = await DatabaseManager.getDatabase();
    const now = Date.now();
    await db.runAsync(
      `UPDATE users
       SET display_name = ?, avatar_type = ?, avatar_value = ?, updated_at = ?
       WHERE is_self = 1`,
      [updates.displayName, updates.avatarType, updates.avatarValue, now]
    );
    const updated = await this.getSelfProfile();
    if (!updated) {
      throw new Error("Self profile not found after update");
    }
    return updated;
  },

  async upsertPeer(peer: PeerUser): Promise<void> {
    const db = await DatabaseManager.getDatabase();
    await db.runAsync(
      `INSERT INTO users (
        id, display_name, avatar_type, avatar_value, public_key,
        is_self, is_trusted, last_seen_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        display_name = excluded.display_name,
        avatar_type = excluded.avatar_type,
        avatar_value = excluded.avatar_value,
        public_key = COALESCE(excluded.public_key, users.public_key),
        is_trusted = excluded.is_trusted,
        last_seen_at = excluded.last_seen_at,
        created_at = CASE WHEN users.is_trusted = 0 AND excluded.is_trusted = 1 THEN excluded.created_at ELSE users.created_at END,
        updated_at = excluded.updated_at`,
      [
        peer.id,
        peer.displayName,
        peer.avatarType,
        peer.avatarValue,
        peer.publicKey,
        peer.isTrusted ? 1 : 0,
        peer.lastSeenAt,
        peer.createdAt,
        peer.updatedAt,
      ]
    );
  },

  async getTrustedPeers(): Promise<PeerUser[]> {
    const db = await DatabaseManager.getDatabase();
    const rows = await db.getAllAsync<UserRow>(
      "SELECT * FROM users WHERE is_self = 0 AND is_trusted = 1 ORDER BY COALESCE(last_seen_at, updated_at) DESC"
    );
    return rows.map(mapRowToPeerUser);
  },

  async revokePeerTrust(peerId: string): Promise<void> {
    const db = await DatabaseManager.getDatabase();
    const now = Date.now();
    await db.runAsync(
      "UPDATE users SET is_trusted = 0, updated_at = ? WHERE id = ? AND is_self = 0",
      [now, peerId]
    );
  },

  async deletePeer(peerId: string): Promise<void> {
    await DatabaseManager.runInTransaction(async (db) => {
      // Delete dependent records first to satisfy foreign_keys = ON.
      // file_chunks rows cascade automatically when their parent file is deleted.
      await db.runAsync(
        "DELETE FROM files WHERE owner_id = ? OR recipient_id = ?",
        [peerId, peerId]
      );
      await db.runAsync(
        "DELETE FROM messages WHERE sender_id = ? OR recipient_id = ?",
        [peerId, peerId]
      );
      await db.runAsync("DELETE FROM users WHERE id = ? AND is_self = 0", [
        peerId,
      ]);
    });
  },
};
