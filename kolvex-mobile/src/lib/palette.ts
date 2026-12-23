import {
  THEME_PALETTES,
  type PaletteMode,
  type ThemePalette,
} from "./themePalettes";
// Native adapter of kolvex-frontend-web-nextjs/app/globals.css.
// Keep semantic roles distinct; tests/theme-parity.test.ts checks the source contract.
// These sector tokens have the same values in both Web themes.
const chartSectors = {
  "sector-1": "rgb(59,130,246)",
  "sector-3": "rgb(244,63,94)",
  "sector-4": "rgb(251,191,36)",
  "sector-6": "rgb(249,115,22)",
  "sector-7": "rgb(20,184,166)",
  "sector-10": "rgb(148,163,184)",
  "sector-12": "rgb(99,102,241)",
};

export const palette = {
  light: {
    dark: false,
    background: "#F7FAF6",
    surface: "#FFFFFF",
    text: "#0F172A",
    secondary: "#64748B",
    // Muted text on tint fills (Web --muted-on-tint); secondary alone misses AA there.
    secondaryOnTint: "#475569",
    border: "#E2EAE1",
    brand: "#16A34A",
    // Web --primary as text, icons and selection; follows the colour palette, unlike accent.
    primary: "#16A34A",
    accent: "#166534",
    // Neutral fill: Web --muted. Web --secondary became a green selection wash in light mode.
    tint: "#F3F8F2",
    negative: "#B42332",
    chartUp: "#16A34A",
    chartDown: "#E5484D",
    // Web --heat-strength: opacity of chartUp / chartDown heatmap tiles under body text.
    heatStrength: 1,
    warning: "#855700",
    // Web --compare-1: identity lines and heat cells (FedWatch), not a direction hue.
    compare: "#2A78D6",
    // Web --risk-*: market risk text colours and the band fills (--risk-*-fill) behind them.
    risk: {
      positive: "#147342",
      warning: "#836300",
      elevated: "#AF4500",
      negative: "#B91C2D",
      recovery: "#1D5CBE",
      positiveFill: "#20B069",
      warningFill: "#F1C410",
      elevatedFill: "#F87314",
      negativeFill: "#DC2A3C",
    },
    chartSeries: {
      ...chartSectors,
      "compare-1": "rgb(42,120,214)",
      "compare-2": "rgb(237,161,0)",
      "compare-3": "rgb(232,123,164)",
      "compare-4": "rgb(98,80,214)",
      "compare-5": "rgb(27,175,122)",
      "compare-6": "rgb(235,104,52)",
    },
    // Glass tokens from the Web's globals.css (--glass-rim, --card-glass, bg-foreground/x).
    rim: "rgba(15,23,42,0.1)",
    card: "#FFFFFF",
    wash: "rgba(15,23,42,0.08)",
    washStrong: "rgba(15,23,42,0.14)",
    field: "rgba(15,23,42,0.06)",
    onBrand: "#000000",
    // A switched-on switch's knob (Web --primary-foreground).
    knob: "#FFFFFF",
    // Selected segment: the Web's glass thumb, a near-white pill with near-black text in both modes.
    thumb: "rgba(255,255,255,0.97)",
    onThumb: "#111111",
  },
  dark: {
    dark: true,
    background: "#000000",
    surface: "#0E0F10",
    text: "#FFFFFF",
    secondary: "#9BA0A6",
    secondaryOnTint: "#9BA0A6",
    border: "#282A2D",
    brand: "#00C805",
    primary: "#00C805",
    accent: "#00C805",
    tint: "#1E2022",
    negative: "#FF5000",
    chartUp: "#00C807",
    chartDown: "#FF5100",
    heatStrength: 0.65,
    warning: "#FFB020",
    compare: "#3987E5",
    // Web .dark --risk-*; the fills reuse the text colours.
    risk: {
      positive: "#4ADE91",
      warning: "#FAD33A",
      elevated: "#FF9841",
      negative: "#FF6774",
      recovery: "#68ADFF",
      positiveFill: "#4ADE91",
      warningFill: "#FAD33A",
      elevatedFill: "#FF9841",
      negativeFill: "#FF6774",
    },
    chartSeries: {
      ...chartSectors,
      "compare-1": "rgb(57,135,229)",
      "compare-2": "rgb(201,133,0)",
      "compare-3": "rgb(213,81,129)",
      "compare-4": "rgb(144,133,233)",
      "compare-5": "rgb(25,158,112)",
      "compare-6": "rgb(217,89,38)",
    },
    rim: "rgba(255,255,255,0.13)",
    card: "rgba(0,0,0,0.4)",
    wash: "rgba(255,255,255,0.08)",
    washStrong: "rgba(255,255,255,0.14)",
    field: "rgba(255,255,255,0.06)",
    onBrand: "#000000",
    // A switched-on switch's knob (Web --primary-foreground).
    knob: "#FFFFFF",
    // Selected segment: the Web's glass thumb, a near-white pill with near-black text in both modes.
    thumb: "rgba(255,255,255,0.97)",
    onThumb: "#111111",
  },
} as const;

