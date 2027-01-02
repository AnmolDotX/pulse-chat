import React, { useEffect, useRef } from "react";
import { PROMO_ORBS, type PromoOrbMode } from "../design/tokens";

const VS = `#version 300 es
layout(location=0) in vec2 v;
void main() {
  gl_Position = vec4(v, 0.0, 1.0);
}
`;

// Deterministic 3D volumetric WebGL2 orb shader ported directly from Pulse's
// SkSL + Website shaders. Supports 5 modes:
//   0: Pulse Monochrome liquid obsidian-to-silver sphere
//   1: Rift emerald magma fissures
//   2: Crimson scarlet weave + emblem SDF
//   3: Nocturne obsidian storm + lightning + crest SDF
//   4: Aether liquid-chrome sphere + orbital rings
const FS = `#version 300 es
precision highp float;
uniform vec2 R;
uniform float T, M, P, K, S;
uniform vec3 A, B, C, D;
out vec4 o;

float pw(float x, float y) { return pow(max(x, 1e-4), y); }
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f *= f * (3.0 - 2.0 * f);
  return mix(
    mix(h(i), h(i + vec2(1.0, 0.0)), f.x),
    mix(h(i + vec2(0.0, 1.0)), h(i + 1.0), f.x),
    f.y
  );
}
float fb(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * n2(p);
    p = p * 2.05 + 1.7;
    a *= 0.5;
  }
  return v;
}
float sg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0));
}
float spi(vec2 q) {
  vec2 s = vec2(abs(q.x), q.y);
  float d = min(
    length((s - vec2(0.0, 0.13)) / vec2(0.1, 0.11)) * 0.1 - 0.1,
    length((s - vec2(0.0, -0.14)) / vec2(0.13, 0.19)) * 0.13 - 0.13
  );
  d = min(d, min(sg(s, vec2(0.07, 0.15), vec2(0.28, 0.28)), sg(s, vec2(0.28, 0.28), vec2(0.21, 0.48))) - 0.022);
  d = min(d, min(sg(s, vec2(0.09, 0.10), vec2(0.36, 0.17)), sg(s, vec2(0.36, 0.17), vec2(0.43, 0.34))) - 0.022);
  d = min(d, min(sg(s, vec2(0.09, 0.03), vec2(0.36, -0.05)), sg(s, vec2(0.36, -0.05), vec2(0.43, -0.26))) - 0.022);
  d = min(d, min(sg(s, vec2(0.07, -0.04), vec2(0.29, -0.22)), sg(s, vec2(0.29, -0.22), vec2(0.22, -0.45))) - 0.022);
  return d;
}
float bat(vec2 q) {
  vec2 b = vec2(abs(q.x), q.y);
  float w = length(vec2(b.x / 0.66, (b.y + 0.02) / 0.3)) * 0.3 - 0.3;
  w = max(w, -(length(b - vec2(0.17, 0.24)) - 0.15));
  w = max(w, -(length(b - vec2(0.17, -0.26)) - 0.15));
  w = max(w, -(length(b - vec2(0.42, -0.24)) - 0.16));
  float hd = length(vec2(b.x / 0.09, (b.y - 0.09) / 0.1)) * 0.09 - 0.09;
  float er = sg(b, vec2(0.055, 0.11), vec2(0.082, 0.26)) - 0.017;
  float tl = sg(b, vec2(0.0, -0.07), vec2(0.0, -0.26)) - mix(0.055, 0.004, clamp((-0.07 - b.y) / 0.19, 0.0, 1.0));
  return min(w, min(hd, min(er, tl)));
}

vec4 orb(float m, vec2 p, float t, vec3 c1, vec3 c2) {
  float r = length(p), sr = 0.54, rr = r / sr;
  float ed = smoothstep(1.015, 0.965, rr);
  float nz = sqrt(max(0.0, 1.0 - min(rr * rr, 1.0)));
  vec3 N = vec3(p / sr, nz);
  float fr = pw(1.0 - nz, 2.5);
  float ky = max(dot(N, normalize(vec3(-0.42, 0.56, 0.72))), 0.0);
  float spc = pw(max(dot(N, normalize(vec3(-0.34, 0.46, 0.82))), 0.0), 32.0);
  vec2 sp = p / (sr * (0.55 + 0.45 * nz)), q = p / sr;
  float hm = pw(smoothstep(0.98, 0.48, r), 1.65);
  vec3 sc = vec3(0.0), hl = vec3(0.0);

  if (m < 0.5) {
    // Mode 0: Pulse Monochrome liquid obsidian-to-silver silk sphere
    float a = t * 0.12;
    vec2 rp = mat2(cos(a), -sin(a), sin(a), cos(a)) * sp;
    float m1 = fb(rp * 2.1 + vec2(t * 0.11, -t * 0.08));
    float m2 = fb(rp * 3.1 - m1 * 0.9 + vec2(-t * 0.08, t * 0.09));
    float silk = pw(1.0 - abs(2.0 * m2 - 1.0), 3.4);
    float core = exp(-dot(q, q) * 3.8) * (0.86 + 0.14 * sin(t * 1.4));
    sc = vec3(0.06, 0.065, 0.078)
       + vec3(0.28, 0.30, 0.34) * (ky * 0.55 + m2 * 0.52)
       + c2 * (silk * 0.42 + core * 0.28)
       + c1 * (fr * 0.85 + spc * 0.78 + core * 0.32);
    hl = c2 * (0.28 + m2 * 0.26) + c1 * (0.22 + silk * 0.16);
  } else if (m < 1.5) {
    // Mode 1: Rift emerald magma fissures
    float a = t * 0.18 + (1.0 - min(rr, 1.0)) * 0.55;
    vec2 rq = mat2(cos(a), -sin(a), sin(a), cos(a)) * sp;
    float w = fb(rq * 2.3 + 1.3 * fb(rq * 2.6 + vec2(t * 0.22, -t * 0.16)));
    float ck = pw(1.0 - abs(2.0 * w - 1.0), 7.5) + pw(1.0 - abs(2.0 * fb(rq * 4.2 - t * 0.14) - 1.0), 10.0) * 0.55;
    sc = vec3(0.055, 0.07, 0.065) + vec3(0.09, 0.11, 0.1) * (ky * (0.55 + 0.65 * w)) + vec3(0.18, 0.24, 0.2) * spc * 0.45;
    sc += c1 * (ck * 1.45 + fr * 0.75) + c2 * (pw(ck, 2.2) * 1.2 + nz * ck * 0.55);
    float s = t * 0.24 + r * 2.4;
    vec2 sq = mat2(cos(s), -sin(s), sin(s), cos(s)) * p * 2.4;
    float wp = smoothstep(0.3, 0.86, fb(sq + 1.3 * fb(sq * 1.3 + t * 0.28)));
    hl = (c1 * 0.9 + c2 * 0.45 * wp) * (wp * 0.75 + 0.22);
  } else if (m < 2.5) {
    // Mode 2: Crimson scarlet weave + emblem SDF
    float ag = atan(sp.y, sp.x + 1e-5), rp = length(sp);
    float spk = pw(1.0 - abs(sin(ag * 6.0)), 16.0) * smoothstep(0.14, 0.3, rp);
    float sg2 = rp * (1.0 - 0.07 * abs(sin(ag * 6.0)));
    float rng = pw(1.0 - abs(sin(sg2 * 15.0 - t * 0.65)), 12.0) * smoothstep(0.18, 0.32, rp);
    float wb = clamp(spk + rng, 0.0, 1.0);
    float ar = pw(1.0 - abs(sin(ag * 2.0 - t * 1.1)), 14.0) * (0.4 + 0.6 * fb(p * 5.0 - t * 1.6));
    float sd = spi(q);
    float sm = smoothstep(0.02, -0.008, sd), sgl = exp(-max(sd, 0.0) * 14.0);
    sc = vec3(0.10, 0.022, 0.028) + c1 * (0.20 * ky + 0.28 * pw(nz, 1.8) + 0.72 * fr) + vec3(1.0, 0.74, 0.74) * spc * 0.4;
    sc += c1 * (wb * 0.72 + ar * 0.85 + sgl * 0.65) + c2 * (sm * 1.08 + wb * 0.28 + ar * 0.42);
    hl = c1 * (0.34 + ar * 0.95) + c2 * ar * 0.5;
  } else if (m < 3.5) {
    // Mode 3: Nocturne storm sphere + crest SDF
    float smk = fb(sp * 2.6 + vec2(t * 0.18, -t * 0.24) + fb(sp * 3.1 - t * 0.18));
    float blt = pw(1.0 - abs(fb(p * 3.4 + vec2(t * 0.4, t * 0.35) + smk * 1.4) * 2.0 - 1.0), 14.0);
    float lgt = blt * 1.1 + pw(1.0 - abs(fb(sp * 3.0 + t * 0.25) * 2.0 - 1.0), 14.0) * 0.45;
    float bd = bat(q);
    float bm = smoothstep(0.018, -0.008, bd), bgl = exp(-max(bd, 0.0) * 11.0);
    sc = vec3(0.032, 0.048, 0.075) + vec3(0.07, 0.10, 0.16) * ky + vec3(0.55, 0.78, 1.0) * spc * 0.48 + c1 * fr * 0.72;
    sc += vec3(0.08, 0.12, 0.18) * smoothstep(0.35, 0.8, smk) * nz + c1 * (lgt * 0.85 + bgl * 0.65) + c2 * (bm * 1.1 + lgt * 0.6);
    hl = c1 * (0.25 + smk * 0.35 + lgt * 0.9) + c2 * lgt * 0.55;
  } else {
    // Mode 4: Aether plasma core + orbital rings
    float cr = exp(-rr * rr * 5.2);
    float ck = pw(1.0 - abs(2.0 * fb(sp * 3.2 + vec2(0.0, t * 0.3) + fb(sp * 2.4 - t * 0.22)) - 1.0), 11.0);
    float pls = 0.76 + 0.24 * pw(0.5 + 0.5 * sin(t * 3.4), 3.0);
    float ag = atan(p.y, p.x + 1e-5);
    float r1 = pw(1.0 - abs(sin((r * 6.5 - t * 0.6) * 3.14159)), 18.0) * smoothstep(0.25, 0.55, sin(ag * 8.0 + t * 1.5));
    vec2 tp = vec2(p.x * 0.86 - p.y * 0.5, (p.x * 0.5 + p.y * 0.86) * 2.1);
    float ob = smoothstep(0.032, 0.0, abs(length(tp) - 0.72)) * smoothstep(0.1, 0.5, sin(atan(tp.y, tp.x + 1e-5) * 10.0 - t * 2.5));
    sc = vec3(0.03, 0.05, 0.11) + vec3(0.11, 0.18, 0.32) * ky + vec3(0.75, 0.92, 1.0) * spc * 0.85 + c1 * fr * 0.82;
    sc += c1 * (ck * 1.15 * pls + r1 * 0.55) + c2 * (cr * 1.4 + ck * 0.55) + vec3(0.92, 0.98, 1.0) * pw(cr, 2.2) * 0.9;
    hl = c1 * (0.28 + ck * 0.58 + r1 * 0.62) + c2 * (ob * 1.0 + r1 * 0.45);
  }

  vec3 hlo = hl * hm;
  float ha = clamp(max(hlo.r, max(hlo.g, hlo.b)) * 1.18, 0.0, 0.85);
  float al = clamp(ed + ha * (1.0 - ed), 0.0, 1.0);
  vec3 col = sc * ed + hlo * (1.0 - ed);
  return vec4(min(col, vec3(al)), al);
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * R) / R.y * 2.0;
  if (K > 0.999) {
    o = orb(P, p, T, B, D);
    return;
  }
  float ek = K * K * (3.0 - 2.0 * K);
  vec4 f0 = orb(M, p + vec2(ek * 0.52 * S, 0.0), T, A, C);
  vec4 f1 = orb(P, p - vec2((1.0 - ek) * 0.52 * S, 0.0), T, B, D);
  o = mix(f0, f1, ek);
}
`;

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

