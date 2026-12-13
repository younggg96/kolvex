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
    accent: "#166534",
    // Neutral fill: Web --muted. Web --secondary became a green selection wash in light mode.
    tint: "#F3F8F2",
    negative: "#B42332",
    chartUp: "#16A34A",
    chartDown: "#E5484D",
    warning: "#855700",
    // Web --compare-1: identity lines and heat cells (FedWatch), not a direction hue.
    compare: "#2A78D6",
    chartSeries: {
      ...chartSectors,
      "compare-2": "rgb(237,161,0)",
      "compare-3": "rgb(232,123,164)",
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
    accent: "#00C805",
    tint: "#1E2022",
    negative: "#FF5000",
    chartUp: "#00C807",
    chartDown: "#FF5100",
    warning: "#FFB020",
    compare: "#3987E5",
    chartSeries: {
      ...chartSectors,
      "compare-2": "rgb(201,133,0)",
      "compare-3": "rgb(213,81,129)",
      "compare-5": "rgb(25,158,112)",
      "compare-6": "rgb(217,89,38)",
    },
    rim: "rgba(255,255,255,0.13)",
    card: "rgba(0,0,0,0.4)",
    wash: "rgba(255,255,255,0.08)",
    washStrong: "rgba(255,255,255,0.14)",
    field: "rgba(255,255,255,0.06)",
    onBrand: "#000000",
    // Selected segment: the Web's glass thumb, a near-white pill with near-black text in both modes.
    thumb: "rgba(255,255,255,0.97)",
    onThumb: "#111111",
  },
} as const;
