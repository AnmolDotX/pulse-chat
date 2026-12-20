export type AvatarType = "emoji" | "image";

export interface LocalProfile {
  id: string;
  displayName: string;
  avatarType: AvatarType;
  avatarValue: string | null;
  publicKey: string;
  createdAt: number;
  updatedAt: number;
}

export interface PeerUser {
  id: string;
  displayName: string;
  avatarType: AvatarType;
  avatarValue: string | null;
  publicKey: string | null;
  isTrusted: boolean;
  lastSeenAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export type MessageType = "text" | "file" | "system";
export type MessageStatus = "PENDING" | "DELIVERED" | "READ" | "FAILED";

export interface MessageRecord {
  id: string;
  conversationId: string;
  senderId: string;
  recipientId: string;
  messageType: MessageType;
  content: string | null;
  senderSequence: number;
  status: MessageStatus;
  createdAt: number;
  deliveredAt: number | null;
  readAt: number | null;
  retryCount: number;
  lastAttemptAt: number | null;
}

export type FileDirection = "OUTGOING" | "INCOMING";
export type FileTransferStatus =
  | "QUEUED"
  | "TRANSFERRING"
  | "PAUSED"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED";

export interface FileRecord {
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
  transferredChunks: number;
  direction: FileDirection;
  transferStatus: FileTransferStatus;
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
}

export type FileChunkStatus = "PENDING" | "IN_FLIGHT" | "COMPLETED";

export interface FileChunkRecord {
  id: string;
  fileId: string;
  chunkIndex: number;
  byteOffset: number;
  chunkSize: number;
  checksumSha256: string;
  status: FileChunkStatus;
  updatedAt: number;
}
