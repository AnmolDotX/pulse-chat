import React from "react";
import {
  AbsoluteFill,
  Audio,
  Easing,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import {
  DARK,
  FONTS,
  PROMO_ORBS,
  SPRING_CINEMATIC,
  SPRING_SNAPPY,
  type PromoOrbMode,
} from "../design/tokens";
import { EditorialPill, MonochromeCanvas } from "../components/Atmosphere";
import { OrbCanvas } from "../components/OrbCanvas";
import { PhoneMockup } from "../components/PhoneMockup";
import { PulseChatScreen, type ChatItem } from "../components/PulseChatScreen";
import { PulseDotLogo } from "../components/PulseDotLogo";
import {
  PulseRadarScreen,
  type DiscoveredPeer,
} from "../components/PulseRadarScreen";

const SHORT_PEERS: DiscoveredPeer[] = [
  { name: "Anchal", emoji: "🐙", angleDeg: -42, appearFrame: 34, connected: true },
  { name: "Vibo", emoji: "🛸", angleDeg: 146, appearFrame: 120, connected: true },
];

const SHORT_CHAT_ITEMS: ChatItem[] = [
  {
    id: "m1",
    kind: "text",
    sender: "peer",
    text: "Zero bars out here — still on Pulse?",
    time: "10:46 pm",
    appearFrame: 14,
  },
  {
    id: "m2",
    kind: "text",
    sender: "own",
    text: "Right by the gate. Sending the clip",
    time: "10:47 pm",
    appearFrame: 52,
    readFrame: 76,
  },
  {
    id: "m3",
    kind: "voice",
    sender: "peer",
    duration: "0:08",
    size: "49 KB",
    time: "10:47 pm",
    appearFrame: 92,
    playStartFrame: 106,
  },
  {
    id: "m4",
    kind: "file-offer",
    sender: "peer",
    fileName: "trip_clip.mp4",
    fileTypeLabel: "Video",
    fileSize: "48.2 MB",
    time: "10:48 pm",
    appearFrame: 142,
    acceptFrame: 204, // Shows Decline / Accept for ~1s, then taps Accept -> monochrome progress bar!
    pauseStartFrame: 248,
    resumeFrame: 272,
    completeFrame: 306,
  },
];

// ---- Scene 1 (0-150): Clean Monochrome Airplane Mode Hook ----
const HookScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const cardIn = spring({ frame, fps, config: SPRING_SNAPPY });
  const toggleOn = spring({
    frame: Math.max(0, frame - 36),
    fps,
    config: { damping: 16, stiffness: 250 },
  });
  const cardExit = interpolate(frame, [62, 74], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const cardExitY = interpolate(frame, [62, 74], [0, -40], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.in(Easing.cubic),
  });

  const l1 = spring({ frame: Math.max(0, frame - 74), fps, config: SPRING_SNAPPY });
  const l2 = spring({ frame: Math.max(0, frame - 98), fps, config: SPRING_SNAPPY });
  const l3 = spring({ frame: Math.max(0, frame - 120), fps, config: SPRING_SNAPPY });

  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
      <MonochromeCanvas theme="dark" showRings ringCenterY="50%" />

      {/* Phase A: Minimal monochrome Airplane Mode card (zero neon colors) */}
      {frame < 76 && (
        <div
          style={{
            position: "relative",
            zIndex: 10,
            transform: `translateY(${cardExitY}px) scale(${interpolate(cardIn, [0, 1], [0.92, 1])})`,
            opacity: cardIn * cardExit,
            width: 820,
            padding: "42px 44px",
            borderRadius: 36,
            backgroundColor: "#111318",
            border: `1px solid ${DARK.hairlineStrong}`,
            display: "flex",
            flexDirection: "column",
            gap: 28,
            fontFamily: FONTS.sans,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: 22,
              fontWeight: 400,
              color: DARK.textSecondary,
            }}
          >
            <span>No service · 0 bars</span>
            <span style={{ color: DARK.textMuted }}>Wi-Fi off</span>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "26px 32px",
              borderRadius: 24,
              backgroundColor: DARK.surface,
              border: `1px solid ${DARK.hairline}`,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
              <div
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: 18,
                  backgroundColor: toggleOn > 0.5 ? "#F5F6F8" : DARK.surfaceMuted,
                  color: toggleOn > 0.5 ? "#0A0B0D" : DARK.textSecondary,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z" />
                </svg>
              </div>
              <div>
                <div
                  style={{
                    fontSize: 34,
                    fontWeight: 500,
                    color: DARK.textPrimary,
                    letterSpacing: -0.6,
                  }}
                >
                  Airplane mode
                </div>
                <div
                  style={{
                    fontSize: 22,
                    fontWeight: 400,
                    color: DARK.textSecondary,
                    marginTop: 2,
                  }}
                >
                  {toggleOn > 0.5 ? "On · Zero mobile data" : "Off"}
                </div>
              </div>
            </div>

            {/* Clean monochrome switch */}
            <div
              style={{
                width: 112,
                height: 62,
                borderRadius: 99,
                padding: 6,
                backgroundColor: toggleOn > 0.5 ? "#F5F6F8" : "#262A32",
                display: "flex",
                alignItems: "center",
                boxSizing: "border-box",
              }}
            >
              <div
                style={{
                  width: 50,
                  height: 50,
                  borderRadius: "50%",
                  backgroundColor: toggleOn > 0.5 ? "#0A0B0D" : "#F5F6F8",
                  transform: `translateX(${interpolate(toggleOn, [0, 1], [0, 50])}px)`,
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Phase B: Refined monochrome typography (weight <= 500, hierarchy by size) */}
      {frame >= 72 && (
        <div
          style={{
            position: "relative",
            zIndex: 10,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 10,
            textAlign: "center",
            padding: "0 70px",
          }}
        >
          <div
            style={{
              fontFamily: FONTS.sans,
              fontSize: 96,
              fontWeight: 500,
              letterSpacing: -3.2,
              color: DARK.textSecondary,
              lineHeight: 1.06,
              opacity: l1,
              transform: `translateY(${interpolate(l1, [0, 1], [32, 0])}px)`,
            }}
          >
            No signal.
          </div>

          {frame >= 96 && (
            <div
              style={{
                fontFamily: FONTS.sans,
                fontSize: 96,
                fontWeight: 500,
                letterSpacing: -3.2,
                color: DARK.textSecondary,
                lineHeight: 1.06,
                opacity: l2,
                transform: `translateY(${interpolate(l2, [0, 1], [32, 0])}px)`,
              }}
            >
              No Wi-Fi.
            </div>
          )}

          {frame >= 118 && (
            <div
              style={{
                marginTop: 12,
                fontSize: 112,
                lineHeight: 1.04,
                opacity: l3,
                transform: `translateY(${interpolate(l3, [0, 1], [30, 0])}px)`,
              }}
            >
              <span
                style={{
                  fontFamily: FONTS.sans,
                  fontWeight: 500,
                  letterSpacing: -3.4,
                  color: DARK.textPrimary,
                }}
              >
                Still{" "}
              </span>
              <span
                style={{
                  fontFamily: FONTS.serifItalic,
                  fontWeight: 400,
                  fontStyle: "italic",
                  color: DARK.textPrimary,
                }}
              >
                texting.
              </span>
            </div>
          )}
        </div>
      )}
    </AbsoluteFill>
  );
};

// ---- Scene 2 (150-390): Real Radar Discovery & Consent ----
const RadarScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enterP = spring({ frame, fps, config: SPRING_CINEMATIC });

  // Morph smoothly from Pulse (0) -> Rift (1) at local frame 90..135
  const morphK = interpolate(frame, [90, 135], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });
  const isMorphed = frame >= 90;

  return (
    <AbsoluteFill
      style={{
        alignItems: "center",
        paddingTop: 145,
        justifyContent: "flex-start",
      }}
    >
      <MonochromeCanvas theme="dark" showRings ringCenterY="58%" />

      {/* Editorial monochrome header matching Play Store screenshots */}
      <div
        style={{
          position: "relative",
          zIndex: 10,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 14,
          opacity: enterP,
          transform: `translateY(${interpolate(enterP, [0, 1], [24, 0])}px)`,
          textAlign: "center",
          padding: "0 70px",
        }}
      >
        <div
          style={{
            fontFamily: FONTS.sans,
            fontSize: 78,
            fontWeight: 500,
            lineHeight: 1.06,
            letterSpacing: -2.6,
            color: DARK.textPrimary,
          }}
        >
          Chat nearby.
          <br />
          Zero{" "}
          <span
            style={{
              fontFamily: FONTS.serifItalic,
              fontWeight: 400,
              fontStyle: "italic",
            }}
          >
            internet.
          </span>
        </div>
        <div
          style={{
            fontFamily: FONTS.sans,
            fontSize: 30,
            fontWeight: 400,
            color: DARK.textSecondary,
            letterSpacing: -0.3,
          }}
        >
          Discover phones over Bluetooth &amp; Wi-Fi Direct
        </div>
      </div>

      {/* Authentic Phone Mockup */}
      <div
        style={{
          position: "relative",
          zIndex: 5,
          marginTop: 72,
          transform: `translateY(${interpolate(enterP, [0, 1], [120, 0])}px) scale(1.34)`,
          transformOrigin: "center top",
        }}
      >
        <PhoneMockup width={430} height={860} airplaneMode backdrop="dark">
          <PulseRadarScreen
            frame={frame}
            fps={fps}
            mode={isMorphed ? 1 : 0}
            fromMode={0}
            mixProgress={isMorphed ? morphK : 1}
            peers={SHORT_PEERS}
            showThemeBadge
            connectBanner={{
              name: "Anchal",
              emoji: "🐙",
              code: "9328",
              appearFrame: 44,
              acceptFrame: 108,
            }}
          />
        </PhoneMockup>
      </div>
    </AbsoluteFill>
  );
};

