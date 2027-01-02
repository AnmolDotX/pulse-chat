import React from "react";
import { interpolate, spring } from "remotion";
import { DARK, FONTS, SPRING_SNAPPY } from "../design/tokens";

export type ChatItem =
  | {
      id: string;
      kind: "text";
      sender: "peer" | "own";
      senderName?: string;
      text: string;
      time: string;
      appearFrame: number;
      readFrame?: number;
    }
  | {
      id: string;
      kind: "voice";
      sender: "peer" | "own";
      duration: string;
      size: string;
      time: string;
      appearFrame: number;
      playStartFrame: number;
    }
  | {
      id: string;
      kind: "file-offer";
      sender: "peer" | "own";
      fileName: string;
      fileTypeLabel: "Photo" | "Video" | "File";
      fileSize: string;
      time: string;
      appearFrame: number;
      /** Frame when receiver taps "Accept" — transitions from Decline/Accept buttons into real progress bar! */
      acceptFrame: number;
      pauseStartFrame?: number;
      resumeFrame?: number;
      completeFrame: number;
      /** Optional image URL to bloom inline once transfer reaches 100% (matching real app behavior). */
      completedImageSrc?: string;
    };

interface PulseChatScreenProps {
  frame: number;
  fps: number;
  peerName: string;
  peerEmoji: string;
  subtitle?: string;
  items: ChatItem[];
  typingRange?: [number, number];
  /** Optional authentic attachment tray popup matching real app screenshot */
  showAttachTray?: boolean;
}

const WAVE_BARS = [4, 10, 6, 15, 10, 18, 8, 12, 19, 11, 16, 7, 13, 17, 9, 12, 6, 10];

