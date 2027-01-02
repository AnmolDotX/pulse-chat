export type OrbThemeId =
  | "pulse"
  | "nocturne"
  | "rift"
  | "crimson"
  | "aether"
  | "solaris"
  | "aegis"
  | "velvet"
  | "tempest"
  | "kinetic";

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
    id: "nocturne",
    name: "Nocturne",
    tagline: "Storm Shadow",
    accent: "#E5E7EB",
    accentSoft: "rgba(229, 231, 235, 0.14)",
    accentText: "#0A0B0D",
    glowColor: "rgba(229, 231, 235, 0.26)",
  },
  {
    id: "rift",
    name: "Rift",
    tagline: "Emerald Core",
    accent: "#22C55E",
    accentSoft: "rgba(34, 197, 94, 0.16)",
    accentText: "#0A0B0D",
    glowColor: "rgba(34, 197, 94, 0.28)",
  },
  {
    id: "crimson",
    name: "Crimson",
    tagline: "Scarlet Weave",
    accent: "#EF4444",
    accentSoft: "rgba(239, 68, 68, 0.16)",
    accentText: "#FFFFFF",
    glowColor: "rgba(239, 68, 68, 0.28)",
  },
  {
    id: "aether",
    name: "Aether",
    tagline: "Plasma Core",
    accent: "#3B82F6",
    accentSoft: "rgba(59, 130, 246, 0.16)",
    accentText: "#FFFFFF",
    glowColor: "rgba(59, 130, 246, 0.28)",
  },
  {
    id: "solaris",
    name: "Solaris",
    tagline: "Fusion Core",
    accent: "#F59E0B",
    accentSoft: "rgba(245, 158, 11, 0.16)",
    accentText: "#0A0B0D",
    glowColor: "rgba(245, 158, 11, 0.28)",
  },
  {
    id: "aegis",
    name: "Aegis",
    tagline: "Alloy Rings",
    accent: "#38BDF8",
    accentSoft: "rgba(56, 189, 248, 0.16)",
    accentText: "#0A0B0D",
    glowColor: "rgba(56, 189, 248, 0.28)",
  },
  {
    id: "velvet",
    name: "Velvet",
    tagline: "Obsidian Silk",
    accent: "#F43F5E",
    accentSoft: "rgba(244, 63, 94, 0.16)",
    accentText: "#FFFFFF",
    glowColor: "rgba(244, 63, 94, 0.28)",
  },
  {
    id: "tempest",
    name: "Tempest",
    tagline: "Arc Storm",
    accent: "#60A5FA",
    accentSoft: "rgba(96, 165, 250, 0.16)",
    accentText: "#0A0B0D",
    glowColor: "rgba(96, 165, 250, 0.28)",
  },
  {
    id: "kinetic",
    name: "Kinetic",
    tagline: "Jade Surge",
    accent: "#4ADE80",
    accentSoft: "rgba(74, 222, 128, 0.16)",
    accentText: "#0A0B0D",
    glowColor: "rgba(74, 222, 128, 0.28)",
  },
];

export const ORB_THEMES_MAP: Record<OrbThemeId, OrbThemeConfig> = {
  pulse: ORB_THEMES[0],
  nocturne: ORB_THEMES[1],
  rift: ORB_THEMES[2],
  crimson: ORB_THEMES[3],
  aether: ORB_THEMES[4],
  solaris: ORB_THEMES[5],
  aegis: ORB_THEMES[6],
  velvet: ORB_THEMES[7],
  tempest: ORB_THEMES[8],
  kinetic: ORB_THEMES[9],
};

// Seamless migration map for beta installs that stored pre-rename theme IDs in SQLite
const LEGACY_ORB_THEME_ALIASES: Record<string, OrbThemeId> = {
  batman: "nocturne",
  doom: "rift",
  spiderman: "crimson",
  ultron: "aether",
  ironman: "solaris",
  captain: "aegis",
  blackwidow: "velvet",
  thor: "tempest",
  hulk: "kinetic",
};

export function resolveOrbThemeId(value: string | null): OrbThemeId {
  if (!value) return DEFAULT_ORB_THEME;
  if (value in ORB_THEMES_MAP) return value as OrbThemeId;
  return LEGACY_ORB_THEME_ALIASES[value] ?? DEFAULT_ORB_THEME;
}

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
