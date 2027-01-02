import React from "react";
import {
  AbsoluteFill,
  Audio,
  Easing,
  Img,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { DARK, FONTS, LIGHT, SPRING_CINEMATIC, SPRING_SNAPPY } from "../design/tokens";
import { PhoneMockup } from "../components/PhoneMockup";
import { PulseChatScreen, type ChatItem } from "../components/PulseChatScreen";
import { PulseDotLogo } from "../components/PulseDotLogo";
import {
  PulseRadarScreen,
  type DiscoveredPeer,
} from "../components/PulseRadarScreen";

/**
 * PulseStory — Crisp, energetic 24.5s continuous-camera launch story (1470 frames @ 60fps).
 *
 * Synced to en-US-AndrewNeural voiceover + 120 BPM modern electronic launch groove:
 *   - Act 1 (0..174):    Inline morph hook ("What if you could message anyone [offline? -> anywhere.]")
 *   - Act 2 (174..450):  Monochrome curved orbital feature arc -> zoom-out into rotating ring
 *   - Act 3 (450..728):  Airy-white depth-of-field phone rise + macro live Rift orb & real consent banner
 *   - Act 4 (728..966):  Smooth glide to real Chat -> macro push on Decline/Accept -> click Accept -> progress -> photo bloom
 *   - Act 5 (966..1196): Diagonal real-world off-grid vignettes ("Zero / signal.", "Always / connected.")
 *   - Act 6 (1196..1470):Quiet launch lockup ("Only possible..." -> B&W halftone logo glides left -> Pulse + Try now on Google Play)
 */

const ORBIT_FEATURES = [
  { label: "texts", icon: "chat" },
  { label: "voice notes", icon: "mic" },
  { label: "photos", icon: "photo" },
  { label: "full-quality files", icon: "file" },
  { label: "group chats", icon: "group" },
  { label: "radar", icon: "radar" },
  { label: "encrypted", icon: "lock" },
  { label: "resumable", icon: "sync" },
] as const;

const FeatureIcon: React.FC<{ kind: string; size?: number }> = ({
  kind,
  size = 36,
}) => {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  switch (kind) {
    case "chat":
      return (
        <svg {...common}>
          <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
        </svg>
      );
    case "mic":
      return (
        <svg {...common}>
          <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
          <line x1="12" y1="19" x2="12" y2="22" />
        </svg>
      );
    case "photo":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <circle cx="8.5" cy="8.5" r="1.5" />
          <path d="m21 15-5-5L5 21" />
        </svg>
      );
    case "file":
      return (
        <svg {...common}>
          <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
          <polyline points="14 2 14 8 20 8" />
        </svg>
      );
    case "group":
      return (
        <svg {...common}>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    case "radar":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="2" fill="currentColor" />
          <path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49" />
          <path d="M19.07 4.93a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14" />
        </svg>
      );
    case "lock":
      return (
        <svg {...common}>
          <rect x="4" y="11" width="16" height="10" rx="2" />
          <path d="M8 11V7a4 4 0 0 1 8 0v4" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
          <path d="M3 3v5h5" />
          <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
          <path d="M16 16h5v5" />
        </svg>
      );
  }
};

const PointerCursor: React.FC<{ x: number; y: number; clicking: boolean; opacity: number }> = ({
  x,
  y,
  clicking,
  opacity,
}) => (
  <div
    style={{
      position: "absolute",
      left: 0,
      top: 0,
      transform: `translate(${x}px, ${y}px) scale(${clicking ? 0.85 : 1})`,
      opacity,
      pointerEvents: "none",
      zIndex: 60,
      filter: "drop-shadow(0 8px 16px rgba(0,0,0,0.42))",
    }}
  >
    <svg width="42" height="42" viewBox="0 0 32 32" fill="none">
      <path
        d="M7 4L25 16.5L16.5 18.5L12.5 27L7 4Z"
        fill="#FFFFFF"
        stroke="#0A0B0D"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  </div>
);

