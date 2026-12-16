import { useColorScheme } from "react-native";
import { usePreferences } from "../state/Preferences";
import { usePaletteSettings } from "../state/ThemePalette";
import { themesByPalette, type Theme } from "./palette";
import { effectivePalette } from "./themePalettes";
export { palette } from "./palette";
export function useTheme(): Theme {
  const system = useColorScheme();
  const { theme } = usePreferences();
  const settings = usePaletteSettings();
  const mode =
    theme === "DARK" || (theme === "SYSTEM" && system === "dark")
      ? "dark"
      : "light";
  return themesByPalette[mode][effectivePalette(settings, mode)];
}
export const space = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 };
