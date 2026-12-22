import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { formatBytes } from "@/core/networking/protocol/files";
import { useTheme } from "@/theme/useTheme";

const WAVEFORM_BARS = [
  6, 12, 9, 17, 13, 21, 10, 15, 22, 14, 18, 9, 16, 20, 11, 15, 8, 12,
];

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const whole = Math.floor(seconds);
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

interface VoiceNoteBubbleProps {
  uri: string;
  fileSize: number;
  isOwn: boolean;
  subColor: string;
  statusLabel?: string;
}

export function VoiceNoteBubble({
  uri,
  fileSize,
  isOwn,
  subColor,
  statusLabel,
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

  const buttonBg = isOwn ? "rgba(255,255,255,0.22)" : colors.accentSoft;
  const buttonIconColor = isOwn ? colors.accentText : colors.accent;
  const activeBarColor = isOwn ? colors.accentText : colors.accent;
  const inactiveBarColor = isOwn
    ? "rgba(255,255,255,0.30)"
    : colors.surfaceMuted;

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
          size={17}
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
        <Text style={[styles.metaText, { color: subColor }]} numberOfLines={1}>
          {timeLabel} · {formatBytes(fileSize)}
          {statusLabel ? ` · ${statusLabel}` : ""}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minWidth: 214,
  },
  playBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  playIconOffset: {
    marginLeft: 2,
  },
  body: {
    flex: 1,
    gap: 5,
  },
  waveformRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    height: 24,
  },
  waveBar: {
    width: 3,
    borderRadius: 2,
  },
  metaText: {
    fontSize: 11.5,
    fontVariant: ["tabular-nums"],
  },
  pressed: {
    opacity: 0.78,
  },
});
