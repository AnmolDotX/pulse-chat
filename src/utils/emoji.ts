const EMOJI_CLUSTER_REGEX =
  /^(?:\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})*(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})*)*|[0-9#*]\uFE0F?\u20E3|\p{Regional_Indicator}{2}){1,3}$/u;

/**
 * Returns true when a message contains solely 1 to 3 Unicode emoji clusters
 * (no letters, digits, or extra punctuation), matching WhatsApp's large
 * borderless emoji bubble behavior.
 */
export function isEmojiOnlyMessage(text: string | null | undefined): boolean {
  if (!text) return false;
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 32) return false;
  const compact = trimmed.replace(/\s+/g, "");
  if (!compact) return false;
  try {
    return EMOJI_CLUSTER_REGEX.test(compact);
  } catch {
    return false;
  }
}
