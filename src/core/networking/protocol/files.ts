import { z } from "zod";

export const DEFAULT_CHUNK_SIZE = 262_144; // 256 KB

export const fileOfferPayloadSchema = z.object({
  fileId: z.string().min(1),
  fileName: z.string().min(1),
  mimeType: z.string().min(1),
  fileSize: z.number().int().nonnegative(),
  checksumSha256: z.string().min(1),
  chunkSize: z.number().int().positive().default(DEFAULT_CHUNK_SIZE),
  totalChunks: z.number().int().nonnegative(),
  messageId: z.string().min(1).optional(),
  senderSequence: z.number().int().positive().optional(),
});

export type FileOfferPayload = z.infer<typeof fileOfferPayloadSchema>;

export const fileAcceptPayloadSchema = z.object({
  fileId: z.string().min(1),
  nextChunkIndex: z.number().int().nonnegative().default(0),
});

export type FileAcceptPayload = z.infer<typeof fileAcceptPayloadSchema>;

export const fileRejectPayloadSchema = z.object({
  fileId: z.string().min(1),
  reason: z.string().optional(),
});

export type FileRejectPayload = z.infer<typeof fileRejectPayloadSchema>;

export const fileChunkMetaPayloadSchema = z.object({
  groupId: z.string().min(1).optional(),
  fileId: z.string().min(1),
  chunkIndex: z.number().int().nonnegative(),
  byteOffset: z.number().int().nonnegative(),
  chunkSize: z.number().int().nonnegative(),
  checksumSha256: z.string().min(1),
  payloadId: z.string().min(1),
});

export type FileChunkMetaPayload = z.infer<typeof fileChunkMetaPayloadSchema>;

export const fileAckPayloadSchema = z.object({
  groupId: z.string().min(1).optional(),
  fileId: z.string().min(1),
  chunkIndex: z.number().int().nonnegative(),
  ok: z.boolean(),
});

export type FileAckPayload = z.infer<typeof fileAckPayloadSchema>;

export const fileResumePayloadSchema = z.object({
  groupId: z.string().min(1).optional(),
  fileId: z.string().min(1),
  nextChunkIndex: z.number().int().nonnegative(),
});

export type FileResumePayload = z.infer<typeof fileResumePayloadSchema>;

export const fileCompletePayloadSchema = z.object({
  groupId: z.string().min(1).optional(),
  fileId: z.string().min(1),
  verified: z.boolean(),
});

export type FileCompletePayload = z.infer<typeof fileCompletePayloadSchema>;

export const fileCancelPayloadSchema = z.object({
  groupId: z.string().min(1).optional(),
  fileId: z.string().min(1),
});

export type FileCancelPayload = z.infer<typeof fileCancelPayloadSchema>;

export interface FileMessageContent {
  fileId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
}

export function serializeFileMessageContent(info: FileMessageContent): string {
  return JSON.stringify(info);
}

export function parseFileMessageContent(
  content: string | null
): FileMessageContent | null {
  if (!content) return null;
  try {
    const parsed = JSON.parse(content) as Partial<FileMessageContent>;
    if (
      typeof parsed.fileId === "string" &&
      typeof parsed.fileName === "string" &&
      typeof parsed.fileSize === "number"
    ) {
      return {
        fileId: parsed.fileId,
        fileName: parsed.fileName,
        mimeType:
          typeof parsed.mimeType === "string"
            ? parsed.mimeType
            : "application/octet-stream",
        fileSize: parsed.fileSize,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb < 10 ? 1 : 0)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return "0 B/s";
  if (bytesPerSec < 1024) return `${Math.round(bytesPerSec)} B/s`;
  const kb = bytesPerSec / 1024;
  if (kb < 1024) return `${kb.toFixed(kb < 10 ? 1 : 0)} KB/s`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB/s`;
}

export function isImageFile(mimeType?: string, fileName?: string): boolean {
  if (mimeType?.toLowerCase().startsWith("image/")) return true;
  if (!fileName) return false;
  return /\.(jpg|jpeg|png|webp|gif|heic|heif)$/i.test(fileName);
}

export function isAudioFile(mimeType?: string, fileName?: string): boolean {
  if (mimeType?.toLowerCase().startsWith("audio/")) return true;
  if (!fileName) return false;
  return /\.(m4a|mp3|wav|ogg|opus|aac|webm)$/i.test(fileName);
}
