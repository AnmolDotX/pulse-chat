import React from "react";
import { interpolate, spring } from "remotion";
import { PULSE_LOGO_DOTS } from "../design/pulseLogoDots";

interface PulseDotLogoProps {
  size: number;
  frame: number;
  fps: number;
  /** "light-on-dark" renders crisp white/silver dots on obsidian; "dark-on-light" renders black/gray dots on white. */
  variant?: "light-on-dark" | "dark-on-light";
}

/**
 * Pure monochrome animated halftone SVG logo matching pulse.zarasana.com &
 * src/components/pulseLogoDots.ts. Zero colored glow or gradients.
 */
export const PulseDotLogo: React.FC<PulseDotLogoProps> = ({
  size,
  frame,
  fps,
  variant = "light-on-dark",
}) => {
  const isLightOnDark = variant === "light-on-dark";
  const coreColor = isLightOnDark ? "#F5F6F8" : "#111214";
  const outerColor = isLightOnDark
    ? "rgba(245, 246, 248, 0.34)"
    : "rgba(17, 18, 20, 0.24)";

  return (
    <div
      style={{
        width: size,
        height: size,
        position: "relative",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 1 1"
        style={{ overflow: "visible", position: "relative" }}
      >
        {PULSE_LOGO_DOTS.map((dot, idx) => {
          const ringOrder = 7 - dot.ring;
          const delay = ringOrder * 2.2 + (idx % 5) * 0.3;
          const p = spring({
            frame: Math.max(0, frame - delay),
            fps,
            config: { damping: 16, stiffness: 190, mass: 0.65 },
          });
          const scale = interpolate(p, [0, 1], [0, 1]);
          const opacity = interpolate(p, [0, 0.35, 1], [0, 0.9, 1]);

          // Subtle concentric breathing wave once settled (pure monochrome)
          const wave =
            frame > 34
              ? 1 +
                0.06 *
                  Math.sin(
                    (frame / fps) * 3.8 -
                      Math.hypot(dot.x - 0.5, dot.y - 0.5) * 14
                  )
              : 1;

          return (
            <circle
              key={idx}
              cx={dot.x}
              cy={dot.y}
              r={dot.r * scale * wave}
              fill={dot.isCore ? coreColor : outerColor}
              opacity={opacity}
            />
          );
        })}
      </svg>
    </div>
  );
};
