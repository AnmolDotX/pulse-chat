import { useColorScheme } from "react-native";
import { useAppStore, type ThemeMode } from "@/core/state/appStore";
import { Colors, type ThemeColors } from "./colors";

export interface UseThemeResult {
  colors: ThemeColors;
  isDark: boolean;
  mode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
}

export function useTheme(): UseThemeResult {
  const mode = useAppStore((s) => s.themeMode);
  const systemTheme = useAppStore((s) => s.systemTheme);
  const setThemeMode = useAppStore((s) => s.setThemeMode);
  const rnColorScheme = useColorScheme();

  const resolvedSystem = rnColorScheme === "dark" || rnColorScheme === "light"
    ? rnColorScheme
    : systemTheme;

  const isDark = mode === "dark" || (mode === "system" && resolvedSystem === "dark");

  return {
    colors: isDark ? Colors.dark : Colors.light,
    isDark,
    mode,
    setThemeMode,
  };
}
