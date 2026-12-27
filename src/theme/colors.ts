export type OrbThemeId =
  | "pulse"
  | "batman"
  | "doom"
  | "spiderman"
  | "ultron"
  | "ironman"
  | "captain"
  | "blackwidow"
  | "thor"
  | "hulk";

export const DEFAULT_ORB_THEME: OrbThemeId = "pulse";

export interface OrbThemeConfig {
  id: OrbThemeId;
  name: string;
  tagline: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  glowColor: string;
}

export const ORB_THEMES: OrbThemeConfig[] = [
  {
    id: "pulse",
    name: "Pulse",
    tagline: "Monochrome",
    accent: "#F5F6F8",
    accentSoft: "rgba(245, 246, 248, 0.14)",
    accentText: "#0A0B0D",
    glowColor: "rgba(245, 246, 248, 0.24)",
  },
  {
    id: "batman",
    name: "Batman",
    tagline: "Dark Knight",
    accent: "#E5E7EB",
    accentSoft: "rgba(229, 231, 235, 0.14)",
    accentText: "#0A0B0D",
    glowColor: "rgba(229, 231, 235, 0.26)",
  },
  {
    id: "doom",
    name: "Doctor Doom",
    tagline: "Battleworld",
    accent: "#22C55E",
    accentSoft: "rgba(34, 197, 94, 0.16)",
    accentText: "#0A0B0D",
    glowColor: "rgba(34, 197, 94, 0.28)",
  },
  {
    id: "spiderman",
    name: "Spider-Man",
    tagline: "Crimson Web",
    accent: "#EF4444",
    accentSoft: "rgba(239, 68, 68, 0.16)",
    accentText: "#FFFFFF",
    glowColor: "rgba(239, 68, 68, 0.28)",
  },
  {
    id: "ultron",
    name: "Ultron",
    tagline: "Plasma Core",
    accent: "#3B82F6",
    accentSoft: "rgba(59, 130, 246, 0.16)",
    accentText: "#FFFFFF",
    glowColor: "rgba(59, 130, 246, 0.28)",
  },
  {
    id: "ironman",
    name: "Iron Man",
    tagline: "Arc Reactor",
    accent: "#F59E0B",
    accentSoft: "rgba(245, 158, 11, 0.16)",
    accentText: "#0A0B0D",
    glowColor: "rgba(245, 158, 11, 0.28)",
  },
  {
    id: "captain",
    name: "Captain America",
    tagline: "Vibranium",
    accent: "#38BDF8",
    accentSoft: "rgba(56, 189, 248, 0.16)",
    accentText: "#0A0B0D",
    glowColor: "rgba(56, 189, 248, 0.28)",
  },
  {
    id: "blackwidow",
    name: "Black Widow",
    tagline: "Stealth",
    accent: "#F43F5E",
    accentSoft: "rgba(244, 63, 94, 0.16)",
    accentText: "#FFFFFF",
    glowColor: "rgba(244, 63, 94, 0.28)",
  },
  {
    id: "thor",
    name: "Thor",
    tagline: "Stormbreaker",
    accent: "#60A5FA",
    accentSoft: "rgba(96, 165, 250, 0.16)",
    accentText: "#0A0B0D",
    glowColor: "rgba(96, 165, 250, 0.28)",
  },
  {
    id: "hulk",
    name: "Hulk",
    tagline: "Gamma Core",
    accent: "#4ADE80",
    accentSoft: "rgba(74, 222, 128, 0.16)",
    accentText: "#0A0B0D",
    glowColor: "rgba(74, 222, 128, 0.28)",
  },
];

export const ORB_THEMES_MAP: Record<OrbThemeId, OrbThemeConfig> = {
  pulse: ORB_THEMES[0],
  batman: ORB_THEMES[1],
  doom: ORB_THEMES[2],
  spiderman: ORB_THEMES[3],
  ultron: ORB_THEMES[4],
  ironman: ORB_THEMES[5],
  captain: ORB_THEMES[6],
  blackwidow: ORB_THEMES[7],
  thor: ORB_THEMES[8],
  hulk: ORB_THEMES[9],
};

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceMuted: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  glowColor: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
}

const DARK_BASE = {
  background: "#0A0B0D",
  surface: "#14161A",
  surfaceMuted: "#1D2026",
  border: "#262A32",
  textPrimary: "#F5F6F8",
  textSecondary: "#9BA0AA",
  textMuted: "#686D78",
  success: "#22C55E",
  successSoft: "#102619",
  warning: "#F59E0B",
  warningSoft: "#2B200B",
  danger: "#EF4444",
  dangerSoft: "#2E1416",
} as const;

export function buildDarkThemeColors(orbTheme: OrbThemeId): ThemeColors {
  const cfg = ORB_THEMES_MAP[orbTheme] ?? ORB_THEMES_MAP[DEFAULT_ORB_THEME];
  return {
    ...DARK_BASE,
    accent: cfg.accent,
    accentSoft: cfg.accentSoft,
    accentText: cfg.accentText,
    glowColor: cfg.glowColor,
  };
}

export const Colors = {
  dark: buildDarkThemeColors(DEFAULT_ORB_THEME),
} as const;