// ---- Scene 3 (390-720): Real Chat + Voice Notes + Accept/Decline -> Progress Bar ----
const ChatAndShareScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enterP = spring({ frame, fps, config: SPRING_CINEMATIC });

  // Shift subtle headline context when file offer arrives (frame 142)
  const showingFileFocus = frame >= 142;

  return (
    <AbsoluteFill
      style={{
        alignItems: "center",
        paddingTop: 145,
        justifyContent: "flex-start",
      }}
    >
      <MonochromeCanvas theme="dark" showRings ringCenterY="58%" />

      <div
        style={{
          position: "relative",
          zIndex: 10,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 14,
          opacity: enterP,
          transform: `translateY(${interpolate(enterP, [0, 1], [24, 0])}px)`,
          textAlign: "center",
          padding: "0 70px",
        }}
      >
        <div
          style={{
            fontFamily: FONTS.sans,
            fontSize: 74,
            fontWeight: 500,
            lineHeight: 1.06,
            letterSpacing: -2.4,
            color: DARK.textPrimary,
          }}
        >
          {showingFileFocus ? (
            <>
              Accept &amp;{" "}
              <span
                style={{
                  fontFamily: FONTS.serifItalic,
                  fontWeight: 400,
                  fontStyle: "italic",
                }}
              >
                transfer.
              </span>
            </>
          ) : (
            <>
              Messages &amp;{" "}
              <span
                style={{
                  fontFamily: FONTS.serifItalic,
                  fontWeight: 400,
                  fontStyle: "italic",
                }}
              >
                voice.
              </span>
            </>
          )}
        </div>
        <div
          style={{
            fontFamily: FONTS.sans,
            fontSize: 29,
            fontWeight: 400,
            color: DARK.textSecondary,
          }}
        >
          {showingFileFocus
            ? "Receivers choose what to accept · Resumable transfers"
            : "Direct peer-to-peer. Never touches a server."}
        </div>
      </div>

      <div
        style={{
          position: "relative",
          zIndex: 5,
          marginTop: 72,
          transform: `translateY(${interpolate(enterP, [0, 1], [110, 0])}px) scale(1.34)`,
          transformOrigin: "center top",
        }}
      >
        <PhoneMockup width={430} height={860} airplaneMode backdrop="dark">
          <PulseChatScreen
            frame={frame}
            fps={fps}
            peerName="Anchal"
            peerEmoji="🐙"
            subtitle="Connected"
            items={SHORT_CHAT_ITEMS}
            typingRange={[28, 50]}
          />
        </PhoneMockup>
      </div>
    </AbsoluteFill>
  );
};

