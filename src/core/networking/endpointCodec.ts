import type { LocalProfile } from "@/core/types/models";

const CODEC_PREFIX = "p1";
const DEFAULT_PULSE_AVATAR = "🦊";
const FALLBACK_UNKNOWN_AVATAR = "📡";
const MAX_NAME_LENGTH = 30;

export interface DecodedEndpointName {
  idHint: string | null;
  avatarValue: string;
  displayName: string;
}

/**
 * Computes a compact, deterministic 8-hex-char prefix of a user UUID
 * so known peers can be recognized before establishing a connection.
 */
export function computeIdHint(userId: string): string {
  return userId.replace(/-/g, "").toLowerCase().slice(0, 8);
}

/**
 * Encodes a local profile into a compact Nearby Connections endpointName:
 * `p1|<idHint>|<avatar>|<displayName>`
 */
export function encodeEndpointName(profile: LocalProfile): string {
  const idHint = computeIdHint(profile.id);
  const avatar = profile.avatarValue?.replace(/\|/g, "") || DEFAULT_PULSE_AVATAR;
  const safeName = profile.displayName
    .replace(/\|/g, " ")
    .trim()
    .slice(0, MAX_NAME_LENGTH);

  return `${CODEC_PREFIX}|${idHint}|${avatar}|${safeName}`;
}

/**
 * Decodes a Nearby Connections endpointName safely, falling back gracefully
 * for non-Pulse or legacy endpoint names.
 */
export function decodeEndpointName(raw: string): DecodedEndpointName {
  const parts = raw.split("|");
  if (parts.length >= 4 && parts[0] === CODEC_PREFIX) {
    const idHint = parts[1].trim().toLowerCase() || null;
    const avatarValue = parts[2].trim() || DEFAULT_PULSE_AVATAR;
    const displayName =
      parts.slice(3).join(" ").trim().slice(0, MAX_NAME_LENGTH) || "Pulse User";
    return { idHint, avatarValue, displayName };
  }

  return {
    idHint: null,
    avatarValue: FALLBACK_UNKNOWN_AVATAR,
    displayName: raw.trim() || "Unknown Device",
  };
}
