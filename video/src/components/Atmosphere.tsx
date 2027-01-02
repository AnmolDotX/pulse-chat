import React from "react";
import { DARK, FONTS, LIGHT } from "../design/tokens";

interface MonochromeCanvasProps {
  theme: "dark" | "light";
  showRings?: boolean;
  ringCenterY?: string;
}

/**
 * Clean, monotonic studio backdrop — zero AI-style colored gradients.
 * - Dark mode (9:16 Short): pure matte obsidian #050607 with optional ultra-subtle
 *   monochrome concentric radar rings matching the Pulse Play Store visuals.
 * - Light mode (16:9 Trailer): airy monochrome white #FAFAFB matching pulse.zarasana.com.
 */
export const MonochromeCanvas: React.FC<MonochromeCanvasProps> = ({
  theme,
  showRings = false,
  ringCenterY = "56%",
}) => {
  const isDark = theme === "dark";
  const ringStroke = isDark
    ? "rgba(255, 255, 255, 0.055)"
    : "rgba(17, 18, 20, 0.045)";

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 0,
        backgroundColor: isDark ? DARK.bg : LIGHT.bg,
        overflow: "hidden",
        pointerEvents: "none",
      }}
    >
      {showRings && (
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: ringCenterY,
            transform: "translate(-50%, -50%)",
            width: 1100,
            height: 1100,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {[420, 620, 820, 1020].map((d) => (
            <div
              key={d}
              style={{
                position: "absolute",
                width: d,
                height: d,
                borderRadius: "50%",
                border: `1px solid ${ringStroke}`,
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
};

interface EditorialPillProps {
  label: string;
  theme: "dark" | "light";
  showDot?: boolean;
  dotColor?: string;
  icon?: React.ReactNode;
  style?: React.CSSProperties;
}

/**
 * Refined monochrome pill matching pulse.zarasana.com's eyebrow & floating pills.
 * Strictly font-weight 400/500, zero neon borders or glow.
 */
export const EditorialPill: React.FC<EditorialPillProps> = ({
  label,
  theme,
  showDot = false,
  dotColor,
  icon,
  style,
}) => {
  const isDark = theme === "dark";
  const dot = dotColor ?? (isDark ? DARK.statusOnline : LIGHT.statusOnline);

  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 10,
        padding: "10px 20px",
        borderRadius: 999,
        backgroundColor: isDark ? "rgba(255, 255, 255, 0.06)" : LIGHT.surface,
        border: `1px solid ${isDark ? DARK.hairline : LIGHT.hairline}`,
        boxShadow: isDark ? "0 10px 30px rgba(0,0,0,0.45)" : LIGHT.shadowSoft,
        fontFamily: FONTS.sans,
        fontSize: 18,
        fontWeight: 400,
        letterSpacing: -0.1,
        color: isDark ? DARK.textSecondary : LIGHT.ink2,
        whiteSpace: "nowrap",
        ...style,
      }}
    >
      {showDot && (
        <span
          style={{
            width: 7,
            height: 7,
            borderRadius: "50%",
            backgroundColor: dot,
            flexShrink: 0,
          }}
        />
      )}
      {icon}
      <span>{label}</span>
    </div>
  );
};
