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
  LIGHT,
  PROMO_ORBS,
  SPRING_CINEMATIC,
  SPRING_GENTLE,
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

const TRAILER_PEERS: DiscoveredPeer[] = [
  { name: "Anchal", emoji: "🐙", angleDeg: -45, appearFrame: 50, connected: true },
  { name: "Vibo", emoji: "🛸", angleDeg: 145, appearFrame: 155, connected: true },
];

const TRAILER_CHAT_ITEMS: ChatItem[] = [
  {
    id: "t1",
    kind: "text",
    sender: "peer",
    text: "Hey, zero signal up here",
    time: "10:46 pm",
    appearFrame: 18,
  },
  {
    id: "t2",
    kind: "text",
    sender: "own",
    text: "Still works offline. Sending the photos",
    time: "10:47 pm",
    appearFrame: 66,
    readFrame: 96,
  },
  {
    id: "t3",
    kind: "voice",
    sender: "peer",
    duration: "0:06",
    size: "49 KB",
    time: "10:47 pm",
    appearFrame: 112,
    playStartFrame: 128,
  },
  {
    id: "t4",
    kind: "file-offer",
    sender: "peer",
    fileName: "summit_photo.jpg",
    fileTypeLabel: "Photo",
    fileSize: "4.8 MB",
    time: "10:48 pm",
    appearFrame: 175,
    acceptFrame: 248, // Shows Decline / Accept -> tactile tap -> monochrome progress bar -> Tap to open
    pauseStartFrame: 295,
    resumeFrame: 325,
    completeFrame: 370,
  },
];