// ---- Shared Orbital Ring World (Act 2: 174..450, blurred behind phone in Act 3-4: 450..966) ----
const OrbitalWorld: React.FC<{
  frame: number; // global frame (174..966)
  fps: number;
  isVertical: boolean;
}> = ({ frame, fps, isVertical }) => {
  const local = frame - 174; // 0 at start of Act 2

  // Tight curved arc (local 0..176) -> zoom-out into full rotating ring (local 176..238)
  const zoomOut = interpolate(local, [172, 234], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });

  // Airy white Depth-of-Field blur when Act 3 phone rises (frame 450 = local 276)
  const dofBlur = interpolate(local, [276, 326], [0, 15], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });
  const dofOpacity = interpolate(local, [276, 326], [1, 0.36], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Crisp rotation synced to "Texts, voice notes, photos, and full-quality files"
  const arcRotation = interpolate(local, [0, 175, 790], [0, -135, -260], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const baseRadius = isVertical ? 380 : 470;
  const ringScale = interpolate(zoomOut, [0, 1], [1.42, isVertical ? 0.84 : 0.72]);
  const ringCenterY = interpolate(
    zoomOut,
    [0, 1],
    [isVertical ? 1490 : 1135, isVertical ? 960 : 540]
  );

  // Spoken words: "Texts" (0..44), "voice notes" (44..88), "photos" (88..132), "full-quality files" (132..176)
  const wordIdx =
    local < 44 ? 0 : local < 88 ? 1 : local < 132 ? 2 : 3;
  const words = ["texts.", "voice notes.", "photos.", "full-quality files."];
  const wordOpacity = interpolate(zoomOut, [0, 0.35], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const ringLabelOpacity =
    interpolate(zoomOut, [0.55, 1], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }) *
    interpolate(local, [276, 305], [1, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: LIGHT.bg,
        overflow: "hidden",
        filter: dofBlur > 0.1 ? `blur(${dofBlur.toFixed(1)}px)` : undefined,
        opacity: dofOpacity,
      }}
    >
      {wordOpacity > 0.01 && (
        <div
          style={{
            position: "absolute",
            top: isVertical ? 320 : 135,
            left: 0,
            right: 0,
            display: "flex",
            justifyContent: "center",
            alignItems: "baseline",
            gap: isVertical ? 18 : 24,
            opacity: wordOpacity,
            fontFamily: FONTS.sans,
            fontSize: isVertical ? 74 : 88,
            fontWeight: 500,
            letterSpacing: -2.8,
            color: LIGHT.ink,
            padding: "0 60px",
            textAlign: "center",
          }}
        >
          <span>Send</span>
          <span
            style={{
              fontFamily: FONTS.serifItalic,
              fontWeight: 400,
              fontStyle: "italic",
              color: LIGHT.ink,
            }}
          >
            {words[wordIdx]}
          </span>
        </div>
      )}

      <div
        style={{
          position: "absolute",
          left: "50%",
          top: ringCenterY,
          transform: `translate(-50%, -50%) scale(${ringScale})`,
          width: baseRadius * 2,
          height: baseRadius * 2,
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            borderRadius: "50%",
            border: "1.5px solid rgba(17, 18, 20, 0.14)",
          }}
        />

        <div
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            transform: "translate(-50%, -50%)",
            opacity: interpolate(zoomOut, [0.35, 0.95], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
          }}
        >
          <PulseDotLogo
            size={isVertical ? 210 : 250}
            frame={Math.max(0, local - 170)}
            fps={fps}
            variant="dark-on-light"
          />
        </div>

        {ORBIT_FEATURES.map((feat, i) => {
          const deg = -90 + i * 45 + arcRotation;
          const rad = (deg * Math.PI) / 180;
          const cx = baseRadius + Math.cos(rad) * baseRadius;
          const cy = baseRadius + Math.sin(rad) * baseRadius;

          const normDeg = ((((deg + 90) % 360) + 540) % 360) - 180;
          const crestFocus = Math.exp(-Math.pow(normDeg / 38, 2));
          const tileScale = interpolate(
            zoomOut,
            [0, 1],
            [0.86 + crestFocus * 0.24, 1]
          );

          return (
            <div
              key={feat.label}
              style={{
                position: "absolute",
                left: cx,
                top: cy,
                transform: `translate(-50%, -50%) scale(${tileScale})`,
                width: 118,
                height: 118,
                borderRadius: 28,
                backgroundColor:
                  crestFocus > 0.65 && zoomOut < 0.4 ? LIGHT.obsidian : LIGHT.surface,
                color:
                  crestFocus > 0.65 && zoomOut < 0.4 ? "#FFFFFF" : LIGHT.ink,
                border: `1px solid ${LIGHT.hairlineStrong}`,
                boxShadow: LIGHT.shadowFloat,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <FeatureIcon kind={feat.icon} size={38} />
            </div>
          );
        })}
      </div>

      {ringLabelOpacity > 0.01 && (
        <>
          <div
            style={{
              position: "absolute",
              left: isVertical ? 0 : 120,
              right: isVertical ? 0 : undefined,
              top: isVertical ? 260 : "50%",
              transform: isVertical ? undefined : "translateY(-50%)",
              textAlign: isVertical ? "center" : "left",
              fontFamily: FONTS.sans,
              fontSize: isVertical ? 66 : 64,
              fontWeight: 500,
              letterSpacing: -2.2,
              color: LIGHT.ink,
              opacity: ringLabelOpacity,
            }}
          >
            all from one
          </div>
          <div
            style={{
              position: "absolute",
              right: isVertical ? 0 : 120,
              left: isVertical ? 0 : undefined,
              bottom: isVertical ? 260 : undefined,
              top: isVertical ? undefined : "50%",
              transform: isVertical ? undefined : "translateY(-50%)",
              textAlign: isVertical ? "center" : "right",
              fontFamily: FONTS.serifItalic,
              fontStyle: "italic",
              fontSize: isVertical ? 76 : 74,
              fontWeight: 400,
              letterSpacing: -1.4,
              color: LIGHT.ink,
              opacity: ringLabelOpacity,
            }}
          >
            offline app.
          </div>
        </>
      )}
    </AbsoluteFill>
  );
};

// ---- Act 1 (0..174, 0.0s..2.9s): Snappy Inline Morph Hook ----
const StoryAct1Hook: React.FC<{ isVertical: boolean }> = ({ isVertical }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const introPull = interpolate(frame, [6, 48], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const cameraScale = interpolate(introPull, [0, 1], [1.62, 1.0]);

  const restOpacity = interpolate(frame, [26, 52], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const pillZoom = interpolate(frame, [72, 112], [1, isVertical ? 1.08 : 1.15], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });

  // Pointer glides onto [offline?] and clicks at frame 108 -> morphs to [anywhere.]
  const cursorP = interpolate(frame, [74, 104], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const cursorFade =
    interpolate(frame, [72, 84], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }) *
    interpolate(frame, [132, 152], [1, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  const isClicking = frame >= 104 && frame <= 112;
  const morphed = frame >= 108;
  const morphSpring = spring({
    frame: Math.max(0, frame - 108),
    fps,
    config: SPRING_SNAPPY,
  });

  // Crisp wipe into Act 2 white right on the 2.85s beat drop
  const whiteWipe = interpolate(frame, [154, 174], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: DARK.bg,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          transform: `scale(${cameraScale * pillZoom})`,
          display: "flex",
          flexDirection: isVertical ? "column" : "row",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "center",
          gap: 20,
          padding: isVertical ? "0 76px" : "0 120px",
          textAlign: "center",
          maxWidth: isVertical ? 960 : 1680,
          fontFamily: FONTS.sans,
          fontSize: isVertical ? 68 : 74,
          fontWeight: 500,
          letterSpacing: -2.4,
          lineHeight: 1.15,
          color: DARK.textPrimary,
          position: "relative",
        }}
      >
        <span>What if</span>
        <span style={{ opacity: restOpacity, color: DARK.textSecondary }}>
          you could message anyone
        </span>

        <span
          style={{
            opacity: restOpacity,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "10px 34px",
            borderRadius: 20,
            backgroundColor: morphed ? "#F5F6F8" : "#181A20",
            color: morphed ? "#0A0B0D" : DARK.textPrimary,
            border: `1.5px solid ${morphed ? "#F5F6F8" : "rgba(255,255,255,0.2)"}`,
            transform: `scale(${isClicking ? 0.94 : 1 + (morphed ? (1 - morphSpring) * 0.06 : 0)})`,
            position: "relative",
            minWidth: 340,
          }}
        >
          <span
            style={{
              fontFamily: morphed ? FONTS.serifItalic : FONTS.sans,
              fontStyle: morphed ? "italic" : "normal",
              fontWeight: morphed ? 400 : 500,
            }}
          >
            {morphed ? "anywhere." : "offline?"}
          </span>

          <PointerCursor
            x={interpolate(cursorP, [0, 1], [330, 225])}
            y={interpolate(cursorP, [0, 1], [140, 56])}
            clicking={isClicking}
            opacity={cursorFade}
          />
        </span>
      </div>

      {whiteWipe > 0.01 && (
        <AbsoluteFill
          style={{
            backgroundColor: LIGHT.bg,
            opacity: whiteWipe,
            pointerEvents: "none",
          }}
        />
      )}
    </AbsoluteFill>
  );
};

// ---- Act 3 & Act 4 Continuous Phone Stage (global frames 450..966, local 0..516) ----
const STORY_PEERS: DiscoveredPeer[] = [
  { name: "Anchal", emoji: "🐙", angleDeg: -42, appearFrame: 22, connected: true },
  { name: "Vibo", emoji: "🛸", angleDeg: 148, appearFrame: 175, connected: true },
];

const STORY_CHAT_ITEMS: ChatItem[] = [
  {
    id: "s1",
    kind: "text",
    sender: "peer",
    text: "Zero bars out here — still on Pulse?",
    time: "10:46 pm",
    appearFrame: 6,
  },
  {
    id: "s2",
    kind: "text",
    sender: "own",
    text: "Direct over Wi-Fi. Sending the photo now",
    time: "10:47 pm",
    appearFrame: 24,
    readFrame: 38,
  },
  {
    id: "s3",
    kind: "voice",
    sender: "peer",
    duration: "0:06",
    size: "49 KB",
    time: "10:47 pm",
    appearFrame: 44,
    playStartFrame: 52,
  },
  {
    id: "s4",
    kind: "file-offer",
    sender: "peer",
    fileName: "1000012286.jpg",
    fileTypeLabel: "Photo",
    fileSize: "594 KB",
    time: "10:48 pm",
    appearFrame: 62,
    acceptFrame: 120, // Global 728 + 120 = 848! Synced right to "You tap Accept..."
    completeFrame: 184, // Global 912! Photo blooms right on "...and it transfers right there!"
    completedImageSrc: staticFile("assets/story/landscape-mountain.jpg"),
  },
];

const StoryAct3And4Phone: React.FC<{ isVertical: boolean }> = ({ isVertical }) => {
  const globalFrame = useCurrentFrame(); // 450..966
  const { fps } = useVideoConfig();
  const f = globalFrame - 450; // local 0..516

  const riseP = spring({ frame: f, fps, config: SPRING_CINEMATIC });
  const riseY = interpolate(riseP, [0, 1], [520, 0]);

  // Smooth macro camera choreography synced to exact VO lines:
  //   - Radar macro: f 80..225
  //   - Chat crossfade: f 266..286 (global ~728)
  //   - Accept macro: f 338..468 (global 788..918)
  const radarMacro =
    interpolate(f, [72, 118], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.inOut(Easing.cubic),
    }) *
    interpolate(f, [205, 248], [1, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.inOut(Easing.cubic),
    });

  const acceptMacro =
    interpolate(f, [338, 382], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.inOut(Easing.cubic),
    }) *
    interpolate(f, [452, 494], [1, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.inOut(Easing.cubic),
    });

  const basePhoneScale = isVertical ? 1.38 : 0.94;
  const cameraScale =
    basePhoneScale * (1 + radarMacro * 0.28 + acceptMacro * 0.36);
  const cameraPanY = radarMacro * -28 + acceptMacro * -88;

  const chatMix = interpolate(f, [264, 286], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });

  const bannerLift =
    interpolate(f, [92, 122], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.out(Easing.cubic),
    }) *
    interpolate(f, [186, 214], [1, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });

  const trayOpacity =
    interpolate(f, [462, 484], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }) *
    interpolate(f, [498, 514], [1, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });

  const isChatPhase = f >= 274;
  const captionOpacity =
    interpolate(f, [16, 44], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }) *
    (1 - Math.max(radarMacro, acceptMacro) * 0.68);

  const darkExit = interpolate(f, [494, 516], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });

  // Pointer taps "Accept" dead-center at local f = 398 (= global 848!)
  const acceptCursorP = interpolate(f, [366, 394], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const acceptCursorVis =
    interpolate(f, [364, 376], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) *
    interpolate(f, [408, 424], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  return (
    <AbsoluteFill style={{ overflow: "hidden", backgroundColor: LIGHT.bg }}>
      <OrbitalWorld frame={globalFrame} fps={fps} isVertical={isVertical} />

      {/* Quiet contextual editorial caption */}
      <div
        style={{
          position: "absolute",
          top: isVertical ? 140 : "50%",
          left: isVertical ? 0 : 120,
          right: isVertical ? 0 : undefined,
          transform: isVertical ? undefined : "translateY(-50%)",
          width: isVertical ? "100%" : 520,
          textAlign: isVertical ? "center" : "left",
          padding: isVertical ? "0 70px" : 0,
          opacity: captionOpacity,
          zIndex: 12,
        }}
      >
        <div
          style={{
            fontFamily: FONTS.sans,
            fontSize: isVertical ? 64 : 66,
            fontWeight: 500,
            letterSpacing: -2.2,
            lineHeight: 1.08,
            color: LIGHT.ink,
          }}
        >
          {isChatPhase ? (
            <>
              Tap Accept. Transfers{" "}
              <span
                style={{
                  fontFamily: FONTS.serifItalic,
                  fontWeight: 400,
                  fontStyle: "italic",
                }}
              >
                instantly.
              </span>
            </>
          ) : (
            <>
              Nearby phones show up{" "}
              <span
                style={{
                  fontFamily: FONTS.serifItalic,
                  fontWeight: 400,
                  fontStyle: "italic",
                }}
              >
                right around you.
              </span>
            </>
          )}
        </div>
        <div
          style={{
            marginTop: 16,
            fontFamily: FONTS.sans,
            fontSize: isVertical ? 26 : 24,
            fontWeight: 400,
            color: LIGHT.ink2,
            lineHeight: 1.45,
          }}
        >
          {isChatPhase
            ? "No accounts. No servers. Explicit Decline or Accept before a single byte moves."
            : "Directly over Bluetooth & Wi-Fi. One tap and a 4-digit code to pair."}
        </div>
      </div>

      {/* Main Obsidian Phone */}
      <div
        style={{
          position: "absolute",
          left: isVertical ? "50%" : "64%",
          top: isVertical ? "58%" : "51%",
          transform: `translate(-50%, -50%) translateY(${riseY + cameraPanY}px) scale(${cameraScale})`,
          zIndex: 20,
        }}
      >
        <PhoneMockup width={435} height={860} airplaneMode backdrop="light">
          <div style={{ flex: 1, position: "relative", display: "flex" }}>
            {chatMix < 0.99 && (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  opacity: 1 - chatMix,
                }}
              >
                <PulseRadarScreen
                  frame={f}
                  fps={fps}
                  mode={f >= 48 ? 1 : 0}
                  fromMode={0}
                  mixProgress={interpolate(f, [48, 86], [0, 1], {
                    extrapolateLeft: "clamp",
                    extrapolateRight: "clamp",
                    easing: Easing.inOut(Easing.cubic),
                  })}
                  peers={STORY_PEERS}
                  connectBanner={{
                    name: "Anchal",
                    emoji: "🐙",
                    code: "9328",
                    appearFrame: 85,
                    acceptFrame: 185,
                  }}
                />
              </div>
            )}

            {chatMix > 0.01 && (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  opacity: chatMix,
                }}
              >
                <PulseChatScreen
                  frame={Math.max(0, f - 278)}
                  fps={fps}
                  peerName="Anchal"
                  peerEmoji="🐙"
                  subtitle="Connected"
                  items={STORY_CHAT_ITEMS}
                  typingRange={[12, 22]}
                />
              </div>
            )}
          </div>
        </PhoneMockup>

        {acceptCursorVis > 0.01 && (
          <PointerCursor
            x={interpolate(acceptCursorP, [0, 1], [350, 268])}
            y={interpolate(acceptCursorP, [0, 1], [590, 412])}
            clicking={f >= 394 && f <= 404}
            opacity={acceptCursorVis}
          />
        )}
      </div>

      {/* Real uploaded macro crop of `Anchal wants to connect` */}
      {bannerLift > 0.01 && !isVertical && (
        <div
          style={{
            position: "absolute",
            left: 120,
            bottom: 135,
            width: 520,
            borderRadius: 22,
            overflow: "hidden",
            boxShadow: LIGHT.shadowFloat,
            border: `1px solid ${LIGHT.hairlineStrong}`,
            opacity: bannerLift,
            transform: `translateY(${interpolate(bannerLift, [0, 1], [22, 0])}px)`,
            zIndex: 30,
          }}
        >
          <Img
            src={staticFile("assets/story/connect-banner.jpg")}
            style={{ width: "100%", height: "auto", display: "block" }}
          />
        </div>
      )}

      {/* Real uploaded Attachment Tray callout */}
      {trayOpacity > 0.01 && (
        <div
          style={{
            position: "absolute",
            left: isVertical ? "50%" : 120,
            bottom: isVertical ? 110 : 120,
            transform: isVertical ? "translateX(-50%)" : undefined,
            width: isVertical ? 760 : 500,
            borderRadius: 22,
            overflow: "hidden",
            boxShadow: LIGHT.shadowFloat,
            border: `1px solid ${LIGHT.hairlineStrong}`,
            opacity: trayOpacity,
            zIndex: 30,
          }}
        >
          <Img
            src={staticFile("assets/story/attach-tray.jpg")}
            style={{ width: "100%", height: "auto", display: "block" }}
          />
        </div>
      )}

      {darkExit > 0.01 && (
        <AbsoluteFill
          style={{
            backgroundColor: DARK.bg,
            opacity: darkExit,
            pointerEvents: "none",
          }}
        />
      )}
    </AbsoluteFill>
  );
};

