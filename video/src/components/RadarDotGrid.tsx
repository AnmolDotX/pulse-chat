import React, { useEffect, useRef } from "react";

interface RadarDotGridProps {
  size: number;
  time: number;
  accentColor: string;
  waveStrength?: number;
  style?: React.CSSProperties;
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Deterministic spacetime-fabric gravitational-lens dot grid ported from
 * Pulse's RadarCanvas.tsx (DOT_GRID_SKSL).
 */
export const RadarDotGrid: React.FC<RadarDotGridProps> = ({
  size,
  time,
  accentColor,
  waveStrength = 1,
  style,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;

    const dpr = 1.5;
    const px = Math.round(size * dpr);
    if (cv.width !== px || cv.height !== px) {
      cv.width = px;
      cv.height = px;
    }

    ctx.clearRect(0, 0, px, px);
    const half = px * 0.5;
    const spacing = 19 * dpr;
    const dotR = 1.35 * dpr;
    const [ar, ag, ab] = hexToRgbTuple(accentColor);

    const wavePhase = ((time * 0.34) % 1 + 1) % 1;
    const waveR = 0.44 + (1.06 - 0.44) * wavePhase;
    const waveFade =
      smoothstep(0.0, 0.14, wavePhase) * smoothstep(1.0, 0.72, wavePhase);

    const cols = Math.ceil(px / spacing) + 2;
    for (let gy = -2; gy <= cols; gy++) {
      for (let gx = -2; gx <= cols; gx++) {
        const wx = gx * spacing;
        const wy = gy * spacing;
        const dx = (wx - half) / half;
        const dy = (wy - half) / half;
        const r = Math.hypot(dx, dy);
        if (r < 0.42 || r > 1.02) continue;

        // Subtle gravitational warp pulling dots toward orb
        const bend = 1 + 0.14 * Math.exp(-r * r * 2.5);
        const sx = half + (wx - half) * bend;
        const sy = half + (wy - half) * bend;
        const sr = Math.hypot((sx - half) / half, (sy - half) / half);

        const centerFade = smoothstep(0.48, 0.72, sr);
        const outerFade = smoothstep(1.0, 0.72, sr);
        const mask = centerFade * outerFade;
        if (mask < 0.02) continue;

        const waveBand = Math.exp(-Math.pow((sr - waveR) * 10.0, 2));
        const wave = waveBand * waveFade * waveStrength;
        const alpha = Math.min(1, mask * (0.28 + wave * 0.65));

        const mixT = wave * 0.75;
        const cr = Math.round(255 * (1 - mixT) + ar * mixT);
        const cg = Math.round(255 * (1 - mixT) + ag * mixT);
        const cb = Math.round(255 * (1 - mixT) + ab * mixT);

        ctx.fillStyle = `rgba(${cr},${cg},${cb},${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, dotR * (1 + wave * 0.45), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, [size, time, accentColor, waveStrength]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        width: size,
        height: size,
        display: "block",
        ...style,
      }}
    />
  );
};