const DoubleTick: React.FC<{ isRead: boolean }> = ({ isRead }) => (
  <svg
    width="14"
    height="10"
    viewBox="0 0 18 12"
    fill="none"
    style={{ marginLeft: 4, flexShrink: 0 }}
  >
    <path
      d="M1 6.2L4.2 9.4L10.6 2.5"
      stroke={isRead ? DARK.readTick : "rgba(10,11,13,0.45)"}
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M6.2 6.2L9.4 9.4L16.2 2.5"
      stroke={isRead ? DARK.readTick : "rgba(10,11,13,0.45)"}
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/**
 * 100% pixel-faithful recreation of Pulse's real Chat screen (src/app/chat/[id].tsx
 * and uploaded Play Store screenshots):
 *   - Clean header (`<` + avatar + name + Connected / typing…) — zero fake pills
 *   - Borderless dark incoming text; crisp #F5F6F8 white outgoing pills with blue ticks
 *   - Authentic monochrome voice note waveform
 *   - Authentic Decline / Accept incoming file offer -> live tap -> monochrome progress bar
 *     with speed + pause/cancel controls -> "Tap to open"
 */
export const PulseChatScreen: React.FC<PulseChatScreenProps> = ({
  frame,
  fps,
  peerName,
  peerEmoji,
  subtitle = "Connected",
  items,
  typingRange,
  showAttachTray = false,
}) => {
  const showTyping =
    typingRange !== undefined &&
    frame >= typingRange[0] &&
    frame < typingRange[1];

  return (
    <div
      style={{
        flex: 1,
        backgroundColor: DARK.appBg,
        display: "flex",
        flexDirection: "column",
        fontFamily: FONTS.sans,
        color: DARK.textPrimary,
        position: "relative",
      }}
    >
      {/* Header matching real chat/[id].tsx */}
      <div
        style={{
          padding: "10px 16px 12px",
          display: "flex",
          alignItems: "center",
          gap: 11,
          backgroundColor: DARK.appBg,
          borderBottom: `1px solid ${DARK.hairline}`,
        }}
      >
        <span style={{ fontSize: 20, color: DARK.textSecondary, lineHeight: 1 }}>‹</span>
        <div
          style={{
            width: 34,
            height: 34,
            borderRadius: "50%",
            backgroundColor: DARK.surfaceMuted,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 17,
          }}
        >
          {peerEmoji}
        </div>
        <div>
          <div style={{ fontSize: 14.5, fontWeight: 500, letterSpacing: -0.15 }}>
            {peerName}
          </div>
          <div
            style={{
              fontSize: 11.5,
              fontWeight: 400,
              color: showTyping ? DARK.textPrimary : DARK.statusOnline,
              marginTop: 1,
            }}
          >
            {showTyping ? "typing…" : subtitle}
          </div>
        </div>
      </div>

      {/* Message stream */}
      <div
        style={{
          flex: 1,
          padding: "16px 16px",
          display: "flex",
          flexDirection: "column",
          gap: 12,
          overflow: "hidden",
        }}
      >
        {items.map((item) => {
          if (frame < item.appearFrame) return null;
          const p = spring({
            frame: frame - item.appearFrame,
            fps,
            config: SPRING_SNAPPY,
          });
          const isOwn = item.sender === "own";
          const slideY = interpolate(p, [0, 1], [10, 0]);

          if (item.kind === "text") {
            const isRead =
              item.readFrame !== undefined ? frame >= item.readFrame : true;

            // Real app (from screen recording): subtle #14161A incoming bubble; crisp #F5F6F8 own pill
            if (!isOwn) {
              return (
                <div
                  key={item.id}
                  style={{
                    alignSelf: "flex-start",
                    maxWidth: "84%",
                    backgroundColor: DARK.surface,
                    padding: "9px 13px",
                    borderRadius: "16px 16px 16px 4px",
                    transform: `translateY(${slideY}px)`,
                    opacity: p,
                  }}
                >
                  {item.senderName && (
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 500,
                        color: DARK.textSecondary,
                        marginBottom: 2,
                      }}
                    >
                      {item.senderName}
                    </div>
                  )}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "baseline",
                      flexWrap: "wrap",
                      gap: 8,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 14.5,
                        fontWeight: 400,
                        lineHeight: 1.4,
                        color: DARK.textPrimary,
                      }}
                    >
                      {item.text}
                    </span>
                    <span style={{ fontSize: 10.5, color: DARK.textMuted }}>
                      {item.time}
                    </span>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={item.id}
                style={{
                  alignSelf: "flex-end",
                  maxWidth: "82%",
                  backgroundColor: "#F5F6F8",
                  color: "#0A0B0D",
                  padding: "9px 13px",
                  borderRadius: "16px 16px 4px 16px",
                  transform: `translateY(${slideY}px)`,
                  opacity: p,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "flex-end",
                    flexWrap: "wrap",
                    justifyContent: "flex-end",
                    gap: 8,
                  }}
                >
                  <span style={{ fontSize: 14.5, fontWeight: 400, lineHeight: 1.38 }}>
                    {item.text}
                  </span>
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      fontSize: 10.5,
                      color: "rgba(10,11,13,0.52)",
                    }}
                  >
                    {item.time}
                    <DoubleTick isRead={isRead} />
                  </span>
                </div>
              </div>
            );
          }

          if (item.kind === "voice") {
            const elapsed = Math.max(0, frame - item.playStartFrame);
            const playProgress = interpolate(elapsed, [0, 100], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });
            const filledCount = Math.round(playProgress * WAVE_BARS.length);
            const isPlaying = frame >= item.playStartFrame && playProgress < 1;

            return (
              <div
                key={item.id}
                style={{
                  alignSelf: isOwn ? "flex-end" : "flex-start",
                  width: "82%",
                  backgroundColor: isOwn ? "#F5F6F8" : "transparent",
                  color: isOwn ? "#0A0B0D" : DARK.textPrimary,
                  padding: isOwn ? "10px 13px" : "4px 2px",
                  borderRadius: isOwn ? "16px 16px 4px 16px" : 0,
                  transform: `translateY(${slideY}px)`,
                  opacity: p,
                  display: "flex",
                  alignItems: "center",
                  gap: 11,
                }}
              >
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: "50%",
                    backgroundColor: isOwn ? "#0A0B0D" : DARK.surfaceMuted,
                    color: "#F5F6F8",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  {isPlaying ? (
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
                      <rect x="6" y="4" width="4" height="16" rx="1" />
                      <rect x="14" y="4" width="4" height="16" rx="1" />
                    </svg>
                  ) : (
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M8 5v14l11-7z" />
                    </svg>
                  )}
                </div>

                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 3, height: 22 }}>
                    {WAVE_BARS.map((h, idx) => {
                      const bounce = isPlaying
                        ? 0.82 + 0.3 * Math.sin(frame * 0.3 + idx * 0.8)
                        : 1;
                      const active = idx < filledCount;
                      return (
                        <div
                          key={idx}
                          style={{
                            width: 2.8,
                            height: Math.max(3, h * bounce),
                            borderRadius: 99,
                            backgroundColor: active
                              ? isOwn
                                ? "#0A0B0D"
                                : "#F5F6F8"
                              : isOwn
                                ? "rgba(10,11,13,0.22)"
                                : "rgba(255,255,255,0.22)",
                          }}
                        />
                      );
                    })}
                  </div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      marginTop: 4,
                      fontSize: 10.5,
                      color: isOwn ? "rgba(10,11,13,0.52)" : DARK.textMuted,
                    }}
                  >
                    <span>
                      {item.duration} · {item.size}
                    </span>
                    <span>{item.time}</span>
                  </div>
                </div>
              </div>
            );
          }

          // REAL FILE OFFER -> DECLINE / ACCEPT -> PROGRESS BAR -> COMPLETED!
          const isOfferStage = frame < item.acceptFrame;
          const isPressingAccept =
            frame >= item.acceptFrame - 8 && frame < item.acceptFrame;
          const isDone = frame >= item.completeFrame;
          const pauseAt = item.pauseStartFrame ?? -1;
          const resumeAt = item.resumeFrame ?? -1;
          const isPaused =
            !isOfferStage &&
            !isDone &&
            pauseAt >= 0 &&
            frame >= pauseAt &&
            frame < resumeAt;

          let pct = 0;
          if (!isOfferStage) {
            if (pauseAt >= 0 && resumeAt >= 0) {
              if (frame < pauseAt) {
                pct = interpolate(frame, [item.acceptFrame, pauseAt], [4, 62], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                });
              } else if (frame < resumeAt) {
                pct = 62;
              } else {
                pct = interpolate(frame, [resumeAt, item.completeFrame], [62, 100], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                });
              }
            } else {
              pct = interpolate(frame, [item.acceptFrame, item.completeFrame], [4, 100], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              });
            }
          }

          if (isDone && item.completedImageSrc) {
            const imgP = spring({
              frame: Math.max(0, frame - item.completeFrame),
              fps,
              config: SPRING_SNAPPY,
            });
            return (
              <div
                key={item.id}
                style={{
                  alignSelf: isOwn ? "flex-end" : "flex-start",
                  width: "76%",
                  height: 172,
                  borderRadius: 16,
                  overflow: "hidden",
                  position: "relative",
                  border: `1px solid ${DARK.hairline}`,
                  transform: `scale(${interpolate(imgP, [0, 1], [0.94, 1])})`,
                  opacity: imgP,
                }}
              >
                <img
                  src={item.completedImageSrc}
                  alt={item.fileName}
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    display: "block",
                  }}
                />
                <div
                  style={{
                    position: "absolute",
                    right: 8,
                    bottom: 8,
                    padding: "3px 8px",
                    borderRadius: 99,
                    backgroundColor: "rgba(10, 11, 13, 0.72)",
                    color: "#F5F6F8",
                    fontSize: 10.5,
                  }}
                >
                  {item.time}
                </div>
              </div>
            );
          }

          return (
            <div
              key={item.id}
              style={{
                alignSelf: isOwn ? "flex-end" : "flex-start",
                width: "86%",
                backgroundColor: "#111318",
                border: `1px solid ${DARK.hairline}`,
                padding: "12px 13px",
                borderRadius: 16,
                transform: `translateY(${slideY}px)`,
                opacity: p,
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              {/* File header row matching chat/[id].tsx */}
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 10,
                    backgroundColor: DARK.surfaceMuted,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: DARK.textPrimary,
                    flexShrink: 0,
                  }}
                >
                  {item.fileTypeLabel === "Photo" ? (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <rect x="3" y="3" width="18" height="18" rx="3" />
                      <circle cx="8.5" cy="8.5" r="1.5" />
                      <path d="m21 15-5-5L5 21" />
                    </svg>
                  ) : (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
                      <polyline points="14 2 14 8 20 8" />
                    </svg>
                  )}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 13.5,
                      fontWeight: 500,
                      color: DARK.textPrimary,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {item.fileName}
                  </div>
                  <div style={{ fontSize: 11.5, color: DARK.textSecondary, marginTop: 1 }}>
                    {item.fileTypeLabel} · {item.fileSize}
                    {isDone ? " · Tap to open" : ""}
                  </div>
                </div>
              </div>

              {/* Stage 1: Exact Decline / Accept buttons from chat/[id].tsx */}
              {isOfferStage && (
                <div style={{ display: "flex", gap: 9 }}>
                  <div
                    style={{
                      flex: 1,
                      height: 34,
                      borderRadius: 10,
                      backgroundColor: DARK.surfaceMuted,
                      color: DARK.textPrimary,
                      fontSize: 12.5,
                      fontWeight: 500,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    Decline
                  </div>
                  <div
                    style={{
                      flex: 1,
                      height: 34,
                      borderRadius: 10,
                      backgroundColor: "#F5F6F8",
                      color: "#0A0B0D",
                      fontSize: 12.5,
                      fontWeight: 500,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      position: "relative",
                      transform: isPressingAccept ? "scale(0.94)" : "scale(1)",
                      boxShadow: isPressingAccept
                        ? "0 0 0 4px rgba(245,246,248,0.25)"
                        : "none",
                    }}
                  >
                    Accept
                  </div>
                </div>
              )}

              {/* Stage 2: Exact monochrome progress bar + speed + pause/cancel controls */}
              {!isOfferStage && !isDone && (
                <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                  <div
                    style={{
                      height: 4,
                      borderRadius: 99,
                      backgroundColor: DARK.surfaceMuted,
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        width: `${pct}%`,
                        height: "100%",
                        borderRadius: 99,
                        backgroundColor: "#F5F6F8",
                      }}
                    />
                  </div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      fontSize: 11,
                      color: DARK.textSecondary,
                    }}
                  >
                    <span>
                      {isPaused
                        ? `Paused · ${Math.round(pct)}%`
                        : `${Math.round(pct)}% · 4.2 MB/s`}
                    </span>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        color: DARK.textSecondary,
                        fontSize: 11,
                      }}
                    >
                      <span>{isPaused ? "▶" : "❚❚"}</span>
                      <span>✕</span>
                    </div>
                  </div>
                </div>
              )}

              <div
                style={{
                  alignSelf: "flex-end",
                  fontSize: 10.5,
                  color: DARK.textMuted,
                  marginTop: -4,
                }}
              >
                {item.time}
              </div>
            </div>
          );
        })}

        {/* Authentic monochrome typing dots */}
        {showTyping && (
          <div style={{ display: "flex", alignItems: "center", gap: 4, padding: "4px 2px" }}>
            {[0, 1, 2].map((i) => {
              const alpha = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(frame * 0.25 + i * 1.2));
              return (
                <div
                  key={i}
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: "50%",
                    backgroundColor: `rgba(245,246,248,${alpha.toFixed(2)})`,
                  }}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* Optional authentic Attachment Tray matching screenshot #5 */}
      {showAttachTray && (
        <div
          style={{
            margin: "0 12px 10px",
            padding: "14px 12px",
            borderRadius: 18,
            backgroundColor: "#14161B",
            border: `1px solid ${DARK.hairline}`,
            display: "grid",
            gridTemplateColumns: "repeat(4, 1fr)",
            gap: 8,
            textAlign: "center",
          }}
        >
          {[
            { label: "Gallery", sub: "Compressed" },
            { label: "Camera", sub: "Photo" },
            { label: "File", sub: "Full quality" },
            { label: "Contact", sub: "Pulse card" },
          ].map((opt) => (
            <div
              key={opt.label}
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 5,
              }}
            >
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 12,
                  backgroundColor: DARK.surfaceMuted,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: DARK.textPrimary,
                  fontSize: 15,
                }}
              >
                {opt.label === "Gallery"
                  ? "▣"
                  : opt.label === "Camera"
                    ? "◎"
                    : opt.label === "File"
                      ? "▤"
                      : "◯"}
              </div>
              <div style={{ fontSize: 11.5, fontWeight: 500, color: DARK.textPrimary }}>
                {opt.label}
              </div>
              <div style={{ fontSize: 9.5, color: DARK.textMuted }}>{opt.sub}</div>
            </div>
          ))}
        </div>
      )}

      {/* Authentic Composer matching real app screenshot */}
      <div
        style={{
          padding: "8px 14px 12px",
          display: "flex",
          alignItems: "center",
          gap: 10,
          backgroundColor: DARK.appBg,
        }}
      >
        <span style={{ fontSize: 22, color: DARK.textSecondary, padding: "0 4px" }}>
          {showAttachTray ? "✕" : "+"}
        </span>
        <div
          style={{
            flex: 1,
            height: 36,
            borderRadius: 99,
            backgroundColor: "transparent",
            display: "flex",
            alignItems: "center",
            padding: "0 6px",
            color: DARK.textMuted,
            fontSize: 14,
          }}
        >
          Message
        </div>
        <div
          style={{
            width: 36,
            height: 36,
            borderRadius: "50%",
            backgroundColor: "#F5F6F8",
            color: "#0A0B0D",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1">
            <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
            <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
          </svg>
        </div>
      </div>
    </div>
  );
};