// ---- Act 5 (966..1196, 230 frames): Diagonal Real-World Off-Grid Vignettes ----
const StoryAct5Vignettes: React.FC<{ isVertical: boolean }> = ({ isVertical }) => {
  const frame = useCurrentFrame(); // local 0..230
  const { fps } = useVideoConfig();

  const enterP = spring({ frame, fps, config: SPRING_CINEMATIC });
  const swapMix = interpolate(frame, [102, 128], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });

  const drift1 = interpolate(frame, [0, 130], [1.0, 1.07]);
  const drift2 = interpolate(frame, [102, 230], [1.02, 1.09]);

  const whiteExit = interpolate(frame, [206, 230], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });

  const cardW = isVertical ? 880 : 1240;
  const cardH = isVertical ? 960 : 620;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: DARK.bg,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          top: isVertical ? 260 : 108,
          left: isVertical ? 100 : 195,
          fontFamily: FONTS.sans,
          fontSize: isVertical ? 96 : 104,
          fontWeight: 500,
          letterSpacing: -3.4,
          color: DARK.textPrimary,
          opacity: enterP,
          zIndex: 20,
        }}
      >
        {swapMix < 0.5 ? "Zero" : "Always"}
      </div>

      <div
        style={{
          width: cardW,
          height: cardH,
          borderRadius: 34,
          overflow: "hidden",
          position: "relative",
          border: `1px solid ${DARK.hairlineStrong}`,
          opacity: enterP,
          transform: `scale(${interpolate(enterP, [0, 1], [0.95, 1])})`,
          zIndex: 10,
        }}
      >
        <Img
          src={staticFile("assets/story/landscape-mountain.jpg")}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transform: `scale(${drift1})`,
            opacity: 1 - swapMix,
          }}
        />
        <Img
          src={staticFile("assets/story/landscape-sky.jpg")}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transform: `scale(${drift2})`,
            opacity: swapMix,
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(180deg, rgba(5,6,7,0.16) 0%, rgba(5,6,7,0.08) 55%, rgba(5,6,7,0.62) 100%)",
          }}
        />
        <div
          style={{
            position: "absolute",
            left: 34,
            bottom: 34,
            padding: "14px 24px",
            borderRadius: 999,
            backgroundColor: "rgba(10, 11, 13, 0.84)",
            border: "1px solid rgba(255,255,255,0.14)",
            fontFamily: FONTS.sans,
            fontSize: isVertical ? 24 : 22,
            fontWeight: 400,
            color: DARK.textPrimary,
            display: "flex",
            alignItems: "center",
            gap: 12,
          }}
        >
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: "50%",
              backgroundColor: DARK.statusOnline,
            }}
          />
          <span>
            {swapMix < 0.5
              ? "Flight · Mountain trail · Festival — No signal"
              : "“Meet at the trailhead?” · Delivered offline ✓✓"}
          </span>
        </div>
      </div>

      <div
        style={{
          position: "absolute",
          bottom: isVertical ? 250 : 96,
          right: isVertical ? 100 : 195,
          fontFamily: FONTS.serifItalic,
          fontStyle: "italic",
          fontSize: isVertical ? 108 : 118,
          fontWeight: 400,
          letterSpacing: -2.0,
          color: DARK.textPrimary,
          opacity: enterP,
          zIndex: 20,
        }}
      >
        {swapMix < 0.5 ? "signal." : "connected."}
      </div>

      {whiteExit > 0.01 && (
        <AbsoluteFill
          style={{
            backgroundColor: LIGHT.bg,
            opacity: whiteExit,
            pointerEvents: "none",
            zIndex: 30,
          }}
        />
      )}
    </AbsoluteFill>
  );
};

