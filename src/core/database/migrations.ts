import type { SQLiteDatabase } from "expo-sqlite";

export const DATABASE_VERSION = 1;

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

    await db.execAsync(`PRAGMA user_version = ${DATABASE_VERSION};`);
  });
}
