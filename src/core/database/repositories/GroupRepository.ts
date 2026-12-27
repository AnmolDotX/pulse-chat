import type { SQLiteDatabase } from "expo-sqlite";
import { DatabaseManager } from "../DatabaseManager";
import type {
  AvatarType,
  GroupEventRecord,
  GroupInvitePolicy,
  GroupLifecycleEventType,
  GroupLocalStatus,
  GroupMemberRecord,
  GroupMemberState,
  GroupMessageRecord,
  GroupReceiptRecord,
  GroupReceiptStatus,
  GroupReceiptSummary,
  GroupRecord,
  GroupRole,
  GroupSummary,
  GroupTrustSource,
  MessageType,
} from "../../types/models";

// ============================================================================
// Raw SQLite Row Types & Mappers
// ============================================================================

interface GroupRow {
  id: string;
  name: string;
  avatar_type: AvatarType;
  avatar_value: string | null;
  creator_id: string;
  invite_policy: GroupInvitePolicy;
  local_status: GroupLocalStatus;
  invited_by: string | null;
  membership_epoch: number;
  meta_lamport_ts: number;
  meta_updated_by: string;
  lamport_clock: number;
  is_muted: number;
  created_at: number;
  updated_at: number;
}

interface GroupMemberRow {
  group_id: string;
  user_id: string;
  display_name: string;
  avatar_type: AvatarType;
  avatar_value: string | null;
  public_key: string;
  trust_source: GroupTrustSource;
  key_mismatch_warning: number;
  role: GroupRole;
  state: GroupMemberState;
  state_epoch: number;
  state_lamport_ts: number;
  updated_by: string;
  last_event_id: string;
  invite_delivered: number;
  joined_at: number | null;
  updated_at: number;
}

interface GroupEventRow {
  event_id: string;
  group_id: string;
  event_type: GroupLifecycleEventType;
  actor_id: string;
  target_user_id: string | null;
  member_epoch: number;
  lamport_ts: number;
  created_at: number;
  data_json: string;
  origin_signature: string;
}

interface GroupMessageRow {
  id: string;
  group_id: string;
  sender_id: string;
  sender_seq: number;
  lamport_ts: number;
  message_type: MessageType;
  content: string | null;
  file_id: string | null;
  origin_signature: string;
  received_via_relay: number;
  local_read_at: number | null;
  created_at: number;
  received_at: number;
}

interface GroupReceiptRow {
  message_id: string;
  group_id: string;
  recipient_id: string;
  status: GroupReceiptStatus;
  delivered_at: number | null;
  read_at: number | null;
  updated_at: number;
}