// ---- Act 6 (1196..1470, 274 frames): Play Store Launch Brand Lockup ----
const StoryAct6Lockup: React.FC<{ isVertical: boolean }> = ({ isVertical }) => {
  const frame = useCurrentFrame(); // local 0..274
  const { fps } = useVideoConfig();

  // "Only possible" (0..62) -> logo blooms center (58) -> glides left (92..130) -> "Pulse" + "Try now on Google Play"
  const phraseIn = spring({ frame: Math.max(0, frame - 4), fps, config: SPRING_SNAPPY });
  const phraseOut = interpolate(frame, [46, 64], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const logoSlide = interpolate(frame, [90, 128], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });
  const wordmarkOpacity = interpolate(frame, [104, 134], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const ctaSpring = spring({
    frame: Math.max(0, frame - 122),
    fps,
    config: SPRING_SNAPPY,
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: LIGHT.bg,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      {frame < 68 && (
        <div
          style={{
            position: "absolute",
            fontFamily: FONTS.sans,
            fontSize: isVertical ? 76 : 88,
            fontWeight: 500,
            letterSpacing: -2.8,
            color: LIGHT.ink,
            opacity: phraseIn * phraseOut,
            transform: `translateY(${interpolate(phraseIn, [0, 1], [16, 0])}px)`,
            textAlign: "center",
            padding: "0 70px",
          }}
        >
          Only{" "}
          <span
            style={{
              fontFamily: FONTS.serifItalic,
              fontWeight: 400,
              fontStyle: "italic",
            }}
          >
            possible
          </span>
        </div>
      )}

      {frame >= 56 && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 38,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              position: "relative",
              height: isVertical ? 200 : 210,
            }}
          >
            <div
              style={{
                transform: `translateX(${interpolate(logoSlide, [0, 1], [0, isVertical ? -155 : -175])}px)`,
              }}
            >
              <PulseDotLogo
                size={isVertical ? 175 : 195}
                frame={frame - 56}
                fps={fps}
                variant="dark-on-light"
              />
            </div>

            <div
              style={{
                position: "absolute",
                left: "50%",
                transform: `translateX(${interpolate(logoSlide, [0, 1], [-10, isVertical ? -42 : -46])}px)`,
                fontFamily: FONTS.sans,
                fontSize: isVertical ? 120 : 136,
                fontWeight: 500,
                letterSpacing: -4.8,
                color: LIGHT.ink,
                opacity: wordmarkOpacity,
                lineHeight: 1,
              }}
            >
              Pulse
            </div>
          </div>

          <div
            style={{
              opacity: ctaSpring,
              transform: `translateY(${interpolate(ctaSpring, [0, 1], [16, 0])}px)`,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 16,
            }}
          >
            {/* Primary Play Store Launch Pill */}
            <div
              style={{
                backgroundColor: LIGHT.obsidian,
                color: "#FFFFFF",
                padding: "20px 44px",
                borderRadius: 999,
                fontFamily: FONTS.sans,
                fontSize: isVertical ? 28 : 26,
                fontWeight: 500,
                letterSpacing: -0.3,
                boxShadow: LIGHT.shadowFloat,
                display: "inline-flex",
                alignItems: "center",
                gap: 14,
              }}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                <path d="M4.5 3.2c-.3.3-.5.8-.5 1.4v14.8c0 .6.2 1.1.5 1.4l.1.1L13.5 12v-.1L4.6 3.1l-.1.1zm11.9 11.7-2.9-2.9v-.1l2.9-2.9.1.1 3.4 2c1 .5 1 1.4 0 2l-3.4 1.9-.1-.1zm-3.1-2.8-8 8c.3.3.9.4 1.5 0l9.3-5.3-2.8-2.7zm0-2.2 2.8-2.7-9.3-5.3c-.6-.4-1.2-.3-1.5 0l8 8z" />
              </svg>
              <span>Try now on Google Play</span>
            </div>

            <div
              style={{
                fontFamily: FONTS.sans,
                fontSize: isVertical ? 22 : 20,
                fontWeight: 400,
                color: LIGHT.ink2,
              }}
            >
              pulse.zarasana.com · Free forever · Zero internet
            </div>
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};

// ---- Master Energetic 24.5s Story Composition (1470 frames @ 60fps) ----
const PulseStoryBase: React.FC = () => {
  const { width, height } = useVideoConfig();
  const frame = useCurrentFrame();
  const isVertical = height > width;

  return (
    <AbsoluteFill style={{ backgroundColor: DARK.bg }}>
      {/* Energetic 120 BPM electronic launch groove (sidechain-ducked under VO!) */}
      <Audio src={staticFile("audio/story-ambient-bed.wav")} volume={0.82} />

      {/* Expressive human-modulated launch voiceover (en-US-AndrewNeural, broadcast mastered) */}
      <Sequence from={15} durationInFrames={150}>
        <Audio src={staticFile("audio/story-vo_1.wav")} volume={1.0} />
      </Sequence>
      <Sequence from={182} durationInFrames={265}>
        <Audio src={staticFile("audio/story-vo_2.wav")} volume={1.0} />
      </Sequence>
      <Sequence from={464} durationInFrames={260}>
        <Audio src={staticFile("audio/story-vo_3.wav")} volume={1.0} />
      </Sequence>
      <Sequence from={740} durationInFrames={220}>
        <Audio src={staticFile("audio/story-vo_4.wav")} volume={1.0} />
      </Sequence>
      <Sequence from={979} durationInFrames={215}>
        <Audio src={staticFile("audio/story-vo_5.wav")} volume={1.0} />
      </Sequence>
      <Sequence from={1209} durationInFrames={170}>
        <Audio src={staticFile("audio/story-vo_6.wav")} volume={1.0} />
      </Sequence>

      {/* Crisp synced Foley accents */}
      <Sequence from={108} durationInFrames={25}>
        <Audio src={staticFile("audio/sfx-toggle.wav")} volume={0.75} />
      </Sequence>
      <Sequence from={535} durationInFrames={50}>
        <Audio src={staticFile("audio/pulse-notify.wav")} volume={0.6} />
      </Sequence>
      <Sequence from={635} durationInFrames={25}>
        <Audio src={staticFile("audio/sfx-toggle.wav")} volume={0.6} />
      </Sequence>
      <Sequence from={848} durationInFrames={25}>
        <Audio src={staticFile("audio/sfx-toggle.wav")} volume={0.75} />
      </Sequence>
      <Sequence from={912} durationInFrames={55}>
        <Audio src={staticFile("audio/sfx-complete.wav")} volume={0.65} />
      </Sequence>

      {/* Continuous Visual Acts */}
      {frame < 174 && (
        <Sequence from={0} durationInFrames={174}>
          <StoryAct1Hook isVertical={isVertical} />
        </Sequence>
      )}
      {frame >= 174 && frame < 450 && (
        <OrbitalWorld frame={frame} fps={60} isVertical={isVertical} />
      )}
      {frame >= 450 && frame < 966 && (
        <StoryAct3And4Phone isVertical={isVertical} />
      )}
      {frame >= 966 && frame < 1196 && (
        <Sequence from={966} durationInFrames={230}>
          <StoryAct5Vignettes isVertical={isVertical} />
        </Sequence>
      )}
      {frame >= 1196 && (
        <Sequence from={1196} durationInFrames={274}>
          <StoryAct6Lockup isVertical={isVertical} />
        </Sequence>
      )}
    </AbsoluteFill>
  );
};

export const PulseStory: React.FC = () => <PulseStoryBase />;
export const PulseStoryVertical: React.FC = () => <PulseStoryBase />;
