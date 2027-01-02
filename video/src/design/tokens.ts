import { loadFont as loadDmSans } from "@remotion/google-fonts/DMSans";
import { loadFont as loadInstrumentSerif } from "@remotion/google-fonts/InstrumentSerif";
import { loadFont as loadJetBrainsMono } from "@remotion/google-fonts/JetBrainsMono";

// Matches website/src/styles/global.css:
// Typography rule: font-weight strictly <= 500 everywhere (400 / 500 only).
const dmSans = loadDmSans("normal", {
  weights: ["400", "500"],
  subsets: ["latin"],
});

const instrumentSerif = loadInstrumentSerif("italic", {
  weights: ["400"],
  subsets: ["latin"],
});

const jetBrainsMono = loadJetBrainsMono("normal", {
  weights: ["400", "500"],
  subsets: ["latin"],
});

export const FONTS = {
  sans: dmSans.fontFamily,
  serifItalic: instrumentSerif.fontFamily,
  mono: jetBrainsMono.fontFamily,
} as const;

// Dark canvas palette (Pulse app & 9:16 Short — strictly monochrome, zero AI gradients)
export const DARK = {
  bg: "#050607",
  appBg: "#0A0B0D",
  surface: "#14161A",
  surfaceMuted: "#1D2026",
  hairline: "rgba(255, 255, 255, 0.08)",
  hairlineStrong: "rgba(255, 255, 255, 0.14)",
  textPrimary: "#F5F6F8",
  textSecondary: "#9BA0AA",
  textMuted: "#686D78",
  statusOnline: "#22C55E",
  readTick: "#2563EB",
} as const;

// Light editorial palette (pulse.zarasana.com & 16:9 Trailer)
export const LIGHT = {
  bg: "#FAFAFB",
  bgSubtle: "#F3F4F6",
  surface: "#FFFFFF",
  obsidian: "#111214",
  obsidianCard: "#181A1F",
  ink: "#0E0F12",
  ink2: "#646872",
  ink3: "#9499A3",
  hairline: "rgba(17, 18, 20, 0.07)",
  hairlineStrong: "rgba(17, 18, 20, 0.12)",
  shadowSoft:
    "0 1px 2px rgba(17, 18, 20, 0.03), 0 14px 34px -14px rgba(17, 18, 20, 0.07)",
  shadowFloat:
    "0 24px 60px -20px rgba(17, 18, 20, 0.14), 0 4px 14px rgba(17, 18, 20, 0.05)",
  statusOnline: "#16A34A",
} as const;

export type PromoOrbMode = 0 | 1 | 2 | 3 | 4;

export interface PromoOrbTheme {
  mode: PromoOrbMode;
  id: string;
  name: string;
  tagline: string;
  accent: string;
  glow: string;
}

// Commercial-safe original theme names (zero third-party IP)
export const PROMO_ORBS: readonly PromoOrbTheme[] = [
  {
    mode: 0,
    id: "pulse",
    name: "Pulse",
    tagline: "Monochrome",
    accent: "#F5F6F8",
    glow: "#CBD5E1",
  },
  {
    mode: 1,
    id: "rift",
    name: "Rift",
    tagline: "Emerald Core",
    accent: "#22C55E",
    glow: "#86EFAC",
  },
  {
    mode: 2,
    id: "crimson",
    name: "Crimson",
    tagline: "Scarlet Weave",
    accent: "#EF4444",
    glow: "#FCA5A5",
  },
  {
    mode: 3,
    id: "nocturne",
    name: "Nocturne",
    tagline: "Storm Shadow",
    accent: "#38BDF8",
    glow: "#93C5FD",
  },
  {
    mode: 4,
    id: "aether",
    name: "Aether",
    tagline: "Plasma Core",
    accent: "#3B82F6",
    glow: "#67E8F9",
  },
] as const;

export const SPRING_SNAPPY = {
  damping: 20,
  stiffness: 220,
  mass: 0.78,
} as const;

export const SPRING_CINEMATIC = {
  damping: 24,
  stiffness: 130,
  mass: 1.0,
} as const;

export const SPRING_GENTLE = {
  damping: 22,
  stiffness: 160,
  mass: 0.9,
} as const;