function mapGroup(row: GroupRow): GroupRecord {
  return {
    id: row.id,
    name: row.name,
    avatarType: row.avatar_type,
    avatarValue: row.avatar_value,
    creatorId: row.creator_id,
    invitePolicy: row.invite_policy,
    localStatus: row.local_status,
    invitedBy: row.invited_by,
    membershipEpoch: row.membership_epoch,
    metaLamportTs: row.meta_lamport_ts,
    metaUpdatedBy: row.meta_updated_by,
    lamportClock: row.lamport_clock,
    isMuted: row.is_muted === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapMember(row: GroupMemberRow): GroupMemberRecord {
  return {
    groupId: row.group_id,
    userId: row.user_id,
    displayName: row.display_name,
    avatarType: row.avatar_type,
    avatarValue: row.avatar_value,
    publicKey: row.public_key,
    trustSource: row.trust_source,
    keyMismatchWarning: row.key_mismatch_warning === 1,
    role: row.role,
    state: row.state,
    stateEpoch: row.state_epoch,
    stateLamportTs: row.state_lamport_ts,
    updatedBy: row.updated_by,
    lastEventId: row.last_event_id,
    inviteDelivered: row.invite_delivered === 1,
    joinedAt: row.joined_at,
    updatedAt: row.updated_at,
  };
}

function mapEvent(row: GroupEventRow): GroupEventRecord {
  return {
    eventId: row.event_id,
    groupId: row.group_id,
    eventType: row.event_type,
    actorId: row.actor_id,
    targetUserId: row.target_user_id,
    memberEpoch: row.member_epoch,
    lamportTs: row.lamport_ts,
    createdAt: row.created_at,
    dataJson: row.data_json,
    originSignature: row.origin_signature,
  };
}

function mapMessage(row: GroupMessageRow): GroupMessageRecord {
  return {
    id: row.id,
    groupId: row.group_id,
    senderId: row.sender_id,
    senderSeq: row.sender_seq,
    lamportTs: row.lamport_ts,
    messageType: row.message_type,
    content: row.content,
    fileId: row.file_id,
    originSignature: row.origin_signature,
    receivedViaRelay: row.received_via_relay === 1,
    localReadAt: row.local_read_at,
    createdAt: row.created_at,
    receivedAt: row.received_at,
  };
}

function mapReceipt(row: GroupReceiptRow): GroupReceiptRecord {
  return {
    messageId: row.message_id,
    groupId: row.group_id,
    recipientId: row.recipient_id,
    status: row.status,
    deliveredAt: row.delivered_at,
    readAt: row.read_at,
    updatedAt: row.updated_at,
  };
}

// ============================================================================
// Pure CRDT Join-Semilattice Merge (Anti-Resurrection Guarantee)
// ============================================================================

const STATE_PRECEDENCE: Record<GroupMemberState, number> = {
  INVITED: 1,
  ACTIVE: 2,
  DECLINED: 3,
  LEFT: 4,
  REMOVED: 5,
};

export interface ComparableMemberState {
  state: GroupMemberState;
  stateEpoch: number;
  stateLamportTs: number;
  lastEventId: string;
}

/**
 * Commutative, associative, idempotent merge between a local and remote
 * member state. Returns true when `remote` should overwrite `local`.
 */
export function shouldRemoteMemberWin(
  local: ComparableMemberState,
  remote: ComparableMemberState
): boolean {
  if (remote.stateEpoch !== local.stateEpoch) {
    return remote.stateEpoch > local.stateEpoch;
  }
  if (remote.stateLamportTs !== local.stateLamportTs) {
    return remote.stateLamportTs > local.stateLamportTs;
  }
  const localRank = STATE_PRECEDENCE[local.state];
  const remoteRank = STATE_PRECEDENCE[remote.state];
  if (remoteRank !== localRank) {
    return remoteRank > localRank;
  }
  return remote.lastEventId > local.lastEventId;
}

export function mergeMemberRow(
  local: GroupMemberRecord | null,
  remote: GroupMemberRecord
): GroupMemberRecord {
  if (!local) return remote;
  return shouldRemoteMemberWin(local, remote) ? remote : local;
}

// ============================================================================
// Repository Input / Output Types
// ============================================================================

export interface VectorClockSnapshot {
  vectorClock: Record<string, number>;
  missingSeqs: Record<string, number[]>;
}

const MAX_MISSING_SEQS_PER_MEMBER = 32;

async function upsertMemberInternal(
  db: SQLiteDatabase,
  member: GroupMemberRecord
): Promise<boolean> {
  const existingRow = await db.getFirstAsync<GroupMemberRow>(
    "SELECT * FROM group_members WHERE group_id = ? AND user_id = ?",
    [member.groupId, member.userId]
  );
  const existing = existingRow ? mapMember(existingRow) : null;

  if (existing && !shouldRemoteMemberWin(existing, member)) {
    return false;
  }

  // Preserve local trustSource downgrade/upgrade safety & mismatch flags when appropriate.
  const preservedTrust: GroupTrustSource =
    existing?.trustSource === "SELF"
      ? "SELF"
      : existing?.trustSource === "DIRECT_TOFU" &&
          member.trustSource === "GROUP_INTRODUCED"
        ? "DIRECT_TOFU"
        : member.trustSource;

  const keyMismatch =
    existing && existing.publicKey !== member.publicKey
      ? 1
      : existing?.keyMismatchWarning || member.keyMismatchWarning
        ? 1
        : 0;

  await db.runAsync(
    `INSERT INTO group_members (
      group_id, user_id, display_name, avatar_type, avatar_value, public_key,
      trust_source, key_mismatch_warning, role, state, state_epoch,
      state_lamport_ts, updated_by, last_event_id, invite_delivered,
      joined_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(group_id, user_id) DO UPDATE SET
      display_name = excluded.display_name,
      avatar_type = excluded.avatar_type,
      avatar_value = excluded.avatar_value,
      public_key = excluded.public_key,
      trust_source = excluded.trust_source,
      key_mismatch_warning = excluded.key_mismatch_warning,
      role = excluded.role,
      state = excluded.state,
      state_epoch = excluded.state_epoch,
      state_lamport_ts = excluded.state_lamport_ts,
      updated_by = excluded.updated_by,
      last_event_id = excluded.last_event_id,
      invite_delivered = CASE
        WHEN group_members.state_epoch = excluded.state_epoch
          THEN MAX(group_members.invite_delivered, excluded.invite_delivered)
        ELSE excluded.invite_delivered
      END,
      joined_at = COALESCE(excluded.joined_at, group_members.joined_at),
      updated_at = excluded.updated_at`,
    [
      member.groupId,
      member.userId,
      member.displayName,
      member.avatarType,
      member.avatarValue,
      member.publicKey,
      preservedTrust,
      keyMismatch,
      member.role,
      member.state,
      member.stateEpoch,
      member.stateLamportTs,
      member.updatedBy,
      member.lastEventId,
      member.inviteDelivered ? 1 : 0,
      member.joinedAt,
      member.updatedAt,
    ]
  );

  return true;
}

// ============================================================================
// GroupRepository
// ============================================================================

export const GroupRepository = {
  async createGroupWithMembers(params: {
    group: GroupRecord;
    members: GroupMemberRecord[];
    createEvent: GroupEventRecord;
  }): Promise<void> {
    await DatabaseManager.runInTransaction(async (db) => {
      const { group, members, createEvent } = params;
      await db.runAsync(
        `INSERT INTO groups (
          id, name, avatar_type, avatar_value, creator_id, invite_policy,
          local_status, invited_by, membership_epoch, meta_lamport_ts,
          meta_updated_by, lamport_clock, is_muted, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO NOTHING`,
        [
          group.id,
          group.name,
          group.avatarType,
          group.avatarValue,
          group.creatorId,
          group.invitePolicy,
          group.localStatus,
          group.invitedBy,
          group.membershipEpoch,
          group.metaLamportTs,
          group.metaUpdatedBy,
          group.lamportClock,
          group.isMuted ? 1 : 0,
          group.createdAt,
          group.updatedAt,
        ]
      );

      for (const member of members) {
        await upsertMemberInternal(db, member);
      }

      await db.runAsync(
        `INSERT OR IGNORE INTO group_events (
          event_id, group_id, event_type, actor_id, target_user_id,
          member_epoch, lamport_ts, created_at, data_json, origin_signature
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          createEvent.eventId,
          createEvent.groupId,
          createEvent.eventType,
          createEvent.actorId,
          createEvent.targetUserId,
          createEvent.memberEpoch,
          createEvent.lamportTs,
          createEvent.createdAt,
          createEvent.dataJson,
          createEvent.originSignature,
        ]
      );
    });
  },

  async getGroupById(groupId: string): Promise<GroupRecord | null> {
    const db = await DatabaseManager.getDatabase();
    const row = await db.getFirstAsync<GroupRow>(
      "SELECT * FROM groups WHERE id = ?",
      [groupId]
    );
    return row ? mapGroup(row) : null;
  },

  async getGroupsByStatus(
    statuses: GroupLocalStatus[]
  ): Promise<GroupRecord[]> {
    if (statuses.length === 0) return [];
    const db = await DatabaseManager.getDatabase();
    const placeholders = statuses.map(() => "?").join(", ");
    const rows = await db.getAllAsync<GroupRow>(
      `SELECT * FROM groups WHERE local_status IN (${placeholders}) ORDER BY updated_at DESC`,
      statuses
    );
    return rows.map(mapGroup);
  },

  async getPendingInvites(): Promise<GroupRecord[]> {
    return this.getGroupsByStatus(["INVITED"]);
  },

  async getGroupSummaries(): Promise<GroupSummary[]> {
    const db = await DatabaseManager.getDatabase();
    const groupRows = await db.getAllAsync<GroupRow>(
      "SELECT * FROM groups WHERE local_status IN ('ACTIVE', 'LEFT', 'REMOVED') ORDER BY updated_at DESC"
    );

    const summaries: GroupSummary[] = [];
    for (const grow of groupRows) {
      const group = mapGroup(grow);
      const memberCountRow = await db.getFirstAsync<{ cnt: number }>(
        "SELECT COUNT(*) as cnt FROM group_members WHERE group_id = ? AND state = 'ACTIVE'",
        [group.id]
      );
      const unreadRow = await db.getFirstAsync<{ cnt: number }>(
        "SELECT COUNT(*) as cnt FROM group_messages WHERE group_id = ? AND local_read_at IS NULL AND message_type != 'system'",
        [group.id]
      );
      const lastMsgRow = await db.getFirstAsync<GroupMessageRow>(
        `SELECT * FROM group_messages
         WHERE group_id = ?
         ORDER BY lamport_ts DESC, created_at DESC, id DESC
         LIMIT 1`,
        [group.id]
      );

      let lastMessageSenderName: string | null = null;
      if (lastMsgRow) {
        const senderRow = await db.getFirstAsync<{ display_name: string }>(
          "SELECT display_name FROM group_members WHERE group_id = ? AND user_id = ?",
          [group.id, lastMsgRow.sender_id]
        );
        lastMessageSenderName = senderRow?.display_name ?? null;
      }

      summaries.push({
        group,
        activeMemberCount: memberCountRow?.cnt ?? 0,
        unreadCount: unreadRow?.cnt ?? 0,
        lastMessage: lastMsgRow ? mapMessage(lastMsgRow) : null,
        lastMessageSenderName,
      });
    }

    return summaries;
  },

  async updateGroupMetadataLww(params: {
    groupId: string;
    name: string;
    avatarType: AvatarType;
    avatarValue: string | null;
    invitePolicy: GroupInvitePolicy;
    metaLamportTs: number;
    metaUpdatedBy: string;
    updatedAt: number;
  }): Promise<boolean> {
    return DatabaseManager.runInTransaction(async (db) => {
      const current = await db.getFirstAsync<GroupRow>(
        "SELECT * FROM groups WHERE id = ?",
        [params.groupId]
      );
      if (!current) return false;

      const remoteWins =
        params.metaLamportTs > current.meta_lamport_ts ||
        (params.metaLamportTs === current.meta_lamport_ts &&
          params.metaUpdatedBy > current.meta_updated_by);

      if (!remoteWins) return false;

      await db.runAsync(
        `UPDATE groups SET
          name = ?,
          avatar_type = ?,
          avatar_value = ?,
          invite_policy = ?,
          meta_lamport_ts = ?,
          meta_updated_by = ?,
          lamport_clock = MAX(lamport_clock, ?),
          updated_at = MAX(updated_at, ?)
         WHERE id = ?`,
        [
          params.name,
          params.avatarType,
          params.avatarValue,
          params.invitePolicy,
          params.metaLamportTs,
          params.metaUpdatedBy,
          params.metaLamportTs,
          params.updatedAt,
          params.groupId,
        ]
      );
      return true;
    });
  },

  async setGroupLocalStatus(
    groupId: string,
    status: GroupLocalStatus,
    updatedAt: number = Date.now()
  ): Promise<void> {
    const db = await DatabaseManager.getDatabase();
    await db.runAsync(
      "UPDATE groups SET local_status = ?, updated_at = MAX(updated_at, ?) WHERE id = ?",
      [status, updatedAt, groupId]
    );
  },

  async setGroupMuted(groupId: string, isMuted: boolean): Promise<void> {
    const db = await DatabaseManager.getDatabase();
    await db.runAsync(
      "UPDATE groups SET is_muted = ? WHERE id = ?",
      [isMuted ? 1 : 0, groupId]
    );
  },

  async deleteGroupLocal(groupId: string): Promise<void> {
    const db = await DatabaseManager.getDatabase();
    await db.runAsync("DELETE FROM groups WHERE id = ?", [groupId]);
  },

  async incrementMembershipEpoch(
    groupId: string,
    updatedAt: number = Date.now()
  ): Promise<number> {
    return DatabaseManager.runInTransaction(async (db) => {
      await db.runAsync(
        "UPDATE groups SET membership_epoch = membership_epoch + 1, updated_at = MAX(updated_at, ?) WHERE id = ?",
        [updatedAt, groupId]
      );
      const row = await db.getFirstAsync<{ membership_epoch: number }>(
        "SELECT membership_epoch FROM groups WHERE id = ?",
        [groupId]
      );
      return row?.membership_epoch ?? 1;
    });
  },

  // --------------------------------------------------------------------------
  // Members & Events
  // --------------------------------------------------------------------------

  async getMembers(groupId: string): Promise<GroupMemberRecord[]> {
    const db = await DatabaseManager.getDatabase();
    const rows = await db.getAllAsync<GroupMemberRow>(
      `SELECT * FROM group_members
       WHERE group_id = ?
       ORDER BY
         CASE state
           WHEN 'ACTIVE' THEN 1
           WHEN 'INVITED' THEN 2
           WHEN 'DECLINED' THEN 3
           WHEN 'LEFT' THEN 4
           WHEN 'REMOVED' THEN 5
         END ASC,
         display_name ASC`,
      [groupId]
    );
    return rows.map(mapMember);
  },

  async getActiveMembers(groupId: string): Promise<GroupMemberRecord[]> {
    const db = await DatabaseManager.getDatabase();
    const rows = await db.getAllAsync<GroupMemberRow>(
      "SELECT * FROM group_members WHERE group_id = ? AND state = 'ACTIVE' ORDER BY display_name ASC",
      [groupId]
    );
    return rows.map(mapMember);
  },

  async getMember(
    groupId: string,
    userId: string
  ): Promise<GroupMemberRecord | null> {
    const db = await DatabaseManager.getDatabase();
    const row = await db.getFirstAsync<GroupMemberRow>(
      "SELECT * FROM group_members WHERE group_id = ? AND user_id = ?",
      [groupId, userId]
    );
    return row ? mapMember(row) : null;
  },

  async upsertMemberWithCrdt(member: GroupMemberRecord): Promise<boolean> {
    return DatabaseManager.runInTransaction(async (db) => {
      const changed = await upsertMemberInternal(db, member);
      if (changed) {
        await db.runAsync(
          `UPDATE groups
           SET membership_epoch = membership_epoch + 1,
               lamport_clock = MAX(lamport_clock, ?),
               updated_at = MAX(updated_at, ?)
           WHERE id = ?`,
          [member.stateLamportTs, member.updatedAt, member.groupId]
        );
      }
      return changed;
    });
  },

  async recordGroupEvent(event: GroupEventRecord): Promise<boolean> {
    return DatabaseManager.runInTransaction(async (db) => {
      const result = await db.runAsync(
        `INSERT OR IGNORE INTO group_events (
          event_id, group_id, event_type, actor_id, target_user_id,
          member_epoch, lamport_ts, created_at, data_json, origin_signature
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          event.eventId,
          event.groupId,
          event.eventType,
          event.actorId,
          event.targetUserId,
          event.memberEpoch,
          event.lamportTs,
          event.createdAt,
          event.dataJson,
          event.originSignature,
        ]
      );
      if (result.changes > 0) {
        await db.runAsync(
          "UPDATE groups SET lamport_clock = MAX(lamport_clock, ?) WHERE id = ?",
          [event.lamportTs, event.groupId]
        );
      }
      return result.changes > 0;
    });
  },

  async getGroupEvents(
    groupId: string,
    limit: number = 100
  ): Promise<GroupEventRecord[]> {
    const db = await DatabaseManager.getDatabase();
    const rows = await db.getAllAsync<GroupEventRow>(
      "SELECT * FROM group_events WHERE group_id = ? ORDER BY lamport_ts ASC, event_id ASC LIMIT ?",
      [groupId, limit]
    );
    return rows.map(mapEvent);
  },

  async getPendingInvitesForPeer(peerUserId: string): Promise<GroupRecord[]> {
    const db = await DatabaseManager.getDatabase();
    const rows = await db.getAllAsync<GroupRow>(
      `SELECT g.* FROM groups g
       INNER JOIN group_members gm ON gm.group_id = g.id
       WHERE gm.user_id = ?
         AND gm.state = 'INVITED'
         AND gm.invite_delivered = 0
         AND g.local_status = 'ACTIVE'`,
      [peerUserId]
    );
    return rows.map(mapGroup);
  },

  async markInviteDelivered(
    groupId: string,
    peerUserId: string
  ): Promise<void> {
    const db = await DatabaseManager.getDatabase();
    await db.runAsync(
      "UPDATE group_members SET invite_delivered = 1 WHERE group_id = ? AND user_id = ?",
      [groupId, peerUserId]
    );
  },

  async getSharedActiveGroupsWithPeer(
    peerUserId: string
  ): Promise<GroupRecord[]> {
    const db = await DatabaseManager.getDatabase();
    const rows = await db.getAllAsync<GroupRow>(
      `SELECT g.* FROM groups g
       INNER JOIN group_members gm ON gm.group_id = g.id
       WHERE g.local_status = 'ACTIVE'
         AND gm.user_id = ?
         AND gm.state IN ('ACTIVE', 'INVITED')`,
      [peerUserId]
    );
    return rows.map(mapGroup);
  },

  async findKnownGroupMemberByHint(
    idHint: string
  ): Promise<GroupMemberRecord | null> {
    const db = await DatabaseManager.getDatabase();
    const normalized = idHint.toLowerCase();
    const row = await db.getFirstAsync<GroupMemberRow>(
      `SELECT gm.* FROM group_members gm
       INNER JOIN groups g ON g.id = gm.group_id
       WHERE g.local_status = 'ACTIVE'
         AND gm.state = 'ACTIVE'
         AND LOWER(SUBSTR(gm.user_id, 1, 8)) = ?
       LIMIT 1`,
      [normalized]
    );
    return row ? mapMember(row) : null;
  },

  async setMemberKeyMismatchWarning(
    groupId: string,
    userId: string,
    hasMismatch: boolean
  ): Promise<void> {
    const db = await DatabaseManager.getDatabase();
    await db.runAsync(
      "UPDATE group_members SET key_mismatch_warning = ? WHERE group_id = ? AND user_id = ?",
      [hasMismatch ? 1 : 0, groupId, userId]
    );
  },

  async downgradePeerTrustSourceToGroupIntroduced(
    peerUserId: string
  ): Promise<number> {
    const db = await DatabaseManager.getDatabase();
    const result = await db.runAsync(
      "UPDATE group_members SET trust_source = 'GROUP_INTRODUCED' WHERE user_id = ? AND trust_source = 'DIRECT_TOFU'",
      [peerUserId]
    );
    return result.changes;
  },

  async upgradePeerTrustSourceToDirectTofu(
    peerUserId: string
  ): Promise<number> {
    const db = await DatabaseManager.getDatabase();
    const result = await db.runAsync(
      "UPDATE group_members SET trust_source = 'DIRECT_TOFU', key_mismatch_warning = 0 WHERE user_id = ? AND trust_source = 'GROUP_INTRODUCED'",
      [peerUserId]
    );
    return result.changes;
  },

  async clearMemberKeyMismatchWarningForPeer(
    peerUserId: string
  ): Promise<void> {
    const db = await DatabaseManager.getDatabase();
    await db.runAsync(
      "UPDATE group_members SET key_mismatch_warning = 0 WHERE user_id = ?",
      [peerUserId]
    );
  },

  // --------------------------------------------------------------------------
  // Lamport Clock & Messaging
  // --------------------------------------------------------------------------

  async allocateLocalMessageMeta(
    groupId: string,
    selfId: string
  ): Promise<{ lamportTs: number; senderSeq: number }> {
    return DatabaseManager.runInTransaction(async (db) => {
      const groupRow = await db.getFirstAsync<{ lamport_clock: number }>(
        "SELECT lamport_clock FROM groups WHERE id = ?",
        [groupId]
      );
      const seqRow = await db.getFirstAsync<{ max_seq: number | null }>(
        "SELECT MAX(sender_seq) as max_seq FROM group_messages WHERE group_id = ? AND sender_id = ?",
        [groupId, selfId]
      );

      const lamportTs = (groupRow?.lamport_clock ?? 0) + 1;
      const senderSeq = (seqRow?.max_seq ?? 0) + 1;

      await db.runAsync(
        "UPDATE groups SET lamport_clock = ?, updated_at = MAX(updated_at, ?) WHERE id = ?",
        [lamportTs, Date.now(), groupId]
      );

      return { lamportTs, senderSeq };
    });
  },

  async advanceLamportClock(
    groupId: string,
    remoteLamportTs: number
  ): Promise<number> {
    return DatabaseManager.runInTransaction(async (db) => {
      const row = await db.getFirstAsync<{ lamport_clock: number }>(
        "SELECT lamport_clock FROM groups WHERE id = ?",
        [groupId]
      );
      const next = Math.max(row?.lamport_clock ?? 0, remoteLamportTs) + 1;
      await db.runAsync(
        "UPDATE groups SET lamport_clock = ? WHERE id = ?",
        [next, groupId]
      );
      return next;
    });
  },

  async insertGroupMessageIdempotent(
    message: GroupMessageRecord,
    recipientIdsForOutbox?: string[]
  ): Promise<{ inserted: boolean; record: GroupMessageRecord | null }> {
    return DatabaseManager.runInTransaction(async (db) => {
      const result = await db.runAsync(
        `INSERT OR IGNORE INTO group_messages (
          id, group_id, sender_id, sender_seq, lamport_ts, message_type,
          content, file_id, origin_signature, received_via_relay,
          local_read_at, created_at, received_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          message.id,
          message.groupId,
          message.senderId,
          message.senderSeq,
          message.lamportTs,
          message.messageType,
          message.content,
          message.fileId,
          message.originSignature,
          message.receivedViaRelay ? 1 : 0,
          message.localReadAt,
          message.createdAt,
          message.receivedAt,
        ]
      );

      const inserted = result.changes > 0;
      if (inserted) {
        await db.runAsync(
          `UPDATE groups
           SET lamport_clock = MAX(lamport_clock, ?),
               updated_at = MAX(updated_at, ?)
           WHERE id = ?`,
          [message.lamportTs, message.createdAt, message.groupId]
        );

        if (recipientIdsForOutbox && recipientIdsForOutbox.length > 0) {
          const now = Date.now();
          for (const recipientId of recipientIdsForOutbox) {
            await db.runAsync(
              `INSERT OR IGNORE INTO group_message_receipts (
                message_id, group_id, recipient_id, status, delivered_at, read_at, updated_at
              ) VALUES (?, ?, ?, 'PENDING', NULL, NULL, ?)`,
              [message.id, message.groupId, recipientId, now]
            );
          }
        }
      }

      const row = await db.getFirstAsync<GroupMessageRow>(
        "SELECT * FROM group_messages WHERE id = ? OR (group_id = ? AND sender_id = ? AND sender_seq = ?) LIMIT 1",
        [message.id, message.groupId, message.senderId, message.senderSeq]
      );

      return { inserted, record: row ? mapMessage(row) : null };
    });
  },

  async getGroupMessages(
    groupId: string,
    limit: number = 300
  ): Promise<GroupMessageRecord[]> {
    const db = await DatabaseManager.getDatabase();
    const rows = await db.getAllAsync<GroupMessageRow>(
      `SELECT * FROM (
         SELECT * FROM group_messages
         WHERE group_id = ?
         ORDER BY lamport_ts DESC, created_at DESC, id DESC
         LIMIT ?
       )
       ORDER BY lamport_ts ASC, created_at ASC, id ASC`,
      [groupId, limit]
    );
    return rows.map(mapMessage);
  },

  async getGroupMessageById(
    messageId: string
  ): Promise<GroupMessageRecord | null> {
    const db = await DatabaseManager.getDatabase();
    const row = await db.getFirstAsync<GroupMessageRow>(
      "SELECT * FROM group_messages WHERE id = ?",
      [messageId]
    );
    return row ? mapMessage(row) : null;
  },

  // --------------------------------------------------------------------------
  // Contiguous Vector Clock & Gossip Delta Queries
  // --------------------------------------------------------------------------

  async computeVectorClock(groupId: string): Promise<VectorClockSnapshot> {
    const db = await DatabaseManager.getDatabase();
    const rows = await db.getAllAsync<{ sender_id: string; sender_seq: number }>(
      "SELECT sender_id, sender_seq FROM group_messages WHERE group_id = ? ORDER BY sender_id ASC, sender_seq ASC",
      [groupId]
    );

    const vectorClock: Record<string, number> = {};
    const missingSeqs: Record<string, number[]> = {};

    const members = await db.getAllAsync<{ user_id: string }>(
      "SELECT user_id FROM group_members WHERE group_id = ?",
      [groupId]
    );
    for (const m of members) {
      vectorClock[m.user_id] = 0;
    }

    const seqsBySender = new Map<string, number[]>();
    for (const row of rows) {
      let arr = seqsBySender.get(row.sender_id);
      if (!arr) {
        arr = [];
        seqsBySender.set(row.sender_id, arr);
      }
      arr.push(row.sender_seq);
    }

    for (const [senderId, seqs] of seqsBySender.entries()) {
      let exactContiguous = 0;
      const seqSet = new Set(seqs);
      const maxSeq = seqs[seqs.length - 1] ?? 0;
      while (seqSet.has(exactContiguous + 1)) {
        exactContiguous += 1;
      }

      const exactGaps: number[] = [];
      for (
        let candidate = exactContiguous + 1;
        candidate <= maxSeq && exactGaps.length < MAX_MISSING_SEQS_PER_MEMBER;
        candidate++
      ) {
        if (!seqSet.has(candidate)) {
          exactGaps.push(candidate);
        }
      }

      vectorClock[senderId] = exactContiguous;
      if (exactGaps.length > 0) {
        missingSeqs[senderId] = exactGaps;
      }
    }

    return { vectorClock, missingSeqs };
  },

  async getMissingMessagesForPeer(
    groupId: string,
    peerVectorClock: Record<string, number>,
    peerMissingSeqs: Record<string, number[]> = {}
  ): Promise<GroupMessageRecord[]> {
    const db = await DatabaseManager.getDatabase();
    const senderRows = await db.getAllAsync<{ sender_id: string }>(
      "SELECT DISTINCT sender_id FROM group_messages WHERE group_id = ?",
      [groupId]
    );

    const results: GroupMessageRecord[] = [];
    for (const { sender_id } of senderRows) {
      const peerContiguous = peerVectorClock[sender_id] ?? 0;
      const gaps = peerMissingSeqs[sender_id] ?? [];

      let rows: GroupMessageRow[];
      if (gaps.length > 0) {
        const placeholders = gaps.map(() => "?").join(", ");
        rows = await db.getAllAsync<GroupMessageRow>(
          `SELECT * FROM group_messages
           WHERE group_id = ?
             AND sender_id = ?
             AND (sender_seq > ? OR sender_seq IN (${placeholders}))
           ORDER BY lamport_ts ASC, sender_seq ASC`,
          [groupId, sender_id, peerContiguous, ...gaps]
        );
      } else {
        rows = await db.getAllAsync<GroupMessageRow>(
          `SELECT * FROM group_messages
           WHERE group_id = ?
             AND sender_id = ?
             AND sender_seq > ?
           ORDER BY lamport_ts ASC, sender_seq ASC`,
          [groupId, sender_id, peerContiguous]
        );
      }

      for (const r of rows) {
        results.push(mapMessage(r));
      }
    }

    results.sort((a, b) => {
      if (a.lamportTs !== b.lamportTs) return a.lamportTs - b.lamportTs;
      if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
      return a.id.localeCompare(b.id);
    });

    return results;
  },

  // --------------------------------------------------------------------------
  // Monotonic Per-Member Receipts & Read Watermarks
  // --------------------------------------------------------------------------

  async initializeReceipts(
    groupId: string,
    messageId: string,
    recipientIds: string[],
    now: number = Date.now()
  ): Promise<void> {
    if (recipientIds.length === 0) return;
    await DatabaseManager.runInTransaction(async (db) => {
      for (const recipientId of recipientIds) {
        await db.runAsync(
          `INSERT OR IGNORE INTO group_message_receipts (
            message_id, group_id, recipient_id, status, delivered_at, read_at, updated_at
          ) VALUES (?, ?, ?, 'PENDING', NULL, NULL, ?)`,
          [messageId, groupId, recipientId, now]
        );
      }
    });
  },

  async markReceiptsDelivered(
    groupId: string,
    recipientId: string,
    messageIds: string[],
    deliveredAt: number = Date.now()
  ): Promise<void> {
    if (messageIds.length === 0) return;
    await DatabaseManager.runInTransaction(async (db) => {
      const placeholders = messageIds.map(() => "?").join(", ");
      await db.runAsync(
        `UPDATE group_message_receipts
         SET status = 'DELIVERED',
             delivered_at = COALESCE(delivered_at, ?),
             updated_at = ?
         WHERE group_id = ?
           AND recipient_id = ?
           AND status = 'PENDING'
           AND message_id IN (${placeholders})`,
        [deliveredAt, deliveredAt, groupId, recipientId, ...messageIds]
      );
    });
  },

  async markReceiptsDeliveredUpToSeq(
    groupId: string,
    senderId: string,
    recipientId: string,
    maxContiguousSeq: number,
    deliveredAt: number = Date.now()
  ): Promise<void> {
    if (maxContiguousSeq <= 0) return;
    const db = await DatabaseManager.getDatabase();
    await db.runAsync(
      `UPDATE group_message_receipts
       SET status = 'DELIVERED',
           delivered_at = COALESCE(delivered_at, ?),
           updated_at = ?
       WHERE group_id = ?
         AND recipient_id = ?
         AND status = 'PENDING'
         AND message_id IN (
           SELECT id FROM group_messages
           WHERE group_id = ? AND sender_id = ? AND sender_seq <= ?
         )`,
      [
        deliveredAt,
        deliveredAt,
        groupId,
        recipientId,
        groupId,
        senderId,
        maxContiguousSeq,
      ]
    );
  },

  async markReceiptsReadUpToWatermarks(
    groupId: string,
    readerId: string,
    readWatermarks: Record<string, number>,
    readAt: number = Date.now()
  ): Promise<void> {
    const entries = Object.entries(readWatermarks).filter(([, seq]) => seq > 0);
    if (entries.length === 0) return;

    await DatabaseManager.runInTransaction(async (db) => {
      for (const [senderId, maxSeq] of entries) {
        await db.runAsync(
          `UPDATE group_message_receipts
           SET status = 'READ',
               delivered_at = COALESCE(delivered_at, ?),
               read_at = COALESCE(read_at, ?),
               updated_at = ?
           WHERE group_id = ?
             AND recipient_id = ?
             AND status IN ('PENDING', 'DELIVERED')
             AND message_id IN (
               SELECT id FROM group_messages
               WHERE group_id = ? AND sender_id = ? AND sender_seq <= ?
             )`,
          [readAt, readAt, readAt, groupId, readerId, groupId, senderId, maxSeq]
        );
      }
    });
  },

  async markGroupMessagesLocallyRead(
    groupId: string,
    readAt: number = Date.now()
  ): Promise<Record<string, number>> {
    return DatabaseManager.runInTransaction(async (db) => {
      await db.runAsync(
        "UPDATE group_messages SET local_read_at = ? WHERE group_id = ? AND local_read_at IS NULL",
        [readAt, groupId]
      );

      const rows = await db.getAllAsync<{
        sender_id: string;
        sender_seq: number;
      }>(
        "SELECT sender_id, sender_seq FROM group_messages WHERE group_id = ? AND local_read_at IS NOT NULL ORDER BY sender_id ASC, sender_seq ASC",
        [groupId]
      );

      const watermarks: Record<string, number> = {};
      const bySender = new Map<string, Set<number>>();
      for (const r of rows) {
        let s = bySender.get(r.sender_id);
        if (!s) {
          s = new Set();
          bySender.set(r.sender_id, s);
        }
        s.add(r.sender_seq);
      }

      for (const [senderId, seqSet] of bySender.entries()) {
        let contiguous = 0;
        while (seqSet.has(contiguous + 1)) {
          contiguous += 1;
        }
        if (contiguous > 0) {
          watermarks[senderId] = contiguous;
        }
      }

      return watermarks;
    });
  },

  async getReceiptSummariesForGroup(
    groupId: string
  ): Promise<Record<string, GroupReceiptSummary>> {
    const db = await DatabaseManager.getDatabase();
    const rows = await db.getAllAsync<{
      message_id: string;
      total_cnt: number;
      delivered_cnt: number;
      read_cnt: number;
    }>(
      `SELECT
         message_id,
         COUNT(*) as total_cnt,
         SUM(CASE WHEN status IN ('DELIVERED', 'READ') THEN 1 ELSE 0 END) as delivered_cnt,
         SUM(CASE WHEN status = 'READ' THEN 1 ELSE 0 END) as read_cnt
       FROM group_message_receipts
       WHERE group_id = ?
       GROUP BY message_id`,
      [groupId]
    );

    const map: Record<string, GroupReceiptSummary> = {};
    for (const r of rows) {
      map[r.message_id] = {
        totalRecipients: r.total_cnt,
        deliveredCount: r.delivered_cnt ?? 0,
        readCount: r.read_cnt ?? 0,
      };
    }
    return map;
  },

  async getReceiptsForMessage(
    messageId: string
  ): Promise<GroupReceiptRecord[]> {
    const db = await DatabaseManager.getDatabase();
    const rows = await db.getAllAsync<GroupReceiptRow>(
      "SELECT * FROM group_message_receipts WHERE message_id = ? ORDER BY status DESC, updated_at DESC",
      [messageId]
    );
    return rows.map(mapReceipt);
  },
};