// ---- Act 1 (0-300, 0-5s): Airy White Website Opening ("Try it. Turn the internet off.") ----
const Act1WhiteOpening: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const titleP = spring({ frame: Math.max(0, frame - 8), fps, config: SPRING_CINEMATIC });
  const cardP = spring({ frame: Math.max(0, frame - 26), fps, config: SPRING_GENTLE });
  const toggleOn = spring({
    frame: Math.max(0, frame - 115),
    fps,
    config: { damping: 16, stiffness: 240 },
  });
  const msgSent = spring({
    frame: Math.max(0, frame - 175),
    fps,
    config: SPRING_SNAPPY,
  });
  const msgDelivered = spring({
    frame: Math.max(0, frame - 210),
    fps,
    config: SPRING_SNAPPY,
  });

  const packetProgress = interpolate(frame, [178, 212], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill
      style={{
        alignItems: "center",
        justifyContent: "center",
        padding: "0 140px",
        gap: 38,
      }}
    >
      <MonochromeCanvas theme="light" />

      <div
        style={{
          position: "relative",
          zIndex: 10,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 18,
          textAlign: "center",
          opacity: titleP,
          transform: `translateY(${interpolate(titleP, [0, 1], [24, 0])}px)`,
        }}
      >
        <EditorialPill label="Offline Peer-to-Peer" theme="light" showDot />

        <div
          style={{
            fontFamily: FONTS.sans,
            fontSize: 88,
            fontWeight: 500,
            letterSpacing: -3.0,
            lineHeight: 1.06,
            color: LIGHT.ink,
          }}
        >
          Try it. Turn the internet{" "}
          <span
            style={{
              fontFamily: FONTS.serifItalic,
              fontWeight: 400,
              fontStyle: "italic",
            }}
          >
            off.
          </span>
        </div>

        <div
          style={{
            fontFamily: FONTS.sans,
            fontSize: 26,
            fontWeight: 400,
            color: LIGHT.ink2,
            maxWidth: 740,
            lineHeight: 1.45,
          }}
        >
          Flip both phones into airplane mode with Bluetooth &amp; Wi-Fi radios
          on — no SIM, router, or server.
        </div>
      </div>

      {/* Exact white interactive demo card matching pulse.zarasana.com screenshot #8 */}
      <div
        style={{
          position: "relative",
          zIndex: 10,
          width: 1180,
          padding: "56px 72px",
          borderRadius: 34,
          backgroundColor: LIGHT.surface,
          border: `1px solid ${LIGHT.hairline}`,
          boxShadow: LIGHT.shadowSoft,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 34,
          opacity: cardP,
          transform: `translateY(${interpolate(cardP, [0, 1], [26, 0])}px)`,
          fontFamily: FONTS.sans,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: "100%",
            gap: 36,
          }}
        >
          {/* Phone A · You */}
          <div
            style={{
              width: 320,
              padding: "24px",
              borderRadius: 24,
              backgroundColor: LIGHT.bg,
              border: `1px solid ${LIGHT.hairline}`,
              display: "flex",
              flexDirection: "column",
              gap: 16,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: 15,
                color: LIGHT.ink3,
              }}
            >
              <span>9:41</span>
              <span>✈</span>
            </div>
            <div style={{ fontSize: 17, color: LIGHT.ink2 }}>Phone A · You</div>
            <div
              style={{
                backgroundColor: LIGHT.obsidian,
                color: "#FFFFFF",
                padding: "14px 18px",
                borderRadius: 14,
                fontSize: 18,
                fontWeight: 400,
                opacity: interpolate(msgSent, [0, 1], [0.25, 1]),
                transform: `scale(${interpolate(msgSent, [0, 1], [0.96, 1])})`,
              }}
            >
              Meet at gate 4?
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                paddingTop: 4,
              }}
            >
              <span style={{ fontSize: 17, color: LIGHT.ink }}>Airplane</span>
              <div
                style={{
                  width: 52,
                  height: 28,
                  borderRadius: 99,
                  padding: 3,
                  backgroundColor: toggleOn > 0.5 ? LIGHT.obsidian : "#D1D5DB",
                  display: "flex",
                  alignItems: "center",
                  boxSizing: "border-box",
                }}
              >
                <div
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: "50%",
                    backgroundColor: "#FFFFFF",
                    transform: `translateX(${interpolate(toggleOn, [0, 1], [0, 24])}px)`,
                  }}
                />
              </div>
            </div>
          </div>

          {/* Center Direct Link line */}
          <div
            style={{
              width: 280,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 10,
              position: "relative",
            }}
          >
            <div
              style={{
                width: "100%",
                height: 2,
                backgroundColor: LIGHT.hairlineStrong,
                position: "relative",
              }}
            >
              {frame >= 178 && frame <= 216 && (
                <div
                  style={{
                    position: "absolute",
                    top: -4,
                    left: `${packetProgress * 100}%`,
                    width: 10,
                    height: 10,
                    borderRadius: "50%",
                    backgroundColor: LIGHT.obsidian,
                  }}
                />
              )}
            </div>
            <span style={{ fontSize: 16, color: LIGHT.ink2 }}>
              Direct · No internet
            </span>
          </div>

          {/* Phone B · Friend */}
          <div
            style={{
              width: 320,
              padding: "24px",
              borderRadius: 24,
              backgroundColor: LIGHT.bg,
              border: `1px solid ${LIGHT.hairline}`,
              display: "flex",
              flexDirection: "column",
              gap: 16,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: 15,
                color: LIGHT.ink3,
              }}
            >
              <span>9:41</span>
              <span>✈</span>
            </div>
            <div style={{ fontSize: 17, color: LIGHT.ink2 }}>Phone B · Friend</div>
            <div
              style={{
                backgroundColor: LIGHT.bgSubtle,
                color: LIGHT.ink,
                padding: "14px 18px",
                borderRadius: 14,
                fontSize: 18,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                opacity: msgDelivered,
                transform: `translateY(${interpolate(msgDelivered, [0, 1], [8, 0])}px)`,
              }}
            >
              <span>Meet at gate 4?</span>
              <span style={{ fontSize: 14, color: LIGHT.ink3 }}>✓✓</span>
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                paddingTop: 4,
              }}
            >
              <span style={{ fontSize: 17, color: LIGHT.ink }}>Airplane</span>
              <div
                style={{
                  width: 52,
                  height: 28,
                  borderRadius: 99,
                  padding: 3,
                  backgroundColor: toggleOn > 0.5 ? LIGHT.obsidian : "#D1D5DB",
                  display: "flex",
                  alignItems: "center",
                  boxSizing: "border-box",
                }}
              >
                <div
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: "50%",
                    backgroundColor: "#FFFFFF",
                    transform: `translateX(${interpolate(toggleOn, [0, 1], [0, 24])}px)`,
                  }}
                />
              </div>
            </div>
          </div>
        </div>

        <div style={{ fontSize: 17, color: LIGHT.ink3 }}>
          Direct via Bluetooth &amp; Wi-Fi — zero SIM, router, or server.
          {frame >= 212 ? " · 1 delivered" : ""}
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---- Act 2 (300-660, 5-11s): Exact pulse.zarasana.com White Hero Reveal ----
const Act2WhiteHero: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enterP = spring({ frame, fps, config: SPRING_CINEMATIC });

  // Morph Pulse (0) -> Rift (1) at local frame 90..140
  const morphK = interpolate(frame, [90, 140], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });
  const isMorphed = frame >= 90;

  const pill1P = spring({ frame: Math.max(0, frame - 42), fps, config: SPRING_GENTLE });
  const pill2P = spring({ frame: Math.max(0, frame - 72), fps, config: SPRING_GENTLE });
  const pill3P = spring({ frame: Math.max(0, frame - 110), fps, config: SPRING_GENTLE });

  return (
    <AbsoluteFill
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0 140px",
      }}
    >
      <MonochromeCanvas theme="light" />

      {/* Left airy editorial copy column (matches screenshot #13) */}
      <div
        style={{
          position: "relative",
          zIndex: 10,
          width: 780,
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          gap: 26,
          opacity: enterP,
          transform: `translateX(${interpolate(enterP, [0, 1], [-32, 0])}px)`,
        }}
      >
        <EditorialPill
          label="100% Free · Offline chat for Android"
          theme="light"
          showDot
        />

        <div
          style={{
            fontFamily: FONTS.sans,
            fontSize: 104,
            fontWeight: 500,
            letterSpacing: -3.6,
            lineHeight: 1.02,
            color: LIGHT.ink,
          }}
        >
          Message nearby.
          <br />
          Zero{" "}
          <span
            style={{
              fontFamily: FONTS.serifItalic,
              fontWeight: 400,
              fontStyle: "italic",
              borderBottom: `2px solid ${LIGHT.hairlineStrong}`,
              paddingBottom: 2,
            }}
          >
            internet.
          </span>
        </div>

        <div
          style={{
            fontFamily: FONTS.sans,
            fontSize: 27,
            fontWeight: 400,
            lineHeight: 1.5,
            color: LIGHT.ink2,
            maxWidth: 640,
          }}
        >
          Text, send voice notes, and share photos directly with people nearby —
          no Wi-Fi router, SIM card, or account needed.
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 18,
            marginTop: 4,
            fontFamily: FONTS.sans,
            fontSize: 20,
            color: LIGHT.ink3,
          }}
        >
          <span>Free forever</span>
          <span>·</span>
          <span>Zero ads</span>
          <span>·</span>
          <span>Open source</span>
        </div>
      </div>

      {/* Right stage: flanking orbs + obsidian phone + crisp white floating website pills */}
      <div
        style={{
          position: "relative",
          zIndex: 10,
          width: 760,
          height: 920,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          transform: `translateY(${interpolate(enterP, [0, 1], [60, 0])}px)`,
        }}
      >
        {/* Flanking WebGL2 orb previews behind the phone (like website hero) */}
        <div
          style={{
            position: "absolute",
            left: -10,
            top: 325,
            transform: `translateY(${Math.sin(frame / 24) * 6}px)`,
          }}
        >
          <OrbCanvas size={175} time={frame / fps + 1.0} mode={4} />
        </div>
        <div
          style={{
            position: "absolute",
            right: -10,
            top: 325,
            transform: `translateY(${Math.cos(frame / 24) * 6}px)`,
          }}
        >
          <OrbCanvas size={175} time={frame / fps + 2.8} mode={2} />
        </div>

        <div style={{ position: "relative", zIndex: 10 }}>
          <PhoneMockup width={435} height={860} airplaneMode backdrop="light">
            <PulseRadarScreen
              frame={frame}
              fps={fps}
              mode={isMorphed ? 1 : 0}
              fromMode={0}
              mixProgress={isMorphed ? morphK : 1}
              peers={TRAILER_PEERS}
              showThemeBadge
              connectBanner={{
                name: "Anchal",
                emoji: "🐙",
                code: "9328",
                appearFrame: 62,
                acceptFrame: 140,
              }}
            />
          </PhoneMockup>
        </div>

        {/* Crisp white floating callouts matching website hero */}
        <div
          style={{
            position: "absolute",
            right: 45,
            top: 120,
            zIndex: 20,
            opacity: pill1P,
            transform: `translateY(${interpolate(pill1P, [0, 1], [14, 0])}px)`,
          }}
        >
          <EditorialPill label="No server used" theme="light" />
        </div>

        <div
          style={{
            position: "absolute",
            left: 25,
            top: 505,
            zIndex: 20,
            opacity: pill2P,
            transform: `translateY(${interpolate(pill2P, [0, 1], [14, 0])}px)`,
          }}
        >
          <EditorialPill label="Anchal is nearby" theme="light" showDot />
        </div>

        <div
          style={{
            position: "absolute",
            bottom: 10,
            zIndex: 20,
            opacity: pill3P,
            transform: `translateY(${interpolate(pill3P, [0, 1], [14, 0])}px)`,
          }}
        >
          <EditorialPill label="trip_photo.jpg · 4.2 MB/s" theme="light" />
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---- Act 3 (660-1080, 11-18s): Messaging, Voice Notes & Real Accept/Progress Flow ----
const Act3MessagingAndFiles: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enterP = spring({ frame, fps, config: SPRING_CINEMATIC });
  const card2Active = frame >= 175;
  const accepted = frame >= 248;
  const completed = frame >= 370;

  return (
    <AbsoluteFill
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0 140px",
        gap: 70,
      }}
    >
      <MonochromeCanvas theme="light" />

      {/* Left editorial cards matching website screenshot #12 */}
      <div
        style={{
          position: "relative",
          zIndex: 10,
          width: 820,
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          gap: 28,
          opacity: enterP,
          fontFamily: FONTS.sans,
        }}
      >
        <EditorialPill label="Features" theme="light" />

        <div
          style={{
            fontFamily: FONTS.sans,
            fontSize: 76,
            fontWeight: 500,
            letterSpacing: -2.6,
            lineHeight: 1.06,
            color: LIGHT.ink,
          }}
        >
          Everything you need
          <br />
          without a{" "}
          <span
            style={{
              fontFamily: FONTS.serifItalic,
              fontWeight: 400,
              fontStyle: "italic",
            }}
          >
            signal.
          </span>
        </div>

        {/* Feature Card 01 */}
        <div
          style={{
            width: "100%",
            padding: "28px 32px",
            borderRadius: 24,
            backgroundColor: LIGHT.surface,
            border: `1px solid ${!card2Active ? LIGHT.obsidian : LIGHT.hairline}`,
            boxShadow: LIGHT.shadowSoft,
            display: "flex",
            flexDirection: "column",
            gap: 10,
            opacity: card2Active ? 0.65 : 1,
          }}
        >
          <div style={{ fontSize: 13.5, letterSpacing: 1.2, color: LIGHT.ink3 }}>
            — 01 · MESSAGING
          </div>
          <div style={{ fontSize: 28, fontWeight: 500, color: LIGHT.ink, letterSpacing: -0.4 }}>
            Chat &amp; voice notes
          </div>
          <div style={{ fontSize: 19, fontWeight: 400, color: LIGHT.ink2, lineHeight: 1.45 }}>
            Send texts, voice notes, and offline group messages directly. Queued
            messages deliver automatically when peers come back in range.
          </div>
        </div>

        {/* Feature Card 02: Consent & Resumable Progress */}
        <div
          style={{
            width: "100%",
            padding: "28px 32px",
            borderRadius: 24,
            backgroundColor: LIGHT.surface,
            border: `1px solid ${card2Active ? LIGHT.obsidian : LIGHT.hairline}`,
            boxShadow: LIGHT.shadowSoft,
            display: "flex",
            flexDirection: "column",
            gap: 10,
            opacity: card2Active ? 1 : 0.65,
          }}
        >
          <div style={{ fontSize: 13.5, letterSpacing: 1.2, color: LIGHT.ink3 }}>
            — 02 · FILE SHARING
          </div>
          <div style={{ fontSize: 28, fontWeight: 500, color: LIGHT.ink, letterSpacing: -0.4 }}>
            {completed
              ? "Verified & ready to open"
              : accepted
                ? "Resumable direct transfer"
                : "Receivers always decide"}
          </div>
          <div style={{ fontSize: 19, fontWeight: 400, color: LIGHT.ink2, lineHeight: 1.45 }}>
            Every photo, video, or file starts with an explicit Decline or Accept
            prompt — then streams in resumable 256 KB SHA-256 verified chunks.
          </div>
        </div>
      </div>

      {/* Right authentic Phone Mockup showing live Chat + Decline/Accept -> Progress Bar */}
      <div
        style={{
          position: "relative",
          zIndex: 10,
          transform: `translateY(${interpolate(enterP, [0, 1], [60, 0])}px)`,
        }}
      >
        <PhoneMockup width={440} height={860} airplaneMode backdrop="light">
          <PulseChatScreen
            frame={frame}
            fps={fps}
            peerName="Anchal"
            peerEmoji="🐙"
            subtitle="Connected"
            items={TRAILER_CHAT_ITEMS}
            typingRange={[36, 62]}
          />
        </PhoneMockup>
      </div>
    </AbsoluteFill>
  );
};

