import type { SQLiteDatabase } from "expo-sqlite";

export const DATABASE_VERSION = 2;

const MIGRATION_V1_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  avatar_type TEXT NOT NULL DEFAULT 'emoji'
    CHECK (avatar_type IN ('emoji', 'image')),
  avatar_value TEXT,
  public_key TEXT,
  is_self INTEGER NOT NULL DEFAULT 0
    CHECK (is_self IN (0, 1)),
  is_trusted INTEGER NOT NULL DEFAULT 1
    CHECK (is_trusted IN (0, 1)),
  last_seen_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_single_self
ON users(is_self)
WHERE is_self = 1;

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  recipient_id TEXT NOT NULL,
  message_type TEXT NOT NULL DEFAULT 'text'
    CHECK (message_type IN ('text', 'file', 'system')),
  content TEXT,
  sender_sequence INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'DELIVERED', 'READ', 'FAILED')),
  created_at INTEGER NOT NULL,
  delivered_at INTEGER,
  read_at INTEGER,
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_attempt_at INTEGER,
  FOREIGN KEY (sender_id) REFERENCES users(id),
  FOREIGN KEY (recipient_id) REFERENCES users(id),
  UNIQUE(sender_id, conversation_id, sender_sequence)
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation
ON messages(conversation_id, created_at);

CREATE INDEX IF NOT EXISTS idx_messages_outbox
ON messages(status, created_at);

CREATE INDEX IF NOT EXISTS idx_messages_recipient
ON messages(recipient_id, status);

CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  recipient_id TEXT NOT NULL,
  message_id TEXT,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size INTEGER NOT NULL,
  local_uri TEXT NOT NULL,
  checksum_sha256 TEXT NOT NULL,
  chunk_size INTEGER NOT NULL DEFAULT 262144,
  total_chunks INTEGER NOT NULL,
  transferred_chunks INTEGER NOT NULL DEFAULT 0,
  direction TEXT NOT NULL
    CHECK (direction IN ('OUTGOING', 'INCOMING')),
  transfer_status TEXT NOT NULL DEFAULT 'QUEUED'
    CHECK (transfer_status IN (
      'QUEUED',
      'TRANSFERRING',
      'PAUSED',
      'COMPLETED',
      'FAILED',
      'CANCELLED'
    )),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  completed_at INTEGER,
  FOREIGN KEY (owner_id) REFERENCES users(id),
  FOREIGN KEY (recipient_id) REFERENCES users(id),
  FOREIGN KEY (message_id) REFERENCES messages(id)
);

CREATE INDEX IF NOT EXISTS idx_files_transfer_status
ON files(transfer_status, updated_at);