type Widen<T> = T extends string
  ? string
  : T extends boolean
    ? boolean
    : T extends number
      ? number
      : { [K in keyof T]: Widen<T[K]> };
/** The colours a screen reads from useTheme. */
export type Theme = Widen<(typeof palette)["light"]> & {
  /** The colour palette in effect; the backdrop and share links follow it. */
  palette: ThemePalette;
};

/**
 * The Web's `[data-light-palette]` / `[data-dark-palette]` blocks. They recolour brand,
 * surfaces and controls; market direction colours never change. `brand` is the Web's solid
 * fill (--button-primary) here, so `onBrand` (--primary-foreground) always reads on it.
 */
export const paletteOverrides: Record<
  PaletteMode,
  Record<
    Exclude<ThemePalette, "green">,
    Partial<Widen<(typeof palette)["light"]>>
  >
> = {
  light: {
    mono: {
      background: "#FAFAFA",
      border: "#E4E5E7",
      brand: "#1E2022",
      primary: "#1E2022",
      onBrand: "#FFFFFF",
      knob: "#FFFFFF",
      tint: "#F2F3F4",
    },
    sunrise: {
      background: "#FCFAF7",
      border: "#EEE4DC",
      brand: "#B23E24",
      primary: "#C2482C",
      onBrand: "#FFFFFF",
      knob: "#FFFFFF",
      tint: "#F8F2ED",
    },
    red: {
      background: "#FCFAFA",
      border: "#EEE3E3",
      brand: "#C8242C",
      primary: "#D62E36",
      onBrand: "#FFFFFF",
      knob: "#FFFFFF",
      tint: "#F8F1F1",
    },
    deepsea: {
      background: "#F8FBFC",
      border: "#DEE9EF",
      brand: "#026A98",
      primary: "#0274A6",
      onBrand: "#FFFFFF",
      knob: "#FFFFFF",
      tint: "#EFF6FA",
    },
    slate: {
      background: "#F8F9FB",
      border: "#E2E6EC",
      brand: "#4F6687",
      primary: "#4F6687",
      onBrand: "#FFFFFF",
      knob: "#FFFFFF",
      tint: "#F1F3F6",
    },
  },
  dark: {
    mono: {
      background: "#000000",
      surface: "#0E0E0E",
      border: "#2C2C2C",
      brand: "#F5F5F5",
      primary: "#F5F5F5",
      onBrand: "#0A0A0A",
      knob: "#0A0A0A",
      tint: "#1E1E1E",
    },
    sunrise: {
      background: "#0B0507",
      surface: "#160F0F",
      border: "#382B28",
      brand: "#B23E24",
      primary: "#FFA07A",
      onBrand: "#FFFFFF",
      knob: "#FFFFFF",
      tint: "#241B19",
    },
    red: {
      background: "#070304",
      surface: "#120D0E",
      border: "#342829",
      brand: "#C8242C",
      primary: "#F23645",
      onBrand: "#FFFFFF",
      knob: "#FFFFFF",
      tint: "#201819",
    },
    deepsea: {
      background: "#020617",
      surface: "#0A1022",
      border: "#212B44",
      brand: "#0369A1",
      primary: "#0EA5E9",
      onBrand: "#FFFFFF",
      knob: "#FFFFFF",
      tint: "#151D33",
    },
    slate: {
      background: "#06080C",
      surface: "#0F1116",
      border: "#292D36",
      brand: "#4F6687",
      primary: "#8FA8C8",
      onBrand: "#FFFFFF",
      knob: "#FFFFFF",
      tint: "#1B1E25",
    },
  },
};

/** The settings swatches (Web .palette-swatch): one solid dot of each palette's colour. */
export const paletteSwatches: Record<
  PaletteMode,
  Record<ThemePalette, string>
> = {
  light: {
    green: "#15803D",
    mono: "#1E2022",
    sunrise: "#FF7A45",
    red: "#E5484D",
    deepsea: "#0EA5E9",
    slate: "#6F86A8",
  },
  dark: {
    green: "#00C805",
    mono: "#F5F5F5",
    sunrise: "#FF8A5C",
    red: "#F23645",
    deepsea: "#0EA5E9",
    slate: "#8FA8C8",
  },
};

function themes(mode: PaletteMode) {
  return Object.fromEntries(
    THEME_PALETTES[mode].map((id) => [
      id,
      {
        ...palette[mode],
        ...(id === "green" ? {} : paletteOverrides[mode][id]),
        palette: id,
      },
    ]),
  ) as Record<ThemePalette, Theme>;
}
/** Every theme, built once so a screen always gets the same object for the same choice. */
export const themesByPalette = {
  light: themes("light"),
  dark: themes("dark"),
};
