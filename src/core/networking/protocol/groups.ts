import * as Crypto from "expo-crypto";
import { z } from "zod";
import { getUtf8ByteLength } from "./envelope";

export const MAX_GROUP_NAME_LENGTH = 40;
export const MAX_GROUP_MEMBERS = 16;
export const MAX_GROUP_MESSAGE_CHARS = 8000;
export const GROUP_SYNC_BATCH_MAX_BYTES = 28_672; // 28 KB budget inside 32 KB Nearby ceiling

export const groupRoleSchema = z.enum(["CREATOR", "ADMIN", "MEMBER"]);
export const groupMemberStateSchema = z.enum([
  "INVITED",
  "ACTIVE",
  "LEFT",
  "REMOVED",
  "DECLINED",
]);
export const groupInvitePolicySchema = z.enum(["ADMIN_ONLY", "OPEN"]);

export const groupMemberSnapshotSchema = z.object({
  userId: z.string().min(1),
  displayName: z.string().min(1).max(30),
  avatarType: z.enum(["emoji", "image"]).default("emoji"),
  avatarValue: z.string().nullable(),
  publicKey: z.string().min(1),
  role: groupRoleSchema,
  state: groupMemberStateSchema,
  stateEpoch: z.number().int().positive(),
  stateLamportTs: z.number().int().nonnegative(),
  updatedBy: z.string().min(1),
  lastEventId: z.string().min(1),
  joinedAt: z.number().int().nullable(),
});

export type GroupMemberSnapshot = z.infer<typeof groupMemberSnapshotSchema>;

export const groupMetadataSnapshotSchema = z.object({
  groupId: z.string().min(1),
  name: z.string().min(1).max(MAX_GROUP_NAME_LENGTH),
  avatarType: z.enum(["emoji", "image"]).default("emoji"),
  avatarValue: z.string().nullable(),
  creatorId: z.string().min(1),
  invitePolicy: groupInvitePolicySchema.default("ADMIN_ONLY"),
  metaLamportTs: z.number().int().nonnegative(),
  metaUpdatedBy: z.string().min(1),
  createdAt: z.number().int(),
});

export type GroupMetadataSnapshot = z.infer<typeof groupMetadataSnapshotSchema>;

export const signedGroupEventSchema = z.object({
  eventId: z.string().min(1),
  groupId: z.string().min(1),
  eventType: z.enum([
    "GROUP_CREATE",
    "GROUP_MEMBER_ADD",
    "GROUP_INVITE_ACCEPT",
    "GROUP_INVITE_DECLINE",
    "GROUP_MEMBER_LEAVE",
    "GROUP_MEMBER_REMOVE",
    "GROUP_META_UPDATE",
  ]),
  actorId: z.string().min(1),
  targetUserId: z.string().min(1).nullable(),
  memberEpoch: z.number().int().nonnegative(),
  lamportTs: z.number().int().nonnegative(),
  createdAt: z.number().int(),
  dataJson: z.string().max(4096),
  originSignature: z.string().min(1),
});

export type SignedGroupEvent = z.infer<typeof signedGroupEventSchema>;

// 1. Invite & Membership Lifecycle
export const groupInvitePayloadSchema = z.object({
  group: groupMetadataSnapshotSchema,
  members: z.array(groupMemberSnapshotSchema).min(1).max(MAX_GROUP_MEMBERS),
  inviteEvent: signedGroupEventSchema,
});

export type GroupInvitePayload = z.infer<typeof groupInvitePayloadSchema>;

export const groupInviteResponsePayloadSchema = z.object({
  groupId: z.string().min(1),
  event: signedGroupEventSchema,
  responderProfile: z.object({
    displayName: z.string().min(1).max(30),
    avatarType: z.enum(["emoji", "image"]).default("emoji"),
    avatarValue: z.string().nullable(),
    publicKey: z.string().min(1),
  }),
});

export type GroupInviteResponsePayload = z.infer<
  typeof groupInviteResponsePayloadSchema
>;

export const groupStateSyncPayloadSchema = z.object({
  group: groupMetadataSnapshotSchema,
  members: z.array(groupMemberSnapshotSchema).max(MAX_GROUP_MEMBERS),
  events: z.array(signedGroupEventSchema).max(32),
  batchIndex: z.number().int().nonnegative().default(0),
  hasMore: z.boolean().default(false),
});

export type GroupStateSyncPayload = z.infer<typeof groupStateSyncPayloadSchema>;

export const groupEventPayloadSchema = z.object({
  groupId: z.string().min(1),
  event: signedGroupEventSchema,
  targetMember: groupMemberSnapshotSchema.optional(),
});

export type GroupEventPayload = z.infer<typeof groupEventPayloadSchema>;

// 2. Group Messages & Media Metadata Stub
export const groupFileAttachmentMetaSchema = z.object({
  fileId: z.string().min(1),
  fileName: z.string().min(1),
  mimeType: z.string().min(1),
  fileSize: z.number().int().nonnegative(),
  checksumSha256: z.string().min(1),
  chunkSize: z.number().int().positive(),
  totalChunks: z.number().int().nonnegative(),
  durationMs: z.number().int().nonnegative().optional(),
  thumbnailBase64: z.string().max(4096).optional(),
});

export type GroupFileAttachmentMeta = z.infer<
  typeof groupFileAttachmentMetaSchema
>;