CREATE TABLE IF NOT EXISTS file_chunks (
  id TEXT PRIMARY KEY,
  file_id TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  byte_offset INTEGER NOT NULL,
  chunk_size INTEGER NOT NULL,
  checksum_sha256 TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'IN_FLIGHT', 'COMPLETED')),
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE,
  UNIQUE(file_id, chunk_index)
);
`;

const MIGRATION_V2_SQL = `
-- 1. Persistent & ephemeral offline groups
CREATE TABLE IF NOT EXISTS groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  avatar_type TEXT NOT NULL DEFAULT 'emoji'
    CHECK (avatar_type IN ('emoji', 'image')),
  avatar_value TEXT,
  creator_id TEXT NOT NULL,
  invite_policy TEXT NOT NULL DEFAULT 'ADMIN_ONLY'
    CHECK (invite_policy IN ('ADMIN_ONLY', 'OPEN')),
  local_status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (local_status IN ('INVITED', 'ACTIVE', 'LEFT', 'REMOVED', 'DECLINED')),
  invited_by TEXT,
  membership_epoch INTEGER NOT NULL DEFAULT 1,
  meta_lamport_ts INTEGER NOT NULL DEFAULT 0,
  meta_updated_by TEXT NOT NULL,
  lamport_clock INTEGER NOT NULL DEFAULT 0,
  is_muted INTEGER NOT NULL DEFAULT 0
    CHECK (is_muted IN (0, 1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_groups_status_updated
ON groups(local_status, updated_at DESC);

-- 2. CRDT membership & tombstone roster (never hard-delete departed/removed rows)
-- Note: intentionally no FK to users(id) so UserRepository.deletePeer() never crashes.
CREATE TABLE IF NOT EXISTS group_members (
  group_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  avatar_type TEXT NOT NULL DEFAULT 'emoji'
    CHECK (avatar_type IN ('emoji', 'image')),
  avatar_value TEXT,
  public_key TEXT NOT NULL,
  trust_source TEXT NOT NULL DEFAULT 'DIRECT_TOFU'
    CHECK (trust_source IN ('SELF', 'DIRECT_TOFU', 'GROUP_INTRODUCED')),
  key_mismatch_warning INTEGER NOT NULL DEFAULT 0
    CHECK (key_mismatch_warning IN (0, 1)),
  role TEXT NOT NULL DEFAULT 'MEMBER'
    CHECK (role IN ('CREATOR', 'ADMIN', 'MEMBER')),
  state TEXT NOT NULL DEFAULT 'INVITED'
    CHECK (state IN ('INVITED', 'ACTIVE', 'LEFT', 'REMOVED', 'DECLINED')),
  state_epoch INTEGER NOT NULL DEFAULT 1,
  state_lamport_ts INTEGER NOT NULL DEFAULT 0,
  updated_by TEXT NOT NULL,
  last_event_id TEXT NOT NULL,
  invite_delivered INTEGER NOT NULL DEFAULT 0
    CHECK (invite_delivered IN (0, 1)),
  joined_at INTEGER,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (group_id, user_id),
  FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_group_members_user
ON group_members(user_id, state);

CREATE INDEX IF NOT EXISTS idx_group_members_pending_invites
ON group_members(user_id, state, invite_delivered)
WHERE state = 'INVITED' AND invite_delivered = 0;

-- 3. Immutable signed membership & metadata event log (gossip proof store)
CREATE TABLE IF NOT EXISTS group_events (
  event_id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL,
  event_type TEXT NOT NULL
    CHECK (event_type IN (
      'GROUP_CREATE',
      'GROUP_MEMBER_ADD',
      'GROUP_INVITE_ACCEPT',
      'GROUP_INVITE_DECLINE',
      'GROUP_MEMBER_LEAVE',
      'GROUP_MEMBER_REMOVE',
      'GROUP_META_UPDATE'
    )),
  actor_id TEXT NOT NULL,
  target_user_id TEXT,
  member_epoch INTEGER NOT NULL DEFAULT 0,
  lamport_ts INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  data_json TEXT NOT NULL,
  origin_signature TEXT NOT NULL,
  FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_group_events_group_lamport
ON group_events(group_id, lamport_ts ASC);

-- 4. Group messages (deduped by PK id AND (group_id, sender_id, sender_seq))
CREATE TABLE IF NOT EXISTS group_messages (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  sender_seq INTEGER NOT NULL,
  lamport_ts INTEGER NOT NULL,
  message_type TEXT NOT NULL DEFAULT 'text'
    CHECK (message_type IN ('text', 'file', 'system')),
  content TEXT,
  file_id TEXT,
  origin_signature TEXT NOT NULL,
  received_via_relay INTEGER NOT NULL DEFAULT 0
    CHECK (received_via_relay IN (0, 1)),
  local_read_at INTEGER,
  created_at INTEGER NOT NULL,
  received_at INTEGER NOT NULL,
  FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE,
  UNIQUE(group_id, sender_id, sender_seq)
);

CREATE INDEX IF NOT EXISTS idx_group_messages_order
ON group_messages(group_id, lamport_ts ASC, created_at ASC, id ASC);

CREATE INDEX IF NOT EXISTS idx_group_messages_vector
ON group_messages(group_id, sender_id, sender_seq ASC);

CREATE INDEX IF NOT EXISTS idx_group_messages_unread
ON group_messages(group_id, local_read_at)
WHERE local_read_at IS NULL;

-- 5. Per-recipient delivery & read receipt tracking
CREATE TABLE IF NOT EXISTS group_message_receipts (
  message_id TEXT NOT NULL,
  group_id TEXT NOT NULL,
  recipient_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'DELIVERED', 'READ')),
  delivered_at INTEGER,
  read_at INTEGER,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (message_id, recipient_id),
  FOREIGN KEY (message_id) REFERENCES group_messages(id) ON DELETE CASCADE,
  FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_group_receipts_pending_peer
ON group_message_receipts(recipient_id, group_id, status)
WHERE status = 'PENDING';

CREATE INDEX IF NOT EXISTS idx_group_receipts_group_status
ON group_message_receipts(group_id, message_id, status);

-- 6. Single-copy local file asset metadata for group media
CREATE TABLE IF NOT EXISTS group_file_assets (
  file_id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size INTEGER NOT NULL,
  checksum_sha256 TEXT NOT NULL,
  chunk_size INTEGER NOT NULL DEFAULT 262144,
  total_chunks INTEGER NOT NULL,
  transferred_chunks INTEGER NOT NULL DEFAULT 0,
  local_uri TEXT,
  local_status TEXT NOT NULL DEFAULT 'AVAILABLE_REMOTE'
    CHECK (local_status IN (
      'AVAILABLE_REMOTE',
      'QUEUED',
      'DOWNLOADING',
      'PAUSED',
      'COMPLETED',
      'FAILED',
      'CANCELLED'
    )),
  duration_ms INTEGER,
  thumbnail_base64 TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  completed_at INTEGER,
  FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE,
  FOREIGN KEY (message_id) REFERENCES group_messages(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_group_file_assets_group
ON group_file_assets(group_id, local_status);

-- 7. Per-recipient upload progress when fanning out one prepared file
CREATE TABLE IF NOT EXISTS group_file_deliveries (
  file_id TEXT NOT NULL,
  recipient_id TEXT NOT NULL,
  next_chunk_index INTEGER NOT NULL DEFAULT 0,
  transferred_chunks INTEGER NOT NULL DEFAULT 0,
  transfer_status TEXT NOT NULL DEFAULT 'QUEUED'
    CHECK (transfer_status IN (
      'QUEUED',
      'TRANSFERRING',
      'PAUSED',
      'COMPLETED',
      'FAILED',
      'CANCELLED'
    )),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (file_id, recipient_id),
  FOREIGN KEY (file_id) REFERENCES group_file_assets(file_id) ON DELETE CASCADE
);

-- 8. Incoming chunk checkpoints for group file downloads
CREATE TABLE IF NOT EXISTS group_file_chunks (
  file_id TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  byte_offset INTEGER NOT NULL,
  chunk_size INTEGER NOT NULL,
  checksum_sha256 TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'IN_FLIGHT', 'COMPLETED')),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (file_id, chunk_index),
  FOREIGN KEY (file_id) REFERENCES group_file_assets(file_id) ON DELETE CASCADE
);
`;

export async function migrateDatabaseIfNeeded(db: SQLiteDatabase): Promise<void> {
  // Connection-level pragmas must be set outside an active transaction.
  await db.execAsync("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");

  const row = await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version");
  let currentVersion = row?.user_version ?? 0;

  if (currentVersion >= DATABASE_VERSION) {
    return;
  }

  await db.withTransactionAsync(async () => {
    if (currentVersion === 0) {
      await db.execAsync(MIGRATION_V1_SQL);
      currentVersion = 1;
    }

    if (currentVersion === 1) {
      await db.execAsync(MIGRATION_V2_SQL);
      currentVersion = 2;
    }

    await db.execAsync(`PRAGMA user_version = ${DATABASE_VERSION};`);
  });
}