// ---- Act 4 (1080-1440, 18-24s): Dark Contrast Card "How Pulse works" (Screenshot #9!) ----
const Act4HowItWorks: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const cardP = spring({ frame, fps, config: SPRING_CINEMATIC });

  const steps = [
    {
      n: "1",
      title: "Spot nearby phones",
      desc: "Open Pulse and see people around you on the Radar — no internet or Wi-Fi network needed.",
    },
    {
      n: "2",
      title: "Tap to connect",
      desc: "Send a quick request and confirm the code on both phones. You only need to pair once.",
    },
    {
      n: "3",
      title: "Text & voice notes",
      desc: "Chat freely with read receipts and voice notes. Offline messages deliver as soon as you're near again.",
    },
    {
      n: "4",
      title: "Send photos & files",
      desc: "Share photos, videos, or documents directly at high speed — receivers always choose whether to accept.",
    },
  ];

  return (
    <AbsoluteFill
      style={{
        alignItems: "center",
        justifyContent: "center",
        padding: "54px 96px",
      }}
    >
      <MonochromeCanvas theme="light" />

      {/* Centered obsidian card on white canvas — exact match to website screenshot #9 */}
      <div
        style={{
          position: "relative",
          zIndex: 10,
          width: "100%",
          height: "100%",
          borderRadius: 38,
          backgroundColor: LIGHT.obsidian,
          padding: "64px 92px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "space-between",
          opacity: cardP,
          transform: `scale(${interpolate(cardP, [0, 1], [0.97, 1])})`,
          boxShadow: LIGHT.shadowFloat,
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 14,
            textAlign: "center",
          }}
        >
          <EditorialPill label="The Process" theme="dark" />
          <div
            style={{
              fontFamily: FONTS.sans,
              fontSize: 72,
              fontWeight: 500,
              letterSpacing: -2.4,
              color: DARK.textPrimary,
              lineHeight: 1.05,
            }}
          >
            How Pulse{" "}
            <span
              style={{
                fontFamily: FONTS.serifItalic,
                fontWeight: 400,
                fontStyle: "italic",
              }}
            >
              works
            </span>
          </div>
          <div
            style={{
              fontFamily: FONTS.sans,
              fontSize: 23,
              fontWeight: 400,
              color: DARK.textSecondary,
            }}
          >
            Four simple steps to chat offline with anyone nearby.
          </div>
        </div>

        {/* 2x2 step cards orbiting the animated B&W halftone Pulse SVG logo */}
        <div
          style={{
            width: "100%",
            display: "grid",
            gridTemplateColumns: "1fr 220px 1fr",
            alignItems: "center",
            gap: 36,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
            {[steps[0], steps[2]].map((st, idx) => {
              const p = spring({
                frame: Math.max(0, frame - 24 - idx * 24),
                fps,
                config: SPRING_SNAPPY,
              });
              return (
                <div
                  key={st.n}
                  style={{
                    padding: "28px 30px",
                    borderRadius: 22,
                    backgroundColor: LIGHT.obsidianCard,
                    border: `1px solid ${DARK.hairline}`,
                    opacity: p,
                    transform: `translateY(${interpolate(p, [0, 1], [16, 0])}px)`,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      fontFamily: FONTS.sans,
                      fontSize: 23,
                      fontWeight: 500,
                      color: DARK.textPrimary,
                    }}
                  >
                    <span
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: "50%",
                        backgroundColor: "rgba(255,255,255,0.08)",
                        fontSize: 14,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: DARK.textSecondary,
                      }}
                    >
                      {st.n}
                    </span>
                    <span>{st.title}</span>
                  </div>
                  <div
                    style={{
                      marginTop: 12,
                      fontFamily: FONTS.sans,
                      fontSize: 18,
                      fontWeight: 400,
                      lineHeight: 1.5,
                      color: DARK.textSecondary,
                    }}
                  >
                    {st.desc}
                  </div>
                </div>
              );
            })}
          </div>

          <div style={{ display: "flex", justifyContent: "center" }}>
            <PulseDotLogo
              size={195}
              frame={frame}
              fps={fps}
              variant="light-on-dark"
            />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
            {[steps[1], steps[3]].map((st, idx) => {
              const p = spring({
                frame: Math.max(0, frame - 36 - idx * 24),
                fps,
                config: SPRING_SNAPPY,
              });
              return (
                <div
                  key={st.n}
                  style={{
                    padding: "28px 30px",
                    borderRadius: 22,
                    backgroundColor: LIGHT.obsidianCard,
                    border: `1px solid ${DARK.hairline}`,
                    opacity: p,
                    transform: `translateY(${interpolate(p, [0, 1], [16, 0])}px)`,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      fontFamily: FONTS.sans,
                      fontSize: 23,
                      fontWeight: 500,
                      color: DARK.textPrimary,
                    }}
                  >
                    <span
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: "50%",
                        backgroundColor: "rgba(255,255,255,0.08)",
                        fontSize: 14,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: DARK.textSecondary,
                      }}
                    >
                      {st.n}
                    </span>
                    <span>{st.title}</span>
                  </div>
                  <div
                    style={{
                      marginTop: 12,
                      fontFamily: FONTS.sans,
                      fontSize: 18,
                      fontWeight: 400,
                      lineHeight: 1.5,
                      color: DARK.textSecondary,
                    }}
                  >
                    {st.desc}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div style={{ fontSize: 16, color: DARK.textMuted, fontFamily: FONTS.sans }}>
          Works in 1-to-1 chats and offline group clusters
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---- Act 5 (1440-1740, 24-29s): Commercial-Safe Orb Themes on Airy White ----
const Act5OrbGalleryWhite: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const headerP = spring({ frame, fps, config: SPRING_CINEMATIC });
  const orbModes: PromoOrbMode[] = [1, 2, 3, 4];

  return (
    <AbsoluteFill
      style={{
        alignItems: "center",
        justifyContent: "center",
        padding: "70px 120px",
        gap: 48,
      }}
    >
      <MonochromeCanvas theme="light" />

      <div
        style={{
          position: "relative",
          zIndex: 10,
          textAlign: "center",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 14,
          opacity: headerP,
        }}
      >
        <EditorialPill label="Live GPU Shader Orbs" theme="light" />
        <div
          style={{
            fontFamily: FONTS.sans,
            fontSize: 70,
            fontWeight: 500,
            letterSpacing: -2.4,
            color: LIGHT.ink,
          }}
        >
          Make your radar{" "}
          <span
            style={{
              fontFamily: FONTS.serifItalic,
              fontWeight: 400,
              fontStyle: "italic",
            }}
          >
            yours.
          </span>
        </div>
      </div>

      {/* 4 dark obsidian orb showcase tiles on the crisp white canvas */}
      <div
        style={{
          position: "relative",
          zIndex: 10,
          display: "grid",
          gridTemplateColumns: "repeat(4, 1fr)",
          gap: 28,
          width: "100%",
        }}
      >
        {orbModes.map((m, i) => {
          const orb = PROMO_ORBS[m];
          const p = spring({
            frame: Math.max(0, frame - 14 - i * 12),
            fps,
            config: SPRING_SNAPPY,
          });
          return (
            <div
              key={orb.id}
              style={{
                backgroundColor: LIGHT.surface,
                border: `1px solid ${LIGHT.hairline}`,
                borderRadius: 28,
                padding: 18,
                boxShadow: LIGHT.shadowSoft,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 18,
                opacity: p,
                transform: `translateY(${interpolate(p, [0, 1], [24, 0])}px)`,
              }}
            >
              <div
                style={{
                  width: "100%",
                  height: 310,
                  borderRadius: 20,
                  backgroundColor: DARK.appBg,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  overflow: "hidden",
                }}
              >
                <OrbCanvas size={270} time={frame / fps + i * 1.6} mode={m} />
              </div>

              <div style={{ textAlign: "center", paddingBottom: 8 }}>
                <div
                  style={{
                    fontFamily: FONTS.sans,
                    fontSize: 24,
                    fontWeight: 500,
                    color: LIGHT.ink,
                    letterSpacing: -0.3,
                  }}
                >
                  {orb.name}
                </div>
                <div
                  style={{
                    fontFamily: FONTS.sans,
                    fontSize: 16,
                    fontWeight: 400,
                    color: LIGHT.ink2,
                    marginTop: 2,
                  }}
                >
                  {orb.tagline}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Quiet monochrome spec bar */}
      <div
        style={{
          position: "relative",
          zIndex: 10,
          display: "flex",
          alignItems: "center",
          gap: 28,
          fontFamily: FONTS.sans,
          fontSize: 20,
          fontWeight: 400,
          color: LIGHT.ink2,
        }}
      >
        <span>Zero accounts</span>
        <span style={{ color: LIGHT.ink3 }}>·</span>
        <span>Zero servers</span>
        <span style={{ color: LIGHT.ink3 }}>·</span>
        <span>Hardware EC P-256 keys</span>
        <span style={{ color: LIGHT.ink3 }}>·</span>
        <span>Free forever</span>
      </div>
    </AbsoluteFill>
  );
};

// ---- Act 6 (1740-2160, 29-36s): Signature White Website Outro (Screenshot #11!) ----
const Act6WhiteOutro: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const textP = spring({ frame: Math.max(0, frame - 24), fps, config: SPRING_CINEMATIC });
  const ctaP = spring({ frame: Math.max(0, frame - 56), fps, config: SPRING_SNAPPY });
  const fadeOut = interpolate(frame, [382, 420], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill
      style={{
        alignItems: "center",
        justifyContent: "center",
        gap: 30,
        opacity: fadeOut,
      }}
    >
      <MonochromeCanvas theme="light" />

      {/* Animated pure Black & White halftone SVG logo */}
      <div style={{ position: "relative", zIndex: 10 }}>
        <PulseDotLogo
          size={250}
          frame={frame}
          fps={fps}
          variant="dark-on-light"
        />
      </div>

      <div
        style={{
          position: "relative",
          zIndex: 10,
          textAlign: "center",
          opacity: textP,
          transform: `translateY(${interpolate(textP, [0, 1], [22, 0])}px)`,
        }}
      >
        <div
          style={{
            fontFamily: FONTS.sans,
            fontSize: 120,
            fontWeight: 500,
            letterSpacing: -4.5,
            color: LIGHT.ink,
            lineHeight: 1,
          }}
        >
          Pulse
        </div>
        <div
          style={{
            marginTop: 16,
            fontFamily: FONTS.sans,
            fontSize: 34,
            fontWeight: 400,
            color: LIGHT.ink2,
          }}
        >
          Message nearby. Zero{" "}
          <span
            style={{
              fontFamily: FONTS.serifItalic,
              fontStyle: "italic",
              color: LIGHT.ink,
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
          marginTop: 14,
          display: "flex",
          alignItems: "center",
          gap: 18,
          opacity: ctaP,
          transform: `translateY(${interpolate(ctaP, [0, 1], [14, 0])}px)`,
        }}
      >
        <div
          style={{
            backgroundColor: LIGHT.obsidian,
            color: "#FFFFFF",
            padding: "20px 48px",
            borderRadius: 999,
            fontFamily: FONTS.sans,
            fontSize: 28,
            fontWeight: 500,
            letterSpacing: -0.3,
            boxShadow: LIGHT.shadowFloat,
          }}
        >
          pulse.zarasana.com
        </div>
        <EditorialPill label="Free forever · Android" theme="light" showDot />
      </div>
    </AbsoluteFill>
  );
};

// ---- Main 16:9 Launch Trailer (1920x1080 @ 60fps, 2160 frames = 36s) ----
export const PulseTrailer: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: LIGHT.bg }}>
      <Audio src={staticFile("audio/pulse-trailer-bed.wav")} volume={0.78} />

      {/* Synced SFX cues */}
      <Sequence from={115} durationInFrames={30}>
        <Audio src={staticFile("audio/sfx-toggle.wav")} volume={0.9} />
      </Sequence>
      <Sequence from={175} durationInFrames={20}>
        <Audio src={staticFile("audio/sfx-pop.wav")} volume={0.65} />
      </Sequence>
      <Sequence from={210} durationInFrames={45}>
        <Audio src={staticFile("audio/pulse-notify.wav")} volume={0.75} />
      </Sequence>
      <Sequence from={300} durationInFrames={90}>
        <Audio src={staticFile("audio/sfx-impact.wav")} volume={0.55} />
      </Sequence>
      <Sequence from={362} durationInFrames={55}>
        <Audio src={staticFile("audio/pulse-notify.wav")} volume={0.75} />
      </Sequence>
      <Sequence from={440} durationInFrames={25}>
        <Audio src={staticFile("audio/sfx-toggle.wav")} volume={0.75} />
      </Sequence>
      <Sequence from={660} durationInFrames={40}>
        <Audio src={staticFile("audio/sfx-whoosh.wav")} volume={0.55} />
      </Sequence>
      <Sequence from={678} durationInFrames={20}>
        <Audio src={staticFile("audio/sfx-pop.wav")} volume={0.6} />
      </Sequence>
      <Sequence from={726} durationInFrames={20}>
        <Audio src={staticFile("audio/sfx-pop.wav")} volume={0.6} />
      </Sequence>
      <Sequence from={772} durationInFrames={45}>
        <Audio src={staticFile("audio/pulse-notify.wav")} volume={0.7} />
      </Sequence>
      {/* Accept button press inside Chat */}
      <Sequence from={908} durationInFrames={25}>
        <Audio src={staticFile("audio/sfx-toggle.wav")} volume={0.85} />
      </Sequence>
      <Sequence from={1030} durationInFrames={55}>
        <Audio src={staticFile("audio/sfx-complete.wav")} volume={0.8} />
      </Sequence>
      <Sequence from={1080} durationInFrames={40}>
        <Audio src={staticFile("audio/sfx-whoosh.wav")} volume={0.55} />
      </Sequence>
      <Sequence from={1440} durationInFrames={40}>
        <Audio src={staticFile("audio/sfx-whoosh.wav")} volume={0.55} />
      </Sequence>
      <Sequence from={1740} durationInFrames={80}>
        <Audio src={staticFile("audio/sfx-complete.wav")} volume={0.6} />
      </Sequence>

      <Sequence from={0} durationInFrames={300}>
        <Act1WhiteOpening />
      </Sequence>
      <Sequence from={300} durationInFrames={360}>
        <Act2WhiteHero />
      </Sequence>
      <Sequence from={660} durationInFrames={420}>
        <Act3MessagingAndFiles />
      </Sequence>
      <Sequence from={1080} durationInFrames={360}>
        <Act4HowItWorks />
      </Sequence>
      <Sequence from={1440} durationInFrames={300}>
        <Act5OrbGalleryWhite />
      </Sequence>
      <Sequence from={1740} durationInFrames={420}>
        <Act6WhiteOutro />
      </Sequence>
    </AbsoluteFill>
  );
};
