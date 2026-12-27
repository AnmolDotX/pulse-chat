import { useAppStore } from "@/core/state/appStore";
import {
  buildDarkThemeColors,
  DEFAULT_ORB_THEME,
  ORB_THEMES_MAP,
  type OrbThemeConfig,
  type OrbThemeId,
  type ThemeColors,
} from "./colors";

export interface UseThemeResult {
  colors: ThemeColors;
  isDark: true;
  orbTheme: OrbThemeId;
  orbConfig: OrbThemeConfig;
  setOrbTheme: (theme: OrbThemeId) => void;
}

export function useTheme(): UseThemeResult {
  const orbTheme = useAppStore((s) => s.orbTheme);
  const setOrbTheme = useAppStore((s) => s.setOrbTheme);

  return {
    colors: buildDarkThemeColors(orbTheme),
    isDark: true,
    orbTheme,
    orbConfig: ORB_THEMES_MAP[orbTheme] ?? ORB_THEMES_MAP[DEFAULT_ORB_THEME],
    setOrbTheme,
  };
}
