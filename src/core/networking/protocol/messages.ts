import { z } from "zod";

export const messagePayloadSchema = z.object({
  messageId: z.string().min(1),
  sequence: z.number().int().positive(),
  content: z.string().min(1).max(8000),
  messageType: z.enum(["text", "system"]).default("text"),
});

export type MessagePayload = z.infer<typeof messagePayloadSchema>;

export const messageAckPayloadSchema = z.object({
  messageId: z.string().min(1),
  status: z.literal("DELIVERED"),
});

export type MessageAckPayload = z.infer<typeof messageAckPayloadSchema>;

export const readReceiptPayloadSchema = z.object({
  messageId: z.string().min(1),
  status: z.literal("READ"),
});

export type ReadReceiptPayload = z.infer<typeof readReceiptPayloadSchema>;

export const syncRequestPayloadSchema = z.object({
  lastReceivedSequence: z.number().int().min(0),
  missingMessageIds: z.array(z.string()).default([]),
  sinceTimestamp: z.number().int().optional(),
});

export type SyncRequestPayload = z.infer<typeof syncRequestPayloadSchema>;

export const syncMessageItemSchema = z.object({
  messageId: z.string().min(1),
  sequence: z.number().int().positive(),
  senderId: z.string().min(1),
  recipientId: z.string().min(1),
  content: z.string(),
  messageType: z.enum(["text", "system"]).default("text"),
  createdAt: z.number().int(),
});

export type SyncMessageItem = z.infer<typeof syncMessageItemSchema>;

export const syncResponsePayloadSchema = z.object({
  messages: z.array(syncMessageItemSchema),
});

export type SyncResponsePayload = z.infer<typeof syncResponsePayloadSchema>;

export const typingPayloadSchema = z.object({
  isTyping: z.boolean(),
  groupId: z.string().min(1).optional(),
});

export type TypingPayload = z.infer<typeof typingPayloadSchema>;
