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

// ============================================================================
// Stage 6: Offline Group Chat Models
// ============================================================================

export type GroupRole = "CREATOR" | "ADMIN" | "MEMBER";

export type GroupMemberState =
  | "INVITED"
  | "ACTIVE"
  | "LEFT"
  | "REMOVED"
  | "DECLINED";

export type GroupInvitePolicy = "ADMIN_ONLY" | "OPEN";

export type GroupLocalStatus =
  | "INVITED"
  | "ACTIVE"
  | "LEFT"
  | "REMOVED"
  | "DECLINED";

export type GroupTrustSource = "SELF" | "DIRECT_TOFU" | "GROUP_INTRODUCED";

export type GroupLifecycleEventType =
  | "GROUP_CREATE"
  | "GROUP_MEMBER_ADD"
  | "GROUP_INVITE_ACCEPT"
  | "GROUP_INVITE_DECLINE"
  | "GROUP_MEMBER_LEAVE"
  | "GROUP_MEMBER_REMOVE"
  | "GROUP_META_UPDATE";

export type GroupReceiptStatus = "PENDING" | "DELIVERED" | "READ";

export type GroupFileLocalStatus =
  | "AVAILABLE_REMOTE"
  | "QUEUED"
  | "DOWNLOADING"
  | "PAUSED"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED";

export interface GroupRecord {
  id: string;
  name: string;
  avatarType: AvatarType;
  avatarValue: string | null;
  creatorId: string;
  invitePolicy: GroupInvitePolicy;
  localStatus: GroupLocalStatus;
  invitedBy: string | null;
  membershipEpoch: number;
  metaLamportTs: number;
  metaUpdatedBy: string;
  lamportClock: number;
  isMuted: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface GroupMemberRecord {
  groupId: string;
  userId: string;
  displayName: string;
  avatarType: AvatarType;
  avatarValue: string | null;
  publicKey: string;
  trustSource: GroupTrustSource;
  keyMismatchWarning: boolean;
  role: GroupRole;
  state: GroupMemberState;
  stateEpoch: number;
  stateLamportTs: number;
  updatedBy: string;
  lastEventId: string;
  inviteDelivered: boolean;
  joinedAt: number | null;
  updatedAt: number;
}

export interface GroupEventRecord {
  eventId: string;
  groupId: string;
  eventType: GroupLifecycleEventType;
  actorId: string;
  targetUserId: string | null;
  memberEpoch: number;
  lamportTs: number;
  createdAt: number;
  dataJson: string;
  originSignature: string;
}

export interface GroupMessageRecord {
  id: string;
  groupId: string;
  senderId: string;
  senderSeq: number;
  lamportTs: number;
  messageType: MessageType;
  content: string | null;
  fileId: string | null;
  originSignature: string;
  receivedViaRelay: boolean;
  localReadAt: number | null;
  createdAt: number;
  receivedAt: number;
}

export interface GroupReceiptRecord {
  messageId: string;
  groupId: string;
  recipientId: string;
  status: GroupReceiptStatus;
  deliveredAt: number | null;
  readAt: number | null;
  updatedAt: number;
}

export interface GroupReceiptSummary {
  totalRecipients: number;
  deliveredCount: number;
  readCount: number;
}

export interface GroupFileAssetRecord {
  fileId: string;
  groupId: string;
  messageId: string;
  ownerId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  checksumSha256: string;
  chunkSize: number;
  totalChunks: number;
  transferredChunks: number;
  localUri: string | null;
  localStatus: GroupFileLocalStatus;
  durationMs: number | null;
  thumbnailBase64: string | null;
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
}

export interface GroupFileDeliveryRecord {
  fileId: string;
  recipientId: string;
  nextChunkIndex: number;
  transferredChunks: number;
  transferStatus: FileTransferStatus;
  updatedAt: number;
}

export interface GroupFileChunkRecord {
  fileId: string;
  chunkIndex: number;
  byteOffset: number;
  chunkSize: number;
  checksumSha256: string;
  status: FileChunkStatus;
  updatedAt: number;
}

export interface GroupSummary {
  group: GroupRecord;
  activeMemberCount: number;
  unreadCount: number;
  lastMessage: GroupMessageRecord | null;
  lastMessageSenderName: string | null;
}
