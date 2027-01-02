import React from "react";
import { interpolate, spring } from "remotion";
import {
  DARK,
  FONTS,
  PROMO_ORBS,
  SPRING_SNAPPY,
  type PromoOrbMode,
} from "../design/tokens";
import { OrbCanvas } from "./OrbCanvas";
import { RadarDotGrid } from "./RadarDotGrid";

export interface DiscoveredPeer {
  name: string;
  emoji: string;
  angleDeg: number;
  appearFrame: number;
  connected?: boolean;
}

export interface ConnectRequestBanner {
  name: string;
  emoji: string;
  code: string;
  appearFrame: number;
  acceptFrame?: number;
}

interface PulseRadarScreenProps {
  frame: number;
  fps: number;
  mode: PromoOrbMode;
  fromMode?: PromoOrbMode;
  mixProgress?: number;
  peers?: DiscoveredPeer[];
  connectBanner?: ConnectRequestBanner;
  showThemeBadge?: boolean;
}

/**
 * 100% faithful dark-mode recreation of Pulse's real Radar screen &
 * ConnectedDevicesSheet.tsx:
 *   - Top `● Discovering…  ||`
 *   - Spacetime dot-grid + real WebGL2 orb (only the orb emits its own aura)
 *   - Orbiting peer chips (`🐙 • Anchal`)
 *   - Optional authentic consent toast (`Anchal wants to connect · Code: 9328`)
 *   - Real ConnectedDevicesSheet (`Active nearby [count]`, monochrome rows with
 *     chevron `›`, NO fake green buttons) + floating pill dock
 */
