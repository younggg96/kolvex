// The Web's lib/themePalettes.ts: the palette ids and the "follow the market" rule. The colours
// are in palette.ts; the device's saved choice is in state/ThemePalette.tsx.
export const THEME_PALETTES = {
  light: ["green", "mono", "sunrise", "red", "deepsea", "slate"],
  dark: ["green", "mono", "sunrise", "red", "deepsea", "slate"],
} as const;

export type PaletteMode = keyof typeof THEME_PALETTES;

export type ThemePalette<M extends PaletteMode = PaletteMode> =
  (typeof THEME_PALETTES)[M][number];

export const DEFAULT_PALETTE = "green";

/** The index that stands for 大盘. */
export const MARKET_PALETTE_INDEX = "^GSPC";

export type MarketPalette = "green" | "red" | "mono";

/** Down → red; up or flat → green; outside the regular session → mono. */
export function marketPalette(
  sessionOpen: boolean,
  changePercent: number,
): MarketPalette {
  if (!sessionOpen) return "mono";
  return changePercent < 0 ? "red" : "green";
}

export function isThemePalette<M extends PaletteMode>(
  mode: M,
  value: unknown,
): value is ThemePalette<M> {
  return (
    typeof value === "string" &&
    (THEME_PALETTES[mode] as readonly string[]).includes(value)
  );
}

export interface PaletteSettings {
  /** The user's own palette for each theme. */
  chosen: Record<PaletteMode, ThemePalette>;
  followMarket: boolean;
  /** The last palette the market picked, so a relaunch shows it before any quote arrives. */
  market: MarketPalette | null;
}

export const DEFAULT_PALETTE_SETTINGS: PaletteSettings = {
  chosen: { light: DEFAULT_PALETTE, dark: DEFAULT_PALETTE },
  followMarket: false,
  market: null,
};

/** Reads a saved value; anything unknown falls back to the default palette. */
export function parsePaletteSettings(raw: string | null): PaletteSettings {
  try {
    const value = JSON.parse(raw ?? "null") as Partial<PaletteSettings> | null;
    const pick = (mode: PaletteMode) => {
      const id = value?.chosen?.[mode];
      return isThemePalette(mode, id) ? id : DEFAULT_PALETTE;
    };
    const followMarket = value?.followMarket === true;
    const market = value?.market;
    return {
      chosen: { light: pick("light"), dark: pick("dark") },
      followMarket,
      market:
        followMarket &&
        (market === "green" || market === "red" || market === "mono")
          ? market
          : null,
    };
  } catch {
    return DEFAULT_PALETTE_SETTINGS;
  }
}

/** The palette to draw: the market's while it is followed, else the user's own. */
export function effectivePalette(
  settings: PaletteSettings,
  mode: PaletteMode,
): ThemePalette {
  return (
    (settings.followMarket ? settings.market : null) ?? settings.chosen[mode]
  );
}
