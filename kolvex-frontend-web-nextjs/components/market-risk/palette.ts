import type { FearGreedObservation } from "@/lib/fearGreed";
import type { RiskStage, RiskTone } from "@/lib/marketRisk";

/**
 * The market risk pages use three colours: the theme colour for data and calm readings,
 * neutrals for everything in between, and `--negative` only for real danger (high / extreme,
 * critical, inverted, acceleration, triggered). The words beside each colour carry the level.
 * Up against down (risers and fallers, new highs and lows, calls and puts, bulls and bears) is
 * the exception: it takes the market green and red, `UP_COLOR` / `DOWN_COLOR` in TrendLines.
 */
export const TONE_TEXT: Record<RiskTone, string> = {
  positive: "text-primary",
  warning: "text-foreground",
  elevated: "text-foreground",
  negative: "text-negative",
  recovery: "text-primary",
  muted: "text-muted-foreground",
};

/** Colour of a mark (line, marker, current band): the theme colour unless the reading is danger. */
export function markColor(tone: RiskTone, opacity = 1) {
  const token =
    tone === "negative" ? "negative" : tone === "muted" ? "muted-foreground" : "primary";
  return `rgb(var(--${token}) / ${opacity})`;
}

/** Fear & Greed in the same colours: fear is the danger reading, greed the theme colour. */
export function moodTone(rating: NonNullable<FearGreedObservation["rating"]>): RiskTone {
  if (rating === "neutral") return "warning";
  return rating.endsWith("fear") ? "negative" : "positive";
}

const STAGE_FILL: Record<RiskStage, [token: string, opacity: number]> = {
  stable: ["foreground", 0.14],
  stress_build_up: ["foreground", 0.34],
  stress_acceleration: ["negative", 0.5],
  post_stress_normalization: ["primary", 0.45],
};

/** Stage fill for strips and legends; `strength` thins it for chart backgrounds. */
export function stageFill(stage: RiskStage, strength = 1) {
  const [token, opacity] = STAGE_FILL[stage];
  return `rgb(var(--${token}) / ${(opacity * strength).toFixed(3)})`;
}
