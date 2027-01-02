import React from "react";
import { DARK, FONTS } from "../design/tokens";

interface PhoneMockupProps {
  width?: number;
  height?: number;
  airplaneMode?: boolean;
  /** Light backdrop uses a clean studio drop shadow; dark backdrop uses subtle monochrome bezel contrast. */
  backdrop?: "dark" | "light";
  children: React.ReactNode;
  style?: React.CSSProperties;
}

/**
 * Monochrome obsidian flagship Android hardware frame matching the real
 * Pulse Play Store visuals and pulse.zarasana.com hero frame.
 */
export const PhoneMockup: React.FC<PhoneMockupProps> = ({
  width = 430,
  height = 860,
  airplaneMode = true,
  backdrop = "dark",
  children,
  style,
}) => {
  const radius = Math.round(width * 0.115);
  const innerRadius = radius - 9;

  return (
    <div
      style={{
        width,
        height,
        borderRadius: radius,
        padding: 9,
        backgroundColor: "#141518",
        border:
          backdrop === "dark"
            ? "1.5px solid rgba(255, 255, 255, 0.22)"
            : "1.5px solid rgba(17, 18, 20, 0.88)",
        boxShadow:
          backdrop === "light"
            ? "0 36px 80px -20px rgba(17, 18, 20, 0.28), 0 8px 22px rgba(17, 18, 20, 0.10)"
            : "0 36px 90px rgba(0, 0, 0, 0.85)",
        position: "relative",
        boxSizing: "border-box",
        ...style,
      }}
    >
      {/* Subtle monochrome hardware side buttons */}
      <div
        style={{
          position: "absolute",
          right: -3,
          top: height * 0.24,
          width: 2.5,
          height: height * 0.1,
          borderRadius: "0 2px 2px 0",
          background:
            backdrop === "dark"
              ? "rgba(255,255,255,0.22)"
              : "rgba(17,18,20,0.45)",
        }}
      />
      <div
        style={{
          position: "absolute",
          right: -3,
          top: height * 0.37,
          width: 2.5,
          height: height * 0.06,
          borderRadius: "0 2px 2px 0",
          background:
            backdrop === "dark"
              ? "rgba(255,255,255,0.18)"
              : "rgba(17,18,20,0.38)",
        }}
      />

      {/* Screen canvas */}
      <div
        style={{
          width: "100%",
          height: "100%",
          borderRadius: innerRadius,
          backgroundColor: DARK.appBg,
          overflow: "hidden",
          position: "relative",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* Minimal authentic Android status bar */}
        <div
          style={{
            height: 40,
            padding: "8px 24px 0",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontFamily: FONTS.sans,
            fontSize: 13,
            fontWeight: 500,
            color: DARK.textPrimary,
            zIndex: 20,
            position: "relative",
            flexShrink: 0,
          }}
        >
          <span>10:48</span>

          {/* Punch-hole camera */}
          <div
            style={{
              width: 12,
              height: 12,
              borderRadius: "50%",
              background: "#020203",
              border: "1px solid rgba(255,255,255,0.08)",
            }}
          />

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              color: "rgba(245,246,248,0.85)",
            }}
          >
            {airplaneMode && (
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z" />
              </svg>
            )}
            {/* Bluetooth minimal glyph */}
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m7 7 10 10-5 5V2l5 5L7 17" />
            </svg>
            {/* Clean compact battery indicator */}
            <div
              style={{
                border: "1px solid rgba(245,246,248,0.4)",
                borderRadius: 4,
                padding: "0.5px 5px",
                fontSize: 10,
                fontWeight: 500,
                lineHeight: "14px",
                color: DARK.textPrimary,
              }}
            >
              89
            </div>
          </div>
        </div>

        {/* App content */}
        <div
          style={{
            flex: 1,
            position: "relative",
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
          }}
        >
          {children}
        </div>

        {/* Subtle Android 3-button nav bar matching Play Store screenshots */}
        <div
          style={{
            height: 30,
            backgroundColor: "#0A0B0D",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-around",
            padding: "0 76px 4px",
            color: "rgba(245,246,248,0.45)",
            flexShrink: 0,
          }}
        >
          <span style={{ fontSize: 11, letterSpacing: 1 }}>|||</span>
          <div
            style={{
              width: 11,
              height: 11,
              borderRadius: "50%",
              border: "1.4px solid rgba(245,246,248,0.45)",
            }}
          />
          <span style={{ fontSize: 14, lineHeight: 1 }}>‹</span>
        </div>
      </div>
    </div>
  );
};
