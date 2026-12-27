import * as Crypto from "expo-crypto";
import { z } from "zod";

export const PULSE_PROTOCOL = "pulse" as const;
export const PULSE_PROTOCOL_VERSION = 1 as const;
export const MAX_CONTROL_PAYLOAD_BYTES = 32768;

export type GroupEventType =
  | "GROUP_INVITE"
  | "GROUP_INVITE_ACCEPT"
  | "GROUP_INVITE_DECLINE"
  | "GROUP_STATE_SYNC"
  | "GROUP_MEMBER_ADD"
  | "GROUP_MEMBER_LEAVE"
  | "GROUP_MEMBER_REMOVE"
  | "GROUP_META_UPDATE"
  | "GROUP_MESSAGE"
  | "GROUP_MESSAGE_ACK"
  | "GROUP_READ_RECEIPT"
  | "GROUP_SYNC_REQUEST"
  | "GROUP_SYNC_RESPONSE"
  | "GROUP_FILE_REQUEST";

export type PulseEventType =
  | "HELLO"
  | "HELLO_ACK"
  | "PEER_UNPAIRED"
  | "PAIR_REQUEST"
  | "PAIR_ACCEPT"
  | "PAIR_DECLINE"
  | "PAIR_CANCEL"
  | "PING"
  | "PONG"
  | "ERROR"
  | "MESSAGE"
  | "MESSAGE_ACK"
  | "READ_RECEIPT"
  | "TYPING"
  | "SYNC_REQUEST"
  | "SYNC_RESPONSE"
  | "FILE_OFFER"
  | "FILE_ACCEPT"
  | "FILE_REJECT"
  | "FILE_CHUNK"
  | "FILE_CHUNK_META"
  | "FILE_ACK"
  | "FILE_RESUME"
  | "FILE_COMPLETE"
  | "FILE_CANCEL"
  | GroupEventType;

export const helloPayloadSchema = z.object({
  displayName: z.string().min(1).max(30),
  avatarType: z.enum(["emoji", "image"]).default("emoji"),
  avatarValue: z.string().nullable(),
  publicKey: z.string().min(1),
  supportedFeatures: z.array(z.string()).default([]),
  maxPayloadSize: z.number().int().positive().default(MAX_CONTROL_PAYLOAD_BYTES),
  isFreshPair: z.boolean().optional().default(false),
});

export type HelloPayload = z.infer<typeof helloPayloadSchema>;

export const peerUnpairedPayloadSchema = z.object({
  reason: z.enum(["FORGOT_DEVICE"]).default("FORGOT_DEVICE"),
  scope: z.enum(["DIRECT_ONLY", "ALL"]).default("ALL"),
});

export type PeerUnpairedPayload = z.infer<typeof peerUnpairedPayloadSchema>;
export type PeerUnpairedScope = PeerUnpairedPayload["scope"];

export const pairRequestPayloadSchema = z.object({
  displayName: z.string().min(1).max(30),
  avatarType: z.enum(["emoji", "image"]).default("emoji"),
  avatarValue: z.string().nullable(),
  publicKey: z.string().min(1),
  sharedGroupId: z.string().min(1).optional(),
  sharedGroupName: z.string().min(1).max(40).optional(),
});

export type PairRequestPayload = z.infer<typeof pairRequestPayloadSchema>;

export const pairAcceptPayloadSchema = z.object({
  displayName: z.string().min(1).max(30),
  avatarType: z.enum(["emoji", "image"]).default("emoji"),
  avatarValue: z.string().nullable(),
  publicKey: z.string().min(1),
});

export type PairAcceptPayload = z.infer<typeof pairAcceptPayloadSchema>;

export const pairDeclinePayloadSchema = z.object({
  reason: z
    .enum(["DECLINED", "TIMEOUT", "KEY_MISMATCH"])
    .default("DECLINED"),
});

export type PairDeclinePayload = z.infer<typeof pairDeclinePayloadSchema>;

export const pairCancelPayloadSchema = z.object({
  reason: z.enum(["CANCELLED"]).default("CANCELLED"),
});

export type PairCancelPayload = z.infer<typeof pairCancelPayloadSchema>;

export const pulseEnvelopeSchema = z.object({
  protocol: z.literal(PULSE_PROTOCOL),
  version: z.literal(PULSE_PROTOCOL_VERSION),
  type: z.string().min(1),
  id: z.string().min(1),
  senderId: z.string().min(1),
  recipientId: z.string().min(1),
  conversationId: z.string().optional(),
  timestamp: z.number().int(),
  payload: z.unknown(),
});

export interface PulseEnvelope<T = unknown> {
  protocol: typeof PULSE_PROTOCOL;
  version: typeof PULSE_PROTOCOL_VERSION;
  type: PulseEventType;
  id: string;
  senderId: string;
  recipientId: string;
  conversationId?: string;
  timestamp: number;
  payload: T;
}

export interface CreateEnvelopeParams<T> {
  type: PulseEventType;
  senderId: string;
  recipientId: string;
  conversationId?: string;
  payload: T;
}

export function createEnvelope<T>(
  params: CreateEnvelopeParams<T>
): PulseEnvelope<T> {
  const envelope: PulseEnvelope<T> = {
    protocol: PULSE_PROTOCOL,
    version: PULSE_PROTOCOL_VERSION,
    type: params.type,
    id: Crypto.randomUUID(),
    senderId: params.senderId,
    recipientId: params.recipientId,
    timestamp: Date.now(),
    payload: params.payload,
  };

  if (params.conversationId !== undefined) {
    envelope.conversationId = params.conversationId;
  }

  return envelope;
}

export function getUtf8ByteLength(value: string): number {
  let bytes = 0;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      i += 1;
      bytes += 4;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

export function serializeEnvelope<T>(envelope: PulseEnvelope<T>): string {
  const serialized = JSON.stringify(envelope);
  if (getUtf8ByteLength(serialized) > MAX_CONTROL_PAYLOAD_BYTES) {
    throw new Error(
      `Control payload exceeds ${MAX_CONTROL_PAYLOAD_BYTES} bytes.`
    );
  }
  return serialized;
}

export type ParseEnvelopeResult =
  | { ok: true; envelope: PulseEnvelope<unknown> }
  | { ok: false; error: string };

export function parseEnvelope(raw: string): ParseEnvelopeResult {
  if (getUtf8ByteLength(raw) > MAX_CONTROL_PAYLOAD_BYTES) {
    return { ok: false, error: "Payload exceeds maximum control message size." };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    return { ok: false, error: "Malformed JSON payload." };
  }

  const validated = pulseEnvelopeSchema.safeParse(parsedJson);
  if (!validated.success) {
    return {
      ok: false,
      error: validated.error.issues[0]?.message ?? "Invalid envelope schema.",
    };
  }

  return {
    ok: true,
    envelope: validated.data as PulseEnvelope<unknown>,
  };
}