export const PulseRadarScreen: React.FC<PulseRadarScreenProps> = ({
  frame,
  fps,
  mode,
  fromMode = mode,
  mixProgress = 1,
  peers = [],
  connectBanner,
  showThemeBadge = false,
}) => {
  const time = frame / fps;
  const activeOrb = PROMO_ORBS[mode] ?? PROMO_ORBS[0];
  const visiblePeers = peers.filter((p) => frame >= p.appearFrame);
  const pulseDot = 0.55 + 0.45 * Math.sin(time * 4.5);

  const bannerVisible =
    connectBanner !== undefined &&
    frame >= connectBanner.appearFrame &&
    (connectBanner.acceptFrame === undefined ||
      frame < connectBanner.acceptFrame + 16);

  return (
    <div
      style={{
        flex: 1,
        backgroundColor: DARK.appBg,
        display: "flex",
        flexDirection: "column",
        position: "relative",
        fontFamily: FONTS.sans,
        color: DARK.textPrimary,
      }}
    >
      {/* Top Discovering status matching real app screenshot */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          paddingTop: 14,
          paddingBottom: 4,
          zIndex: 10,
        }}
      >
        <div
          style={{
            width: 7,
            height: 7,
            borderRadius: "50%",
            backgroundColor: DARK.statusOnline,
            opacity: pulseDot,
          }}
        />
        <span
          style={{
            fontSize: 14.5,
            fontWeight: 400,
            color: "rgba(245,246,248,0.82)",
            letterSpacing: -0.1,
          }}
        >
          Discovering…
        </span>
        <span
          style={{
            fontSize: 11,
            color: DARK.textMuted,
            letterSpacing: 1.5,
            marginLeft: 2,
          }}
        >
          ||
        </span>
      </div>

      {/* Radar Canvas + WebGL2 Orb */}
      <div
        style={{
          flex: 1,
          position: "relative",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          marginTop: -8,
        }}
      >
        {/* Spacetime warped dot grid (pure monochrome / subtle wave) */}
        <div style={{ position: "absolute" }}>
          <RadarDotGrid
            size={360}
            time={time}
            accentColor={activeOrb.accent}
            waveStrength={0.85}
          />
        </div>

        {/* Real 3D WebGL2 volumetric orb (sole colored aura source) */}
        <div style={{ position: "relative", zIndex: 3 }}>
          <OrbCanvas
            size={270}
            time={time}
            mode={mode}
            fromMode={fromMode}
            mixProgress={mixProgress}
          />
        </div>

        {/* Orbiting discovered peer chips matching real screenshot */}
        {peers.map((peer) => {
          if (frame < peer.appearFrame) return null;
          const p = spring({
            frame: frame - peer.appearFrame,
            fps,
            config: SPRING_SNAPPY,
          });
          const rad = (peer.angleDeg * Math.PI) / 180;
          const orbitR = 104;
          const x = Math.cos(rad) * orbitR;
          const y = Math.sin(rad) * orbitR;
          const floatY = Math.sin(time * 2.2 + peer.angleDeg) * 2.5;

          return (
            <div
              key={peer.name}
              style={{
                position: "absolute",
                transform: `translate(${x}px, ${y + floatY}px) scale(${p})`,
                opacity: interpolate(p, [0, 0.4, 1], [0, 1, 1]),
                zIndex: 12,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 4,
              }}
            >
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: "50%",
                  background: "#121418",
                  border: "1.5px solid rgba(245, 246, 248, 0.85)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 20,
                  boxShadow: "0 8px 20px rgba(0,0,0,0.6)",
                }}
              >
                {peer.emoji}
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "2px 9px",
                  borderRadius: 99,
                  background: "rgba(10, 11, 13, 0.88)",
                  border: "1px solid rgba(255,255,255,0.12)",
                  fontSize: 11.5,
                  fontWeight: 500,
                }}
              >
                <span
                  style={{
                    width: 5,
                    height: 5,
                    borderRadius: "50%",
                    backgroundColor: DARK.textPrimary,
                  }}
                />
                <span>{peer.name}</span>
              </div>
            </div>
          );
        })}

        {/* Subtle Theme indicator pill */}
        {showThemeBadge && (
          <div
            style={{
              position: "absolute",
              bottom: bannerVisible ? 78 : 14,
              padding: "4px 12px",
              borderRadius: 99,
              background: "rgba(20, 22, 26, 0.88)",
              border: `1px solid ${DARK.hairline}`,
              fontSize: 11.5,
              fontWeight: 400,
              color: DARK.textSecondary,
              zIndex: 10,
            }}
          >
            Theme ·{" "}
            <span style={{ color: DARK.textPrimary, fontWeight: 500 }}>
              {activeOrb.name}
            </span>
          </div>
        )}

        {/* Real Connection Request Consent Toast (from Play Store screenshot) */}
        {bannerVisible && connectBanner && (() => {
          const pIn = spring({
            frame: frame - connectBanner.appearFrame,
            fps,
            config: SPRING_SNAPPY,
          });
          const accepted =
            connectBanner.acceptFrame !== undefined &&
            frame >= connectBanner.acceptFrame;
          const pOut =
            connectBanner.acceptFrame !== undefined
              ? interpolate(
                  frame,
                  [connectBanner.acceptFrame + 6, connectBanner.acceptFrame + 16],
                  [1, 0],
                  { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
                )
              : 1;

          return (
            <div
              style={{
                position: "absolute",
                bottom: 12,
                left: 14,
                right: 14,
                padding: "11px 13px",
                borderRadius: 16,
                backgroundColor: "rgba(18, 20, 25, 0.96)",
                border: "1px solid rgba(255,255,255,0.12)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                transform: `translateY(${interpolate(pIn, [0, 1], [16, 0])}px)`,
                opacity: pIn * pOut,
                zIndex: 18,
                boxShadow: "0 12px 30px rgba(0,0,0,0.65)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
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
                  {connectBanner.emoji}
                </div>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 500, color: DARK.textPrimary }}>
                    {connectBanner.name} wants to connect
                  </div>
                  <div style={{ fontSize: 11, color: DARK.textSecondary, marginTop: 1 }}>
                    Code: {connectBanner.code} · now
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                <div
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: "50%",
                    backgroundColor: "rgba(255,255,255,0.06)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 12,
                    color: DARK.textSecondary,
                  }}
                >
                  ✕
                </div>
                <div
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: "50%",
                    backgroundColor: accepted
                      ? "#F5F6F8"
                      : "rgba(255,255,255,0.14)",
                    color: accepted ? "#0A0B0D" : DARK.textPrimary,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 13,
                    transform: accepted ? "scale(0.92)" : "scale(1)",
                  }}
                >
                  ✓
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Real ConnectedDevicesSheet (#111318, monochrome rows + chevron, NO fake Chat buttons) */}
      <div
        style={{
          height: 256,
          backgroundColor: "#111318",
          borderTopLeftRadius: 26,
          borderTopRightRadius: 26,
          padding: "10px 18px 80px",
          display: "flex",
          flexDirection: "column",
          borderTop: `1px solid ${DARK.hairline}`,
          position: "relative",
        }}
      >
        <div
          style={{
            width: 34,
            height: 3.5,
            borderRadius: 99,
            backgroundColor: "rgba(255,255,255,0.18)",
            alignSelf: "center",
            marginBottom: 10,
          }}
        />

        {/* Header row matching ConnectedDevicesSheet.tsx */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            paddingBottom: 10,
            borderBottom: `1px solid ${DARK.hairline}`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 15, fontWeight: 500, color: DARK.textPrimary }}>
              Active nearby
            </span>
            <span
              style={{
                backgroundColor: DARK.surfaceMuted,
                color: DARK.textSecondary,
                fontSize: 11.5,
                fontWeight: 500,
                padding: "1.5px 8px",
                borderRadius: 99,
              }}
            >
              {visiblePeers.length}
            </span>
          </div>
          <div
            style={{
              width: 26,
              height: 26,
              borderRadius: "50%",
              backgroundColor: DARK.surfaceMuted,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: DARK.textSecondary,
              fontSize: 13,
            }}
          >
            ⌄
          </div>
        </div>

        {/* Peer list rows (exact ConnectedDevicesSheet layout: avatar + status dot + name + Connected + chevron ›) */}
        <div style={{ display: "flex", flexDirection: "column" }}>
          {visiblePeers.length === 0 ? (
            <div
              style={{
                paddingTop: 22,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 8,
                color: DARK.textMuted,
                fontSize: 12.5,
              }}
            >
              <span>No active devices nearby</span>
            </div>
          ) : (
            visiblePeers.slice(0, 2).map((peer, idx) => {
              const p = spring({
                frame: Math.max(0, frame - peer.appearFrame),
                fps,
                config: SPRING_SNAPPY,
              });
              const isConnected = peer.connected ?? true;
              return (
                <div
                  key={peer.name}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    padding: "11px 2px",
                    borderBottom:
                      idx < visiblePeers.slice(0, 2).length - 1
                        ? `1px solid ${DARK.hairline}`
                        : "none",
                    opacity: p,
                    transform: `translateY(${interpolate(p, [0, 1], [10, 0])}px)`,
                  }}
                >
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: "50%",
                      backgroundColor: DARK.surfaceMuted,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 17,
                      position: "relative",
                      flexShrink: 0,
                    }}
                  >
                    {peer.emoji}
                    <div
                      style={{
                        position: "absolute",
                        right: 0,
                        bottom: 0,
                        width: 9,
                        height: 9,
                        borderRadius: "50%",
                        backgroundColor: DARK.statusOnline,
                        border: "1.5px solid #111318",
                      }}
                    />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 14, fontWeight: 500, color: DARK.textPrimary }}>
                      {peer.name}
                    </div>
                    <div
                      style={{
                        fontSize: 11.5,
                        fontWeight: 400,
                        color: isConnected ? DARK.statusOnline : DARK.textSecondary,
                        marginTop: 1,
                      }}
                    >
                      {isConnected ? "Connected" : "In range · tap to chat"}
                    </div>
                  </div>
                  {/* Authentic trailing chevron — NO green button */}
                  <span style={{ fontSize: 17, color: DARK.textMuted, paddingRight: 4 }}>
                    ›
                  </span>
                </div>
              );
            })
          )}
        </div>

        {/* Real FloatingTabBar monochrome dock */}
        <div
          style={{
            position: "absolute",
            bottom: 14,
            left: "50%",
            transform: "translateX(-50%)",
            height: 50,
            padding: "0 10px",
            borderRadius: 99,
            backgroundColor: "rgba(22, 24, 29, 0.94)",
            border: `1px solid ${DARK.hairline}`,
            display: "flex",
            alignItems: "center",
            gap: 10,
          }}
        >
          <div
            style={{
              width: 44,
              height: 36,
              borderRadius: 99,
              backgroundColor: "rgba(255,255,255,0.11)",
              border: "1px solid rgba(255,255,255,0.14)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: DARK.textPrimary,
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
              <circle cx="12" cy="12" r="2" fill="currentColor" />
              <path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49" strokeLinecap="round" />
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14" strokeLinecap="round" />
            </svg>
          </div>
          <div style={{ width: 38, display: "flex", justifyContent: "center", color: "rgba(255,255,255,0.48)" }}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
            </svg>
          </div>
          <div style={{ width: 38, display: "flex", justifyContent: "center", color: "rgba(255,255,255,0.48)" }}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <line x1="19" y1="8" x2="19" y2="14" />
              <line x1="22" y1="11" x2="16" y2="11" />
            </svg>
          </div>
          <div
            style={{
              width: 30,
              height: 30,
              borderRadius: "50%",
              backgroundColor: DARK.surfaceMuted,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 15,
            }}
          >
            🦊
          </div>
        </div>
      </div>
    </div>
  );
};
