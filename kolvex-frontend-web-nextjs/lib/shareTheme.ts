import { isShareId } from "./contentShare";
import {
  DEFAULT_PALETTE,
  PALETTE_ATTRIBUTE,
  isThemePalette,
  type PaletteMode,
  type ThemePalette,
} from "./themePalettes";

export type ShareTheme = { mode: PaletteMode; palette: ThemePalette };

export function readShareTheme(): ShareTheme {
  const root = document.documentElement;
  const mode = root.classList.contains("dark") ? "dark" : "light";
  const value = root.getAttribute(PALETTE_ATTRIBUTE[mode]);
  return { mode, palette: isThemePalette(mode, value) ? value : DEFAULT_PALETTE };
}

export function themedShareId(id: string, { mode, palette }: ShareTheme): string {
  return `${id}~${mode}-${palette}`;
}

export function parseShareId(value: string): { id: string; theme: ShareTheme | null } | null {
  if (isShareId(value)) return { id: value, theme: null };
  const match = /^([A-Za-z0-9]{10})~(light|dark)-([a-z]+)$/.exec(value);
  if (!match) return null;
  const [, id, themeMode, palette] = match;
  const mode = themeMode as PaletteMode;
  return isThemePalette(mode, palette) ? { id, theme: { mode, palette } } : null;
}
