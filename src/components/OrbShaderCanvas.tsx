import { memo, useCallback, useEffect, useRef } from "react";
import { Platform, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import {
  Canvas,
  Fill,
  Shader,
  Skia,
  type SkRuntimeEffect,
} from "@shopify/react-native-skia";
import {
  Easing,
  runOnJS,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { DEFAULT_ORB_THEME, type OrbThemeId } from "@/theme/colors";

/**
 * Standalone 3D-lit volumetric shader orbs (zero raster images, zero strobing).
 *
 * One silky-smooth SkSL fragment shader supporting 10 orb themes (`u_mode` 0..9):
 *   0 — Pulse       : default monochrome obsidian-to-silver liquid glass sphere
 *   1 — Batman      : pure black/white/gray storm sphere + glowing silver bat SDF
 *   2 — Doctor Doom : fractured dark gunmetal sphere + smooth emerald magma fissures
 *   3 — Spider-Man  : crimson 3D web sphere + smooth scarlet energy sheen + spider SDF
 *   4 — Ultron      : liquid-chrome AI sphere + smooth cobalt-cyan filaments & rings
 *   5 — Iron Man    : dark crimson & brushed gold Arc Reactor sphere + segmented rings
 *   6 — Captain Am. : metallic vibranium shield rings + glowing 5-point star SDF
 *   7 — Black Widow : matte obsidian silk sphere + glowing crimson hourglass SDF
 *   8 — Thor        : dark storm-cloud sphere + smooth gliding Bifrost lightning flow
 *   9 — Hulk        : surging gamma-green plasma sphere + deep emerald veins
 *
 * Every animation uses purely continuous sinusoidal / FBM phase motion (no
 * stepped `floor(t * ...)` flickers or jitter) so motion stays liquid smooth.
 */
export const ORB_SHADER_SKSL = `
uniform float u_time;
uniform float2 u_resolution;
uniform float3 u_colorPrimary;
uniform float3 u_colorSecondary;
uniform float u_mode;
uniform float u_intensity;
uniform float u_aura;

const float TAU = 6.2831853;
const float SPHERE_R = 0.54;

float hash21(float2 p) {
  p = fract(p * float2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float2 hash22(float2 p) {
  float n = sin(dot(p, float2(41.0, 289.0)));
  return fract(float2(262144.0, 32768.0) * n);
}

float vnoise(float2 p) {
  float2 i = floor(p);
  float2 f = fract(p);
  float2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + float2(1.0, 0.0));
  float c = hash21(i + float2(0.0, 1.0));
  float d = hash21(i + float2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(float2 p) {
  float v = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    v += amp * vnoise(p);
    p = float2(p.x * 1.6 - p.y * 1.2, p.x * 1.2 + p.y * 1.6) + float2(1.7, 9.2);
    amp *= 0.5;
  }
  return v;
}

float2 rot2(float2 p, float a) {
  float c = cos(a);
  float s = sin(a);
  return float2(c * p.x - s * p.y, s * p.x + c * p.y);
}

float2 voronoiCrack(float2 x) {
  float2 n = floor(x);
  float2 f = fract(x);
  float d1 = 8.0;
  float d2 = 8.0;
  float id = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      float2 g = float2(float(i), float(j));
      float2 o = hash22(n + g);
      float2 r = g + (0.15 + 0.7 * o) - f;
      float d = dot(r, r);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        id = o.x;
      } else if (d < d2) {
        d2 = d;
      }
    }
  }
  return float2(sqrt(d2) - sqrt(d1), id);
}

float sdSegment(float2 p, float2 a, float2 b) {
  float2 pa = p - a;
  float2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.00001), 0.0, 1.0);
  return length(pa - ba * h);
}

float sdEllipse(float2 p, float2 c, float2 r) {
  float2 q = (p - c) / r;
  float k = length(q);
  return (k - 1.0) * min(r.x, r.y);
}

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

// Spider emblem SDF
float sdSpider(float2 p) {
  float2 q = float2(abs(p.x), p.y);
  float head = sdEllipse(q, float2(0.0, 0.145), float2(0.042, 0.046));
  float thorax = sdEllipse(q, float2(0.0, 0.045), float2(0.068, 0.088));
  float abWidth = mix(0.086, 0.014, clamp((-q.y - 0.05) / 0.27, 0.0, 1.0));
  float abdomen = sdEllipse(q, float2(0.0, -0.155), float2(max(abWidth, 0.015), 0.145));
  float body = smin(head, thorax, 0.025);
  body = smin(body, abdomen, 0.032);

  float leg1 = min(
    sdSegment(q, float2(0.045, 0.095), float2(0.185, 0.215)) - 0.017,
    sdSegment(q, float2(0.185, 0.215), float2(0.145, 0.385)) - 0.011
  );
  float leg2 = min(
    sdSegment(q, float2(0.055, 0.055), float2(0.255, 0.130)) - 0.017,
    sdSegment(q, float2(0.255, 0.130), float2(0.325, 0.275)) - 0.011
  );
  float leg3 = min(
    sdSegment(q, float2(0.055, 0.005), float2(0.265, -0.055)) - 0.017,
    sdSegment(q, float2(0.265, -0.055), float2(0.310, -0.245)) - 0.011
  );
  float leg4 = min(
    sdSegment(q, float2(0.045, -0.045), float2(0.195, -0.175)) - 0.017,
    sdSegment(q, float2(0.195, -0.175), float2(0.145, -0.375)) - 0.011
  );

  return smin(body, min(min(leg1, leg2), min(leg3, leg4)), 0.014);
}

// Bat-wing emblem SDF
float sdBat(float2 p) {
  float2 q = float2(abs(p.x), p.y);
  float wingOuter = sdEllipse(q, float2(0.0, 0.045), float2(0.64, 0.215));
  float topScoop = sdEllipse(q, float2(0.245, 0.255), float2(0.185, 0.145));
  float earNotch = sdEllipse(q, float2(0.0, 0.275), float2(0.044, 0.135));
  float botScallop1 = sdEllipse(q, float2(0.41, -0.145), float2(0.165, 0.125));
  float botScallop2 = sdEllipse(q, float2(0.165, -0.175), float2(0.135, 0.135));

  float wings = max(wingOuter, -topScoop);
  wings = max(wings, -earNotch);
  wings = max(wings, -botScallop1);
  wings = max(wings, -botScallop2);

  float torso = sdEllipse(q, float2(0.0, -0.015), float2(0.072, 0.145));
  float tailT = clamp((-q.y - 0.06) / 0.15, 0.0, 1.0);
  float tail = sdSegment(q, float2(0.0, -0.06), float2(0.0, -0.21)) - mix(0.045, 0.004, tailT);

  return min(min(wings, torso), tail);
}

// 5-pointed star SDF (Captain America shield core)
float sdStar5(float2 p, float r, float rf) {
  const float2 k1 = float2(0.809016994375, -0.587785252292);
  const float2 k2 = float2(-k1.x, k1.y);
  p.x = abs(p.x);
  p -= 2.0 * max(dot(k1, p), 0.0) * k1;
  p -= 2.0 * max(dot(k2, p), 0.0) * k2;
  p.x = abs(p.x);
  p.y -= r;
  float2 ba = rf * float2(-k1.y, k1.x) - float2(0.0, 1.0);
  float h = clamp(dot(p, ba) / max(dot(ba, ba), 0.00001), 0.0, r);
  return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
}

// Black Widow hourglass SDF (two mirrored triangles meeting at center)
float sdHourglass(float2 p) {
  float2 q = float2(abs(p.x), abs(p.y));
  float h = 0.38;
  float topHalf = 0.24;
  float waist = 0.045;
  float wAtY = mix(waist, topHalf, clamp(q.y / h, 0.0, 1.0));
  float dSide = q.x - wAtY;
  float dCap = q.y - h;
  return max(dSide, dCap);
}

float2 orbitalRing(float2 uv, float tilt, float squash, float radius, float dashes, float speed, float t, float flipFront) {
  float2 rp = rot2(uv, tilt);
  float2 e = float2(rp.x, rp.y * squash);
  float re = length(e);
  float grad = length(float2(e.x, e.y * squash)) / max(re, 0.0001);
  float dist = abs(re - radius) / max(grad, 1.0);
  float ang = atan(e.y, e.x + 0.00001);
  float ph = fract(ang / TAU * dashes + t * speed);
  float dash = smoothstep(0.28, 0.34, ph) * smoothstep(0.96, 0.90, ph);
  float line = smoothstep(0.013, 0.002, dist) * dash;
  float glow = exp(-dist * 45.0) * 0.28 * dash;
  float ring = line + glow;
  float front = step(0.0, rp.y * flipFront);
  return float2(ring * (1.0 - front), ring * front);
}

// ---------------------------------------------------------------------------
// Mode 0 — Pulse (Default Monochrome): serene obsidian-to-silver glass orb
// ---------------------------------------------------------------------------
float4 modePulse(float2 uv, float2 sp, float r, float z, float3 N, float sphereMask, float t) {
  float3 L = normalize(float3(-0.38, 0.56, 0.72));
  float3 H = normalize(L + float3(0.0, 0.0, 1.0));
  float ndotl = max(dot(N, L), 0.0);
  float spec = pow(max(dot(N, H), 0.0), 42.0);
  float fresnel = pow(1.0 - clamp(z, 0.0, 1.0), 2.3);

  float2 p = rot2(uv, t * 0.08);
  float mist1 = fbm(p * 2.1 + float2(t * 0.07, -t * 0.05));
  float mist2 = fbm(p * 3.1 - mist1 * 0.9 + float2(-t * 0.05, t * 0.06));
  float silk = pow(max(1.0 - abs(2.0 * mist2 - 1.0), 0.0), 3.2);
  float core = exp(-dot(sp, sp) * 4.5) * (0.85 + 0.15 * sin(t * 1.1));

  float3 sphereCol = float3(0.05, 0.055, 0.068)
                   + float3(0.24, 0.26, 0.30) * (ndotl * 0.55 + mist2 * 0.45)
                   + u_colorSecondary * (silk * 0.28 + core * 0.22)
                   + u_colorPrimary * (fresnel * 0.72 + spec * 0.55 + core * 0.24);

  float outerBand = exp(-pow(max(r - SPHERE_R, 0.0) * 4.5, 1.4));
  float haloEdge = smoothstep(1.0, SPHERE_R + 0.02, r);
  float3 haloCol = u_colorSecondary * (outerBand * 0.22 + mist2 * haloEdge * 0.14)
                 + u_colorPrimary * (outerBand * 0.16);
  float haloAlpha = clamp(outerBand * 0.32 + mist2 * haloEdge * 0.18, 0.0, 1.0);

  return float4(mix(haloCol, sphereCol, sphereMask), max(sphereMask, haloAlpha));
}

// ---------------------------------------------------------------------------
// Mode 1 — Batman (Pure Black, White & Gray): obsidian storm + silver bat SDF
// ---------------------------------------------------------------------------
float4 modeBatman(float2 uv, float2 sp, float r, float z, float3 N, float sphereMask, float t) {
  float3 L = normalize(float3(-0.46, 0.56, 0.69));
  float3 H = normalize(L + float3(0.0, 0.0, 1.0));
  float ndotl = max(dot(N, L), 0.0);
  float spec = pow(max(dot(N, H), 0.0), 44.0);
  float fresnel = pow(1.0 - clamp(z, 0.0, 1.0), 2.4);

  float2 smP = rot2(uv, -t * 0.07 + (1.0 - clamp(r, 0.0, 1.0)) * 1.2);
  float mist1 = fbm(smP * 2.1 + float2(t * 0.06, -t * 0.04));
  float mist2 = fbm(smP * 3.4 + mist1 * 1.3 - float2(0.0, t * 0.08));
  float tendril = smoothstep(0.36, 0.80, mist2);
  float tendrilRim = pow(max(1.0 - abs(2.0 * mist2 - 1.0), 0.0), 4.8);

  float3 obsidian = float3(0.03, 0.032, 0.038)
                  + float3(0.11, 0.115, 0.128) * (ndotl * 0.68 + tendril * 0.55)
                  + float3(0.45, 0.47, 0.52) * spec * 0.48;

  // Smooth continuous silver smoke filament (zero stepped lightning strobe)
  float breath = 0.82 + 0.18 * sin(t * 1.3);
  float dBat = sdBat(sp * 1.06);
  float batFill = smoothstep(0.006, -0.006, dBat);
  float batEdge = smoothstep(0.016, 0.0, abs(dBat));
  float batBacklight = exp(-dot(sp * float2(1.35, 2.3), sp * float2(1.35, 2.3)) * 2.2) * breath;

  float3 sphereCol = obsidian
                   + u_colorSecondary * (tendrilRim * 0.34 + batBacklight * 0.24)
                   + u_colorPrimary * (fresnel * 0.68 + pow(fresnel, 2.4) * 0.34);

  float3 batColor = mix(float3(0.76, 0.78, 0.82), float3(0.98, 0.98, 1.0), 0.55 + 0.35 * batEdge);
  sphereCol = mix(sphereCol, batColor, batFill * 0.94) + u_colorPrimary * batEdge * 0.36;

  float outerBand = exp(-pow(max(r - SPHERE_R, 0.0) * 4.4, 1.35));
  float haloEdge = smoothstep(1.0, SPHERE_R + 0.02, r);
  float3 haloCol = float3(0.12, 0.125, 0.14) * tendril * haloEdge * 0.9
                 + u_colorPrimary * (outerBand * 0.28 + tendrilRim * haloEdge * 0.20);
  float haloAlpha = clamp(outerBand * 0.36 + (tendril * 0.36 + tendrilRim * 0.18) * haloEdge, 0.0, 1.0);

  return float4(mix(haloCol, sphereCol, sphereMask), max(sphereMask, haloAlpha));
}

// ---------------------------------------------------------------------------
// Mode 2 — Doctor Doom: fractured gunmetal sphere + emerald magma fissures
// ---------------------------------------------------------------------------
float4 modeDoom(float2 uv, float2 sp, float r, float z, float3 N, float sphereMask, float t) {
  float3 L = normalize(float3(-0.42, 0.58, 0.70));
  float3 H = normalize(L + float3(0.0, 0.0, 1.0));
  float ndotl = max(dot(N, L), 0.0);
  float spec = pow(max(dot(N, H), 0.0), 36.0);
  float fresnel = pow(1.0 - clamp(z, 0.0, 1.0), 2.5);

  float2 pRot = rot2(float2(N.x, N.z), t * 0.10);
  float2 sUV = float2(pRot.x, N.y) / (0.62 + 0.38 * max(pRot.y, 0.0));
  float warp = fbm(sUV * 2.2 + float2(t * 0.05, -t * 0.035));
  float2 v1 = voronoiCrack(sUV * 2.45 + (warp - 0.5) * 0.85);
  float2 v2 = voronoiCrack(sUV * 5.2 - (warp - 0.5) * 0.55 + 3.1);

  float pulse = 0.88 + 0.12 * sin(t * 1.2 + v1.y * 5.0);
  float coreBoost = 0.65 + 0.58 * z * z;
  float crackWide = exp(-v1.x * 12.0) * pulse * coreBoost;
  float crackHot = smoothstep(0.072, 0.0, v1.x) * pulse;
  float microVeins = exp(-v2.x * 19.0) * 0.32 * coreBoost;

  float plateTone = 0.78 + 0.28 * v1.y;
  float grain = fbm(sUV * 9.0 + v1.y * 5.0);
  float3 gunmetal = float3(0.045, 0.062, 0.058) * plateTone * (0.45 + 0.92 * ndotl + 0.22 * grain);
  float armorMask = smoothstep(0.05, 0.16, v1.x);
  gunmetal += float3(0.24, 0.34, 0.30) * spec * armorMask * 0.80;

  float3 magmaCol = u_colorPrimary * (crackWide * 1.15 + microVeins * 0.78)
                  + u_colorSecondary * (crackHot * 1.25 + crackWide * 0.32)
                  + float3(0.85, 1.0, 0.90) * pow(crackHot, 2.2) * 0.62;

  float2 swP = rot2(uv, t * 0.12 + (1.0 - clamp(r, 0.0, 1.0)) * 2.0);
  float2 swQ = float2(
    fbm(swP * 2.5 + float2(0.0, t * 0.11)),
    fbm(swP * 2.5 + float2(4.8, -t * 0.09))
  );
  float ribbonN = fbm(swP * 2.8 + swQ * 2.0 + float2(t * 0.05, 0.0));
  float ribbon = pow(max(1.0 - abs(2.0 * ribbonN - 1.0), 0.0), 5.0);
  float wisp = smoothstep(0.38, 0.82, ribbonN);

  float3 sphereCol = gunmetal + magmaCol
                   + u_colorPrimary * (fresnel * 0.88 + wisp * 0.16)
                   + u_colorSecondary * (pow(fresnel, 2.0) * 0.45 + ribbon * 0.30 * (0.35 + 0.65 * fresnel));

  float outerBand = exp(-pow(max(r - SPHERE_R, 0.0) * 4.4, 1.4));
  float haloEdge = smoothstep(1.0, SPHERE_R + 0.02, r);
  float3 haloCol = u_colorPrimary * (outerBand * 0.45 + wisp * haloEdge * 0.28)
                 + u_colorSecondary * (ribbon * haloEdge * 0.52 + outerBand * fresnel * 0.18);
  float haloAlpha = clamp(outerBand * 0.48 + (wisp * 0.28 + ribbon * 0.45) * haloEdge, 0.0, 1.0);

  return float4(mix(haloCol, sphereCol, sphereMask) + haloCol * sphereMask * 0.1, max(sphereMask, haloAlpha));
}

// ---------------------------------------------------------------------------
// Mode 3 — Spider-Man: smooth crimson web sphere + gliding sheen + spider SDF
// ---------------------------------------------------------------------------
float4 modeSpider(float2 uv, float2 sp, float r, float z, float3 N, float sphereMask, float t) {
  float3 L = normalize(float3(-0.38, 0.62, 0.68));
  float3 H = normalize(L + float3(0.0, 0.0, 1.0));
  float ndotl = max(dot(N, L), 0.0);
  float spec = pow(max(dot(N, H), 0.0), 48.0);
  float fresnel = pow(1.0 - clamp(z, 0.0, 1.0), 2.3);

  float2 curved = sp / (0.64 + 0.36 * z);
  float cr = length(curved);
  float ang = atan(curved.y, curved.x + 0.00001);

  float coreGlow = exp(-cr * cr * 4.2) * (0.86 + 0.14 * sin(t * 1.4));
  float3 baseSphere = mix(float3(0.10, 0.012, 0.018), float3(0.38, 0.035, 0.045), z * 0.7 + ndotl * 0.3)
                    + u_colorPrimary * coreGlow * 0.48;

  float spokes = 12.0;
  float seg = (ang / TAU + 0.5) * spokes;
  float dSpoke = abs(fract(seg + 0.5) - 0.5) * cr * (TAU / spokes);
  float spoke = smoothstep(0.020, 0.004, dSpoke);

  float uSag = fract(seg) * 2.0 - 1.0;
  float sag = 0.105 * (1.0 - uSag * uSag);
  float spacing = 0.195;
  float ringPhase = cr * (1.0 + sag) / spacing - t * 0.11;
  float dRing = abs(fract(ringPhase + 0.5) - 0.5) * spacing;
  float ring = smoothstep(0.017, 0.003, dRing);
  float webMask = max(spoke, ring) * smoothstep(0.16, 0.28, cr) * smoothstep(1.02, 0.88, cr);
  float webWave = 0.68 + 0.32 * sin(cr * 9.0 - t * 1.6);

  // Smooth slowly sweeping crimson energy band (zero stepped jitter)
  float sweep = 0.5 + 0.5 * sin(ang * 2.0 - t * 0.9 + cr * 3.0);
  float sheen = pow(sweep, 4.0) * smoothstep(0.16, 0.35, r) * smoothstep(0.95, 0.42, r) * 0.42;

  float dSpider = sdSpider(sp * 1.28);
  float spiderFill = smoothstep(0.010, -0.008, dSpider);
  float spiderRim = exp(-abs(dSpider) * 52.0);
  float spiderAura = exp(-max(dSpider, 0.0) * 18.0);

  float3 sphereCol = baseSphere
                   + u_colorPrimary * (webMask * webWave * 0.85 + spiderAura * 0.42 + fresnel * 1.05 + sheen)
                   + u_colorSecondary * (webMask * 0.30 + pow(fresnel, 2.6) * 0.46)
                   + float3(1.0, 0.90, 0.88) * (spec * 0.44 + spiderRim * 0.42);
  sphereCol = mix(sphereCol, float3(1.0, 0.92, 0.90) * (0.94 + 0.06 * sin(t * 1.6)), spiderFill * 0.92);

  float outerBand = exp(-pow(max(r - SPHERE_R, 0.0) * 4.4, 1.35));
  float haloEdge = smoothstep(1.0, SPHERE_R, r);
  float3 haloCol = u_colorPrimary * (outerBand * 0.50 + sheen * haloEdge * 0.4)
                 + u_colorSecondary * outerBand * 0.16;
  float haloAlpha = clamp(outerBand * 0.52 + sheen * haloEdge * 0.35, 0.0, 1.0);

  return float4(mix(haloCol, sphereCol, sphereMask), max(sphereMask, haloAlpha));
}

// ---------------------------------------------------------------------------
// Mode 4 — Ultron: smooth liquid-chrome AI sphere + flowing filaments & rings
// ---------------------------------------------------------------------------
float4 modeUltron(float2 uv, float2 sp, float r, float z, float3 N, float sphereMask, float t) {
  float3 L = normalize(float3(-0.40, 0.60, 0.69));
  float3 H = normalize(L + float3(0.0, 0.0, 1.0));
  float beat = 0.5 + 0.5 * sin(t * 1.5);

  float2 cUV = sp / (0.65 + 0.35 * z);
  float h0 = fbm(cUV * 3.1 + float2(t * 0.16, -t * 0.12));
  float hx = fbm(cUV * 3.1 + float2(0.06 + t * 0.16, -t * 0.12));
  float hy = fbm(cUV * 3.1 + float2(t * 0.16, 0.06 - t * 0.12));
  float3 Nchrome = normalize(N + float3((h0 - hx) * 1.2, (h0 - hy) * 1.2, 0.0));

  float ndotl = max(dot(Nchrome, L), 0.0);
  float spec = pow(max(dot(Nchrome, H), 0.0), 54.0);
  float rimSpec = pow(max(dot(Nchrome, normalize(float3(0.55, -0.45, 0.55))), 0.0), 22.0);
  float fresnel = pow(1.0 - clamp(z, 0.0, 1.0), 2.3);

  float3 chromeBase = float3(0.025, 0.045, 0.088)
                    + float3(0.08, 0.14, 0.24) * ndotl
                    + float3(0.55, 0.80, 1.0) * (spec * 0.90 + rimSpec * 0.30);

  float heart = exp(-dot(sp, sp) * 10.5) * (0.76 + 0.24 * beat);
  float heartCore = exp(-dot(sp, sp) * 28.0) * (0.85 + 0.15 * beat);

  // Smooth continuous flowing filaments (no stepped 16Hz flicker)
  float2 p = rot2(uv, t * 0.12);
  float n1 = fbm(p * 3.0 + float2(t * 0.18, -t * 0.14));
  float n2 = fbm(p * 4.6 - float2(t * 0.22, t * 0.12) + n1);
  float fil = pow(max(1.0 - abs(2.0 * n2 - 1.0), 0.0), 10.0) * (0.75 + 0.25 * sin(t * 1.8 + n1 * 5.0));

  // Smooth subtle curved grid
  float2 mg = cUV * 9.0;
  float2 mFrac = abs(fract(mg) - 0.5);
  float mGrid = max(smoothstep(0.47, 0.50, mFrac.x), smoothstep(0.47, 0.50, mFrac.y));
  float gridWave = 0.5 + 0.5 * sin(length(cUV) * 6.0 - t * 1.4);
  float matrixLight = mGrid * (0.18 + 0.22 * gridWave) * smoothstep(0.18, 0.55, z);

  float2 o1 = orbitalRing(uv, 0.42 + sin(t * 0.18) * 0.08, 2.55, 0.78, 12.0, 0.18, t, 1.0);
  float2 o2 = orbitalRing(uv, -0.56 - cos(t * 0.16) * 0.08, 2.80, 0.73, 16.0, -0.22, t, -1.0);

  float ringFade = smoothstep(0.98, 0.82, r);
  float ringsBack = (o1.x + o2.x) * (0.75 + 0.25 * beat) * ringFade;
  float ringsFront = (o1.y + o2.y) * (0.82 + 0.18 * beat) * ringFade;
  float3 ringColor = u_colorPrimary * 0.55 + u_colorSecondary * 1.0;

  float3 sphereCol = chromeBase
                   + u_colorPrimary * (heart * 1.05 + fresnel * 1.0 + matrixLight + fil * 0.45)
                   + u_colorSecondary * (heart * 0.58 + fil * 0.95 + pow(fresnel, 2.2) * 0.65)
                   + float3(0.92, 0.98, 1.0) * heartCore * 1.05;

  float outerBand = exp(-pow(max(r - SPHERE_R, 0.0) * 4.5, 1.35));
  float haloEdge = smoothstep(1.0, SPHERE_R + 0.02, r);
  float3 haloCol = u_colorPrimary * (outerBand * 0.48)
                 + u_colorSecondary * (fil * haloEdge * 0.70 + outerBand * 0.18)
                 + ringColor * ringsBack;
  float haloAlpha = clamp(outerBand * 0.50 + fil * 0.62 * haloEdge + ringsBack, 0.0, 1.0);

  return float4(mix(haloCol, sphereCol, sphereMask) + ringColor * ringsFront, max(max(sphereMask, haloAlpha), clamp(ringsFront, 0.0, 1.0)));
}

// ---------------------------------------------------------------------------
// Mode 5 — Iron Man: dark crimson & gold sphere with warm Arc Reactor core
// ---------------------------------------------------------------------------
float4 modeIronMan(float2 uv, float2 sp, float r, float z, float3 N, float sphereMask, float t) {
  float3 L = normalize(float3(-0.38, 0.58, 0.71));
  float3 H = normalize(L + float3(0.0, 0.0, 1.0));
  float ndotl = max(dot(N, L), 0.0);
  float spec = pow(max(dot(N, H), 0.0), 48.0);
  float fresnel = pow(1.0 - clamp(z, 0.0, 1.0), 2.3);
  float sr = length(sp);
  float ang = atan(sp.y, sp.x + 0.00001);

  float breath = 0.88 + 0.12 * sin(t * 1.6);
  // Crimson armor base with golden specular sheen
  float3 armor = mix(float3(0.20, 0.025, 0.025), float3(0.50, 0.065, 0.045), ndotl * 0.7 + z * 0.3)
               + float3(0.98, 0.76, 0.32) * (spec * 0.85 + pow(fresnel, 2.0) * 0.55);

  // Arc Reactor segmented inner rings
  float ring1 = smoothstep(0.035, 0.008, abs(sr - 0.52));
  float seg1 = smoothstep(0.32, 0.42, abs(sin((ang + t * 0.25) * 5.0)));
  float ring2 = smoothstep(0.026, 0.006, abs(sr - 0.32));
  float ticks = smoothstep(0.55, 0.72, abs(sin((ang - t * 0.35) * 12.0))) * smoothstep(0.045, 0.0, abs(sr - 0.68));
  float core = exp(-sr * sr * 14.0) * breath;

  float3 sphereCol = armor
                   + u_colorPrimary * (ring1 * (0.45 + 0.55 * seg1) * 1.15 + ticks * 0.7 + fresnel * 0.65)
                   + float3(1.0, 0.94, 0.78) * (ring2 * 0.95 + core * 1.35);

  float outerBand = exp(-pow(max(r - SPHERE_R, 0.0) * 4.5, 1.35));
  float3 haloCol = u_colorPrimary * (outerBand * 0.48) + u_colorSecondary * (outerBand * 0.20);
  float haloAlpha = clamp(outerBand * 0.52, 0.0, 1.0);

  return float4(mix(haloCol, sphereCol, sphereMask), max(sphereMask, haloAlpha));
}

// ---------------------------------------------------------------------------
// Mode 6 — Captain America: vibranium shield bands + glowing 5-point star SDF
// ---------------------------------------------------------------------------
float4 modeCaptain(float2 uv, float2 sp, float r, float z, float3 N, float sphereMask, float t) {
  float3 L = normalize(float3(-0.36, 0.60, 0.71));
  float3 H = normalize(L + float3(0.0, 0.0, 1.0));
  float ndotl = max(dot(N, L), 0.0);
  float spec = pow(max(dot(N, H), 0.0), 56.0);
  float fresnel = pow(1.0 - clamp(z, 0.0, 1.0), 2.3);
  float sr = length(sp);
  float sweep = 0.5 + 0.5 * sin(atan(sp.y, sp.x + 0.00001) - t * 0.7);

  // Classic vibranium concentric bands (outer crimson, silver, inner crimson, deep cobalt center)
  float3 cRed = float3(0.76, 0.12, 0.16);
  float3 cSilver = float3(0.84, 0.88, 0.93);
  float3 cBlue = float3(0.06, 0.20, 0.48);
  float3 bandCol = cBlue;
  bandCol = mix(bandCol, cRed, smoothstep(0.45, 0.47, sr));
  bandCol = mix(bandCol, cSilver, smoothstep(0.62, 0.64, sr));
  bandCol = mix(bandCol, cRed, smoothstep(0.80, 0.82, sr));

  float3 shield = bandCol * (0.48 + 0.62 * ndotl) + float3(0.95, 0.98, 1.0) * (spec * 0.72 + pow(sweep, 6.0) * 0.14);

  // Crisp glowing 5-point star centered in the cobalt disk
  float dStar = sdStar5(sp * 2.55, 0.92, 0.382);
  float starFill = smoothstep(0.03, -0.02, dStar);
  float starRim = exp(-abs(dStar) * 16.0);
  float3 sphereCol = mix(shield, float3(0.95, 0.98, 1.0), starFill * 0.96)
                   + u_colorPrimary * (fresnel * 0.85 + starRim * 0.45);

  float outerBand = exp(-pow(max(r - SPHERE_R, 0.0) * 4.5, 1.35));
  float3 haloCol = u_colorPrimary * (outerBand * 0.48) + u_colorSecondary * (outerBand * 0.18);
  float haloAlpha = clamp(outerBand * 0.50, 0.0, 1.0);

  return float4(mix(haloCol, sphereCol, sphereMask), max(sphereMask, haloAlpha));
}

// ---------------------------------------------------------------------------
// Mode 7 — Black Widow: matte obsidian silk sphere + crimson hourglass SDF
// ---------------------------------------------------------------------------
float4 modeBlackWidow(float2 uv, float2 sp, float r, float z, float3 N, float sphereMask, float t) {
  float3 L = normalize(float3(-0.42, 0.56, 0.71));
  float3 H = normalize(L + float3(0.0, 0.0, 1.0));
  float ndotl = max(dot(N, L), 0.0);
  float spec = pow(max(dot(N, H), 0.0), 40.0);
  float fresnel = pow(1.0 - clamp(z, 0.0, 1.0), 2.4);

  float2 p = rot2(uv, t * 0.06);
  float silk = fbm(p * 2.8 + float2(t * 0.05, -t * 0.04));
  float breath = 0.86 + 0.14 * sin(t * 1.45);

  float3 obsidian = float3(0.032, 0.030, 0.038)
                  + float3(0.08, 0.075, 0.095) * (ndotl * 0.65 + silk * 0.35)
                  + float3(0.32, 0.24, 0.28) * spec * 0.45;

  float dGlass = sdHourglass(sp * 1.15);
  float fill = smoothstep(0.012, -0.010, dGlass);
  float rim = exp(-abs(dGlass) * 34.0) * breath;
  float aura = exp(-max(dGlass, 0.0) * 10.0) * breath;

  float3 sphereCol = obsidian
                   + u_colorPrimary * (aura * 0.55 + fresnel * 0.85)
                   + u_colorSecondary * (rim * 0.55);
  sphereCol = mix(sphereCol, mix(u_colorPrimary, float3(1.0, 0.88, 0.90), 0.25 + 0.25 * breath), fill * 0.96);

  float outerBand = exp(-pow(max(r - SPHERE_R, 0.0) * 4.5, 1.4));
  float3 haloCol = u_colorPrimary * (outerBand * 0.46) + u_colorSecondary * (outerBand * 0.18);
  float haloAlpha = clamp(outerBand * 0.48, 0.0, 1.0);

  return float4(mix(haloCol, sphereCol, sphereMask), max(sphereMask, haloAlpha));
}

// ---------------------------------------------------------------------------
// Mode 8 — Thor: dark storm-cloud sphere + smooth gliding Bifrost currents
// ---------------------------------------------------------------------------
float4 modeThor(float2 uv, float2 sp, float r, float z, float3 N, float sphereMask, float t) {
  float3 L = normalize(float3(-0.40, 0.60, 0.69));
  float3 H = normalize(L + float3(0.0, 0.0, 1.0));
  float ndotl = max(dot(N, L), 0.0);
  float spec = pow(max(dot(N, H), 0.0), 48.0);
  float fresnel = pow(1.0 - clamp(z, 0.0, 1.0), 2.3);

  float2 p = rot2(uv, t * 0.10);
  float c1 = fbm(p * 2.4 + float2(t * 0.14, -t * 0.10));
  float c2 = fbm(p * 3.8 - c1 * 1.4 + float2(-t * 0.16, t * 0.11));
  float storm = smoothstep(0.32, 0.78, c2);
  // Smooth continuous lightning currents (zero strobe/flash)
  float current = pow(max(1.0 - abs(2.0 * c2 - 1.0), 0.0), 12.0) * (0.72 + 0.28 * sin(t * 2.0 + c1 * 6.0));
  float core = exp(-dot(sp, sp) * 7.5) * (0.82 + 0.18 * sin(t * 1.6));

  float3 sphereCol = float3(0.03, 0.05, 0.095)
                   + float3(0.10, 0.16, 0.28) * (ndotl * 0.6 + storm * 0.5)
                   + u_colorPrimary * (core * 0.85 + fresnel * 1.05 + current * 1.1)
                   + u_colorSecondary * (current * 0.95 + core * 0.45 + spec * 0.55);

  float outerBand = exp(-pow(max(r - SPHERE_R, 0.0) * 4.4, 1.35));
  float haloEdge = smoothstep(1.0, SPHERE_R + 0.02, r);
  float3 haloCol = u_colorPrimary * (outerBand * 0.52 + storm * haloEdge * 0.20)
                 + u_colorSecondary * (current * haloEdge * 0.72);
  float haloAlpha = clamp(outerBand * 0.54 + (storm * 0.22 + current * 0.55) * haloEdge, 0.0, 1.0);

  return float4(mix(haloCol, sphereCol, sphereMask), max(sphereMask, haloAlpha));
}

// ---------------------------------------------------------------------------
// Mode 9 — Hulk: dense surging gamma-green plasma sphere + deep veins
// ---------------------------------------------------------------------------
float4 modeHulk(float2 uv, float2 sp, float r, float z, float3 N, float sphereMask, float t) {
  float3 L = normalize(float3(-0.38, 0.56, 0.72));
  float3 H = normalize(L + float3(0.0, 0.0, 1.0));
  float ndotl = max(dot(N, L), 0.0);
  float spec = pow(max(dot(N, H), 0.0), 34.0);
  float fresnel = pow(1.0 - clamp(z, 0.0, 1.0), 2.4);

  float2 p = rot2(uv, -t * 0.09);
  float g1 = fbm(p * 2.6 + float2(t * 0.12, -t * 0.08));
  float g2 = fbm(p * 4.2 + g1 * 1.7 + float2(-t * 0.10, t * 0.12));
  float veins = pow(max(1.0 - abs(2.0 * g2 - 1.0), 0.0), 6.0);
  float pulse = 0.85 + 0.15 * sin(t * 1.4);
  float core = exp(-dot(sp, sp) * 5.0) * pulse;

  float3 sphereCol = float3(0.025, 0.07, 0.032)
                   + float3(0.08, 0.22, 0.10) * (ndotl * 0.65 + g1 * 0.45)
                   + u_colorSecondary * (veins * 0.85 + core * 0.65)
                   + u_colorPrimary * (core * 0.95 + fresnel * 1.05 + veins * 0.45 + spec * 0.25);

  float outerBand = exp(-pow(max(r - SPHERE_R, 0.0) * 4.3, 1.35));
  float haloEdge = smoothstep(1.0, SPHERE_R + 0.02, r);
  float3 haloCol = u_colorSecondary * (outerBand * 0.42 + veins * haloEdge * 0.28)
                 + u_colorPrimary * (outerBand * 0.30);
  float haloAlpha = clamp(outerBand * 0.54 + veins * haloEdge * 0.32, 0.0, 1.0);

  return float4(mix(haloCol, sphereCol, sphereMask), max(sphereMask, haloAlpha));
}

half4 main(float2 fragCoord) {
  float minDim = min(u_resolution.x, u_resolution.y);
  float2 uv = (fragCoord - 0.5 * u_resolution) / (0.5 * minDim);
  float r = length(uv);
  if (r > 1.0) {
    return half4(0.0);
  }

  float2 sp = float2(uv.x, -uv.y) / SPHERE_R;
  float r2 = dot(sp, sp);
  float z = sqrt(max(0.0, 1.0 - r2));
  float3 N = normalize(float3(sp.x, sp.y, max(z, 0.001)));

  float aa = max(0.008, 2.2 / minDim);
  float sphereMask = smoothstep(SPHERE_R + aa, SPHERE_R - aa, r);
  float t = u_time;

  float4 res;
  if (u_mode < 0.5) {
    res = modePulse(uv, sp, r, z, N, sphereMask, t);
  } else if (u_mode < 1.5) {
    res = modeBatman(uv, sp, r, z, N, sphereMask, t);
  } else if (u_mode < 2.5) {
    res = modeDoom(uv, sp, r, z, N, sphereMask, t);
  } else if (u_mode < 3.5) {
    res = modeSpider(uv, sp, r, z, N, sphereMask, t);
  } else if (u_mode < 4.5) {
    res = modeUltron(uv, sp, r, z, N, sphereMask, t);
  } else if (u_mode < 5.5) {
    res = modeIronMan(uv, sp, r, z, N, sphereMask, t);
  } else if (u_mode < 6.5) {
    res = modeCaptain(uv, sp, r, z, N, sphereMask, t);
  } else if (u_mode < 7.5) {
    res = modeBlackWidow(uv, sp, r, z, N, sphereMask, t);
  } else if (u_mode < 8.5) {
    res = modeThor(uv, sp, r, z, N, sphereMask, t);
  } else {
    res = modeHulk(uv, sp, r, z, N, sphereMask, t);
  }

  float edge = smoothstep(1.0, 0.82, r);
  float outerMask = edge * u_aura;
  float fadeMask = mix(outerMask, 1.0, sphereMask);
  float a = clamp(res.a * fadeMask * u_intensity, 0.0, 1.0);
  float3 e = clamp(res.rgb * fadeMask * u_intensity, 0.0, 1.0);
  e = min(e, float3(a));
  return half4(half3(e), half(a));
}
`;

export interface OrbShaderPreset {
  mode: number;
  primary: string;
  secondary: string;
  staticTime: number;
}

export const ORB_SHADER_PRESETS: Record<OrbThemeId, OrbShaderPreset> = {
  pulse: { mode: 0, primary: "#F5F6F8", secondary: "#9CA3AF", staticTime: 2.0 },
  batman: { mode: 1, primary: "#E5E7EB", secondary: "#6B7280", staticTime: 3.1 },
  doom: { mode: 2, primary: "#22C55E", secondary: "#86EFAC", staticTime: 3.4 },
  spiderman: { mode: 3, primary: "#EF4444", secondary: "#FCA5A5", staticTime: 2.6 },
  ultron: { mode: 4, primary: "#3B82F6", secondary: "#67E8F9", staticTime: 4.1 },
  ironman: { mode: 5, primary: "#F59E0B", secondary: "#EF4444", staticTime: 1.8 },
  captain: { mode: 6, primary: "#38BDF8", secondary: "#EF4444", staticTime: 2.2 },
  blackwidow: { mode: 7, primary: "#F43F5E", secondary: "#FB7185", staticTime: 1.5 },
  thor: { mode: 8, primary: "#60A5FA", secondary: "#E0F2FE", staticTime: 3.8 },
  hulk: { mode: 9, primary: "#4ADE80", secondary: "#16A34A", staticTime: 2.9 },
};

const TIME_WRAP_S = 900;

let cachedEffect: SkRuntimeEffect | null | undefined;

function getOrbEffect(): SkRuntimeEffect | null {
  if (cachedEffect !== undefined) {
    return cachedEffect;
  }
  if (Platform.OS === "web") {
    cachedEffect = null;
    return cachedEffect;
  }
  try {
    cachedEffect = Skia.RuntimeEffect.Make(ORB_SHADER_SKSL);
  } catch {
    cachedEffect = null;
  }
  if (!cachedEffect && __DEV__) {
    console.warn("[OrbShaderCanvas] SkSL compilation failed; shader disabled.");
  }
  return cachedEffect;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.slice(0, 6);
  const value = Number.parseInt(full, 16);
  if (Number.isNaN(value)) {
    return [1, 1, 1];
  }
  return [
    ((value >> 16) & 255) / 255,
    ((value >> 8) & 255) / 255,
    (value & 255) / 255,
  ];
}

export interface OrbShaderCanvasProps {
  themeId?: OrbThemeId;
  theme?: OrbThemeId;
  size: number;
  active: boolean;
  hideAuraWhenInactive?: boolean;
  /** Optional smooth opacity target (0..1) so Radar can blend/dim when peers are discovered. */
  intensity?: number;
  primaryColor?: string;
  secondaryColor?: string;
  style?: StyleProp<ViewStyle>;
}

function OrbShaderCanvasImpl({
  themeId,
  theme,
  size,
  active,
  hideAuraWhenInactive = false,
  intensity: intensityOverride,
  primaryColor,
  secondaryColor,
  style,
}: OrbShaderCanvasProps) {
  const runtimeEffect = getOrbEffect();
  const resolvedTheme = themeId ?? theme ?? DEFAULT_ORB_THEME;
  const preset =
    ORB_SHADER_PRESETS[resolvedTheme] ?? ORB_SHADER_PRESETS[DEFAULT_ORB_THEME];
  const primary = hexToRgb(primaryColor ?? preset.primary);
  const secondary = hexToRgb(secondaryColor ?? preset.secondary);
  const mode = preset.mode;

  const targetIntensity = intensityOverride ?? 1;
  const targetAura = active || !hideAuraWhenInactive ? 1 : 0;

  const time = useSharedValue(preset.staticTime);
  const intensity = useSharedValue(targetIntensity);
  const aura = useSharedValue(targetAura);
  const speed = useSharedValue(active ? 1 : 0);
  const activeRef = useRef(active);

  const clock = useFrameCallback((frame) => {
    const dtMs = Math.min(frame.timeSincePreviousFrame ?? 16, 48);
    time.value = (time.value + (dtMs / 1000) * speed.value) % TIME_WRAP_S;
  }, false);

  const stopClockIfInactive = useCallback(() => {
    if (!activeRef.current) {
      clock.setActive(false);
    }
  }, [clock]);

  useEffect(() => {
    activeRef.current = active;
    intensity.value = withTiming(targetIntensity, { duration: 480 });
    aura.value = withTiming(targetAura, {
      duration: active ? 950 : 900,
      easing: Easing.inOut(Easing.cubic),
    });

    if (active && runtimeEffect != null) {
      clock.setActive(true);
      speed.value = withTiming(1, {
        duration: 950,
        easing: Easing.out(Easing.cubic),
      });
    } else {
      speed.value = withTiming(
        0,
        {
          duration: 900,
          easing: Easing.out(Easing.cubic),
        },
        (finished) => {
          if (finished) {
            runOnJS(stopClockIfInactive)();
          }
        }
      );
    }
  }, [
    active,
    aura,
    clock,
    intensity,
    runtimeEffect,
    speed,
    stopClockIfInactive,
    targetAura,
    targetIntensity,
  ]);

  useEffect(() => {
    return () => {
      clock.setActive(false);
    };
  }, [clock]);

  const [pr, pg, pb] = primary;
  const [sr, sg, sb] = secondary;

  const uniforms = useDerivedValue(
    () => ({
      u_time: time.value,
      u_resolution: [size, size],
      u_colorPrimary: [pr, pg, pb],
      u_colorSecondary: [sr, sg, sb],
      u_mode: mode,
      u_intensity: intensity.value,
      u_aura: aura.value,
    }),
    [size, pr, pg, pb, sr, sg, sb, mode]
  );

  if (!runtimeEffect || size <= 0) {
    return null;
  }

  return (
    <Canvas
      pointerEvents="none"
      style={[{ width: size, height: size }, styles.canvas, style]}
    >
      <Fill>
        <Shader source={runtimeEffect} uniforms={uniforms} />
      </Fill>
    </Canvas>
  );
}

export const OrbShaderCanvas = memo(OrbShaderCanvasImpl);

const styles = StyleSheet.create({
  canvas: {
    backgroundColor: "transparent",
  },
});