interface GLState {
  gl: WebGL2RenderingContext;
  uR: WebGLUniformLocation | null;
  uT: WebGLUniformLocation | null;
  uM: WebGLUniformLocation | null;
  uP: WebGLUniformLocation | null;
  uK: WebGLUniformLocation | null;
  uS: WebGLUniformLocation | null;
  uA: WebGLUniformLocation | null;
  uB: WebGLUniformLocation | null;
  uC: WebGLUniformLocation | null;
  uD: WebGLUniformLocation | null;
}

export interface OrbCanvasProps {
  size: number;
  time: number;
  mode: PromoOrbMode;
  fromMode?: PromoOrbMode;
  /** Transition progress from `fromMode` to `mode` in [0, 1]. Default 1. */
  mixProgress?: number;
  slideDir?: number;
  style?: React.CSSProperties;
}

export const OrbCanvas: React.FC<OrbCanvasProps> = ({
  size,
  time,
  mode,
  fromMode = mode,
  mixProgress = 1,
  slideDir = 1,
  style,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const glStateRef = useRef<GLState | null>(null);
  const failedRef = useRef(false);

  const pixelSize = Math.min(Math.round(size * 1.5), 720);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;

    const gl = cv.getContext("webgl2", {
      antialias: true,
      alpha: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: true,
    });
    if (!gl) {
      failedRef.current = true;
      return;
    }

    const prog = gl.createProgram();
    if (!prog) {
      failedRef.current = true;
      return;
    }

    const vs = gl.createShader(gl.VERTEX_SHADER)!;
    gl.shaderSource(vs, VS);
    gl.compileShader(vs);
    gl.attachShader(prog, vs);

    const fs = gl.createShader(gl.FRAGMENT_SHADER)!;
    gl.shaderSource(fs, FS);
    gl.compileShader(fs);
    gl.attachShader(prog, fs);

    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      failedRef.current = true;
      return;
    }

    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    glStateRef.current = {
      gl,
      uR: gl.getUniformLocation(prog, "R"),
      uT: gl.getUniformLocation(prog, "T"),
      uM: gl.getUniformLocation(prog, "M"),
      uP: gl.getUniformLocation(prog, "P"),
      uK: gl.getUniformLocation(prog, "K"),
      uS: gl.getUniformLocation(prog, "S"),
      uA: gl.getUniformLocation(prog, "A"),
      uB: gl.getUniformLocation(prog, "B"),
      uC: gl.getUniformLocation(prog, "C"),
      uD: gl.getUniformLocation(prog, "D"),
    };

    return () => {
      glStateRef.current = null;
    };
  }, []);

  useEffect(() => {
    const state = glStateRef.current;
    const cv = canvasRef.current;
    if (!cv) return;

    if (state) {
      const { gl } = state;
      if (cv.width !== pixelSize || cv.height !== pixelSize) {
        cv.width = pixelSize;
        cv.height = pixelSize;
      }
      gl.viewport(0, 0, pixelSize, pixelSize);
      const fromTheme = PROMO_ORBS[fromMode] ?? PROMO_ORBS[0];
      const toTheme = PROMO_ORBS[mode] ?? PROMO_ORBS[0];
      gl.uniform2f(state.uR, pixelSize, pixelSize);
      gl.uniform1f(state.uT, time);
      gl.uniform1f(state.uM, fromMode);
      gl.uniform1f(state.uP, mode);
      gl.uniform1f(state.uK, Math.max(0, Math.min(1, mixProgress)));
      gl.uniform1f(state.uS, slideDir);
      gl.uniform3fv(state.uA, hexToRgb(fromTheme.accent));
      gl.uniform3fv(state.uB, hexToRgb(toTheme.accent));
      gl.uniform3fv(state.uC, hexToRgb(fromTheme.glow));
      gl.uniform3fv(state.uD, hexToRgb(toTheme.glow));
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    } else if (failedRef.current) {
      // Crisp 2D radial fallback if WebGL2 is unavailable
      const ctx = cv.getContext("2d");
      if (!ctx) return;
      cv.width = pixelSize;
      cv.height = pixelSize;
      const toTheme = PROMO_ORBS[mode] ?? PROMO_ORBS[0];
      ctx.clearRect(0, 0, pixelSize, pixelSize);
      const cx = pixelSize / 2;
      const cy = pixelSize / 2;
      const r = pixelSize * 0.27;
      const aura = ctx.createRadialGradient(cx, cy, r * 0.4, cx, cy, pixelSize * 0.48);
      aura.addColorStop(0, toTheme.glow + "88");
      aura.addColorStop(0.55, toTheme.accent + "33");
      aura.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = aura;
      ctx.fillRect(0, 0, pixelSize, pixelSize);
      const sphere = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.08, cx, cy, r);
      sphere.addColorStop(0, "#ffffff");
      sphere.addColorStop(0.35, toTheme.glow);
      sphere.addColorStop(0.85, toTheme.accent);
      sphere.addColorStop(1, "#0a0b0d");
      ctx.fillStyle = sphere;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [pixelSize, time, mode, fromMode, mixProgress, slideDir]);

  return (
    <canvas
      ref={canvasRef}
      width={pixelSize}
      height={pixelSize}
      style={{
        width: size,
        height: size,
        display: "block",
        ...style,
      }}
    />
  );
};
