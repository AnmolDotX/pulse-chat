import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { formatBytes } from "@/core/networking/protocol/files";
import { useTheme } from "@/theme/useTheme";

const WAVEFORM_BARS = [
  5, 11, 8, 15, 11, 18, 9, 13, 19, 12, 16, 8, 14, 17, 10, 13, 7, 11,
];

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const whole = Math.floor(seconds);
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function isDarkHex(hex: string): boolean {
  const clean = hex.replace("#", "");
  if (clean.length < 6) return false;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return false;
  return 0.299 * r + 0.587 * g + 0.114 * b < 128;
}

interface VoiceNoteBubbleProps {
  uri: string;
  fileSize: number;
  isOwn: boolean;
  subColor: string;
  statusLabel?: string;
  trailingMeta?: ReactNode;
}

export function VoiceNoteBubble({
  uri,
  fileSize,
  isOwn,
  subColor,
  statusLabel,
  trailingMeta,
}: VoiceNoteBubbleProps) {
  const { colors } = useTheme();
  const player = useAudioPlayer({ uri }, { updateInterval: 120 });
  const status = useAudioPlayerStatus(player);

  const duration = status.duration ?? 0;
  const currentTime = status.currentTime ?? 0;
  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;
  const filledBars = Math.round(progress * WAVEFORM_BARS.length);

  const handleTogglePlay = () => {
    if (status.playing) {
      player.pause();
      return;
    }

    if (
      status.didJustFinish ||
      (duration > 0 && currentTime >= duration - 0.1)
    ) {
      void player.seekTo(0);
    }
    player.play();
  };

  const darkTextOnOwn = isOwn && isDarkHex(colors.accentText);
  const buttonBg = isOwn
    ? darkTextOnOwn
      ? "rgba(0,0,0,0.12)"
      : "rgba(255,255,255,0.20)"
    : colors.accentSoft;
  const buttonIconColor = isOwn ? colors.accentText : colors.accent;
  const activeBarColor = isOwn ? colors.accentText : colors.accent;
  const inactiveBarColor = isOwn
    ? darkTextOnOwn
      ? "rgba(0,0,0,0.22)"
      : "rgba(255,255,255,0.30)"
    : "rgba(255,255,255,0.18)";

  const timeLabel =
    currentTime > 0 && (status.playing || currentTime < duration - 0.1)
      ? formatDuration(currentTime)
      : duration > 0
        ? formatDuration(duration)
        : "Voice note";

  return (
    <View style={styles.container}>
      <Pressable
        onPress={(e) => {
          e.stopPropagation();
          handleTogglePlay();
        }}
        hitSlop={6}
        style={({ pressed }) => [
          styles.playBtn,
          { backgroundColor: buttonBg },
          pressed ? styles.pressed : null,
        ]}
      >
        <Ionicons
          name={status.playing ? "pause" : "play"}
          size={15}
          color={buttonIconColor}
          style={!status.playing ? styles.playIconOffset : undefined}
        />
      </Pressable>

      <View style={styles.body}>
        <View style={styles.waveformRow}>
          {WAVEFORM_BARS.map((height, idx) => (
            <View
              key={idx}
              style={[
                styles.waveBar,
                {
                  height,
                  backgroundColor:
                    idx < filledBars ? activeBarColor : inactiveBarColor,
                },
              ]}
            />
          ))}
        </View>
        <View style={styles.metaRow}>
          <Text style={[styles.metaText, { color: subColor }]} numberOfLines={1}>
            {timeLabel} · {formatBytes(fileSize)}
            {statusLabel ? ` · ${statusLabel}` : ""}
          </Text>
          {trailingMeta ? trailingMeta : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minWidth: 224,
  },
  playBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  playIconOffset: {
    marginLeft: 2,
  },
  body: {
    flex: 1,
    gap: 4,
  },
  waveformRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    height: 20,
  },
  waveBar: {
    width: 3,
    borderRadius: 1.5,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  metaText: {
    flexShrink: 1,
    fontSize: 11,
    fontVariant: ["tabular-nums"],
  },
  pressed: {
    opacity: 0.78,
  },
});