export const groupMessagePayloadSchema = z.object({
  groupId: z.string().min(1),
  messageId: z.string().min(1),
  originSenderId: z.string().min(1),
  senderSeq: z.number().int().positive(),
  lamportTs: z.number().int().positive(),
  createdAt: z.number().int(),
  messageType: z.enum(["text", "file", "system"]).default("text"),
  content: z.string().max(MAX_GROUP_MESSAGE_CHARS),
  fileMeta: groupFileAttachmentMetaSchema.optional(),
  originSignature: z.string().min(1),
});

export type GroupMessagePayload = z.infer<typeof groupMessagePayloadSchema>;

// 3. Receipts (Batched / Watermark-Based)
export const groupMessageAckPayloadSchema = z.object({
  groupId: z.string().min(1),
  messageIds: z.array(z.string().min(1)).min(1).max(64),
  deliveredAt: z.number().int(),
});

export type GroupMessageAckPayload = z.infer<
  typeof groupMessageAckPayloadSchema
>;

export const groupReadReceiptPayloadSchema = z.object({
  groupId: z.string().min(1),
  readerId: z.string().min(1),
  readWatermarks: z.record(z.string(), z.number().int().nonnegative()),
  readAt: z.number().int(),
});

export type GroupReadReceiptPayload = z.infer<
  typeof groupReadReceiptPayloadSchema
>;

// 4. Pairwise Vector-Clock Gossip Delta Sync
export const groupSyncRequestPayloadSchema = z.object({
  groupId: z.string().min(1),
  syncSessionId: z.string().min(1),
  membershipEpoch: z.number().int().nonnegative(),
  metaLamportTs: z.number().int().nonnegative(),
  vectorClock: z.record(z.string(), z.number().int().nonnegative()),
  missingSeqs: z
    .record(z.string(), z.array(z.number().int().positive()).max(32))
    .default({}),
  localReadWatermarks: z
    .record(z.string(), z.number().int().nonnegative())
    .default({}),
});

export type GroupSyncRequestPayload = z.infer<
  typeof groupSyncRequestPayloadSchema
>;

export const groupSyncResponsePayloadSchema = z.object({
  groupId: z.string().min(1),
  syncSessionId: z.string().min(1),
  batchIndex: z.number().int().nonnegative(),
  hasMore: z.boolean(),
  messages: z.array(groupMessagePayloadSchema),
  readWatermarksByReader: z
    .record(z.string(), z.record(z.string(), z.number().int().nonnegative()))
    .optional(),
});

export type GroupSyncResponsePayload = z.infer<
  typeof groupSyncResponsePayloadSchema
>;

// 5. Pull-Based Group Media Transfer Request
export const groupFileRequestPayloadSchema = z.object({
  groupId: z.string().min(1),
  fileId: z.string().min(1),
  messageId: z.string().min(1),
  nextChunkIndex: z.number().int().nonnegative().default(0),
});

export type GroupFileRequestPayload = z.infer<
  typeof groupFileRequestPayloadSchema
>;

// ============================================================================
// Canonical Signing Strings & Payload Batching
// ============================================================================

async function sha256Hex(input: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, input);
}

export async function buildCanonicalGroupMessageSignString(params: {
  groupId: string;
  messageId: string;
  originSenderId: string;
  senderSeq: number;
  lamportTs: number;
  createdAt: number;
  messageType: "text" | "file" | "system";
  content: string;
  fileChecksumSha256?: string;
}): Promise<string> {
  const contentHash = await sha256Hex(params.content);
  return [
    "v1",
    "GMSG",
    params.groupId,
    params.messageId,
    params.originSenderId,
    String(params.senderSeq),
    String(params.lamportTs),
    String(params.createdAt),
    params.messageType,
    contentHash,
    params.fileChecksumSha256 ?? "",
  ].join("|");
}

export async function buildCanonicalGroupEventSignString(params: {
  groupId: string;
  eventId: string;
  eventType: SignedGroupEvent["eventType"];
  actorId: string;
  targetUserId: string | null;
  memberEpoch: number;
  lamportTs: number;
  dataJson: string;
}): Promise<string> {
  const dataHash = await sha256Hex(params.dataJson);
  return [
    "v1",
    "GEVT",
    params.groupId,
    params.eventId,
    params.eventType,
    params.actorId,
    params.targetUserId ?? "",
    String(params.memberEpoch),
    String(params.lamportTs),
    dataHash,
  ].join("|");
}

/**
 * Splits group messages into batches whose estimated serialized envelope size
 * fits comfortably inside `maxBytes` (defaults to 28 KB inside the 32 KB ceiling).
 */
export function packGroupSyncMessageBatches(
  messages: GroupMessagePayload[],
  maxBytes: number = GROUP_SYNC_BATCH_MAX_BYTES
): GroupMessagePayload[][] {
  if (messages.length === 0) {
    return [[]];
  }

  // Reserve headroom for outer PulseEnvelope wrapper & sync metadata fields.
  const ENVELOPE_OVERHEAD_BYTES = 1024;
  const budget = Math.max(2048, maxBytes - ENVELOPE_OVERHEAD_BYTES);

  const batches: GroupMessagePayload[][] = [];
  let currentBatch: GroupMessagePayload[] = [];
  let currentBytes = 0;

  for (const msg of messages) {
    const itemBytes = getUtf8ByteLength(JSON.stringify(msg)) + 1;
    if (currentBatch.length > 0 && currentBytes + itemBytes > budget) {
      batches.push(currentBatch);
      currentBatch = [msg];
      currentBytes = itemBytes;
    } else {
      currentBatch.push(msg);
      currentBytes += itemBytes;
    }
  }

  if (currentBatch.length > 0) {
    batches.push(currentBatch);
  }

  return batches;
}