// ---- Scene 4 (720-900): Commercial-Safe Live Orb Themes (Only Orb Aura) ----
const OrbThemesScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const order: PromoOrbMode[] = [1, 2, 3, 4];
  const stepIdx = Math.min(3, Math.floor(frame / 45));
  const localFrame = frame % 45;
  const activeMode = order[stepIdx];
  const orb = PROMO_ORBS[activeMode];

  const pop = spring({
    frame: localFrame,
    fps,
    config: SPRING_SNAPPY,
  });

  return (
    <AbsoluteFill
      style={{
        alignItems: "center",
        justifyContent: "center",
        gap: 42,
      }}
    >
      {/* Pure matte black — ZERO colored background gradient; ONLY the orb emits aura */}
      <MonochromeCanvas theme="dark" showRings ringCenterY="50%" />

      <div style={{ position: "relative", zIndex: 10 }}>
        <EditorialPill label="Live shader orb themes" theme="dark" />
      </div>

      <div
        style={{
          position: "relative",
          zIndex: 10,
          transform: `scale(${interpolate(pop, [0, 1], [0.9, 1])})`,
        }}
      >
        <OrbCanvas
          size={640}
          time={frame / fps + stepIdx * 2.1}
          mode={activeMode}
        />
      </div>

      <div
        style={{
          position: "relative",
          zIndex: 10,
          textAlign: "center",
          opacity: pop,
          transform: `translateY(${interpolate(pop, [0, 1], [16, 0])}px)`,
        }}
      >
        <div
          style={{
            fontFamily: FONTS.sans,
            fontSize: 72,
            fontWeight: 500,
            letterSpacing: -2.2,
            color: DARK.textPrimary,
          }}
        >
          {orb.name}
        </div>
        <div
          style={{
            fontFamily: FONTS.sans,
            fontSize: 26,
            fontWeight: 400,
            color: DARK.textSecondary,
            marginTop: 6,
          }}
        >
          {orb.tagline}
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---- Scene 5 (900-1050): Monochrome Editorial Privacy Cuts ----
const PrivacyScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const slides = [
    {
      title: "Zero",
      italic: "accounts.",
      sub: "No phone number, SIM, or sign-up required",
    },
    {
      title: "Zero",
      italic: "cloud.",
      sub: "Messages stay strictly device-to-device",
    },
    {
      title: "Total",
      italic: "privacy.",
      sub: "Hardware-backed keys · GPS never tracked",
    },
  ];

  const idx = Math.min(2, Math.floor(frame / 50));
  const local = frame - idx * 50;
  const slide = slides[idx];
  const p = spring({ frame: local, fps, config: SPRING_SNAPPY });

  return (
    <AbsoluteFill
      style={{
        alignItems: "center",
        justifyContent: "center",
        padding: "0 80px",
        textAlign: "center",
      }}
    >
      <MonochromeCanvas theme="dark" />

      <div
        style={{
          position: "relative",
          zIndex: 10,
          opacity: p,
          transform: `translateY(${interpolate(p, [0, 1], [24, 0])}px)`,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 22,
        }}
      >
        <div
          style={{
            fontSize: 112,
            lineHeight: 1.02,
            letterSpacing: -3.4,
            fontFamily: FONTS.sans,
            fontWeight: 500,
            color: DARK.textPrimary,
          }}
        >
          {slide.title}{" "}
          <span
            style={{
              fontFamily: FONTS.serifItalic,
              fontWeight: 400,
              fontStyle: "italic",
            }}
          >
            {slide.italic}
          </span>
        </div>

        <div
          style={{
            fontFamily: FONTS.sans,
            fontSize: 32,
            fontWeight: 400,
            color: DARK.textSecondary,
          }}
        >
          {slide.sub}
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---- Scene 6 (1050-1200): Pure Monochrome Animated SVG Logo Outro ----
const OutroScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const textP = spring({ frame: Math.max(0, frame - 18), fps, config: SPRING_CINEMATIC });
  const ctaP = spring({ frame: Math.max(0, frame - 40), fps, config: SPRING_SNAPPY });

  return (
    <AbsoluteFill
      style={{
        alignItems: "center",
        justifyContent: "center",
        gap: 34,
        padding: "0 80px",
        textAlign: "center",
      }}
    >
      <MonochromeCanvas theme="dark" />

      {/* Pure black & white animated SVG halftone logo — ZERO green glow */}
      <div style={{ position: "relative", zIndex: 10 }}>
        <PulseDotLogo
          size={280}
          frame={frame}
          fps={fps}
          variant="light-on-dark"
        />
      </div>

      <div
        style={{
          position: "relative",
          zIndex: 10,
          opacity: textP,
          transform: `translateY(${interpolate(textP, [0, 1], [20, 0])}px)`,
        }}
      >
        <div
          style={{
            fontFamily: FONTS.sans,
            fontSize: 104,
            fontWeight: 500,
            letterSpacing: -3.6,
            color: DARK.textPrimary,
            lineHeight: 1,
          }}
        >
          Pulse
        </div>
        <div
          style={{
            marginTop: 18,
            fontSize: 40,
            fontWeight: 400,
            color: DARK.textSecondary,
            fontFamily: FONTS.sans,
            letterSpacing: -0.8,
          }}
        >
          Message nearby. Zero{" "}
          <span
            style={{
              fontFamily: FONTS.serifItalic,
              fontStyle: "italic",
              color: DARK.textPrimary,
            }}
          >
            internet.
          </span>
        </div>
      </div>

      <div
        style={{
          position: "relative",
          zIndex: 10,
          marginTop: 18,
          opacity: ctaP,
          transform: `translateY(${interpolate(ctaP, [0, 1], [16, 0])}px)`,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 18,
        }}
      >
        <div
          style={{
            backgroundColor: "#F5F6F8",
            color: "#0A0B0D",
            padding: "22px 52px",
            borderRadius: 999,
            fontFamily: FONTS.sans,
            fontSize: 32,
            fontWeight: 500,
            letterSpacing: -0.4,
          }}
        >
          pulse.zarasana.com
        </div>
        <div
          style={{
            fontFamily: FONTS.sans,
            fontSize: 23,
            fontWeight: 400,
            color: DARK.textMuted,
          }}
        >
          Free forever · Zero ads · Android
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---- Main 9:16 Viral Short (1080x1920 @ 60fps, 1200 frames = 20s) ----
export const PulseShort: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: DARK.bg }}>
      <Audio src={staticFile("audio/pulse-short-bed.wav")} volume={0.8} />

      {/* Frame-synced SFX */}
      <Sequence from={36} durationInFrames={30}>
        <Audio src={staticFile("audio/sfx-toggle.wav")} volume={0.9} />
      </Sequence>
      <Sequence from={150} durationInFrames={90}>
        <Audio src={staticFile("audio/sfx-impact.wav")} volume={0.6} />
      </Sequence>
      <Sequence from={194} durationInFrames={55}>
        <Audio src={staticFile("audio/pulse-notify.wav")} volume={0.8} />
      </Sequence>
      <Sequence from={258} durationInFrames={25}>
        <Audio src={staticFile("audio/sfx-toggle.wav")} volume={0.75} />
      </Sequence>
      <Sequence from={390} durationInFrames={40}>
        <Audio src={staticFile("audio/sfx-whoosh.wav")} volume={0.55} />
      </Sequence>
      <Sequence from={404} durationInFrames={20}>
        <Audio src={staticFile("audio/sfx-pop.wav")} volume={0.65} />
      </Sequence>
      <Sequence from={442} durationInFrames={20}>
        <Audio src={staticFile("audio/sfx-pop.wav")} volume={0.65} />
      </Sequence>
      <Sequence from={482} durationInFrames={45}>
        <Audio src={staticFile("audio/pulse-notify.wav")} volume={0.75} />
      </Sequence>
      <Sequence from={532} durationInFrames={20}>
        <Audio src={staticFile("audio/sfx-pop.wav")} volume={0.65} />
      </Sequence>
      {/* Tactile tap when Accept button is pressed */}
      <Sequence from={594} durationInFrames={25}>
        <Audio src={staticFile("audio/sfx-toggle.wav")} volume={0.85} />
      </Sequence>
      <Sequence from={696} durationInFrames={55}>
        <Audio src={staticFile("audio/sfx-complete.wav")} volume={0.8} />
      </Sequence>
      <Sequence from={720} durationInFrames={35}>
        <Audio src={staticFile("audio/sfx-whoosh.wav")} volume={0.5} />
      </Sequence>
      <Sequence from={765} durationInFrames={20}>
        <Audio src={staticFile("audio/sfx-pop.wav")} volume={0.45} />
      </Sequence>
      <Sequence from={810} durationInFrames={20}>
        <Audio src={staticFile("audio/sfx-pop.wav")} volume={0.45} />
      </Sequence>
      <Sequence from={855} durationInFrames={20}>
        <Audio src={staticFile("audio/sfx-pop.wav")} volume={0.45} />
      </Sequence>
      <Sequence from={1050} durationInFrames={85}>
        <Audio src={staticFile("audio/sfx-complete.wav")} volume={0.55} />
      </Sequence>

      <Sequence from={0} durationInFrames={150}>
        <HookScene />
      </Sequence>
      <Sequence from={150} durationInFrames={240}>
        <RadarScene />
      </Sequence>
      <Sequence from={390} durationInFrames={330}>
        <ChatAndShareScene />
      </Sequence>
      <Sequence from={720} durationInFrames={180}>
        <OrbThemesScene />
      </Sequence>
      <Sequence from={900} durationInFrames={150}>
        <PrivacyScene />
      </Sequence>
      <Sequence from={1050} durationInFrames={150}>
        <OutroScene />
      </Sequence>
    </AbsoluteFill>
  );
};
