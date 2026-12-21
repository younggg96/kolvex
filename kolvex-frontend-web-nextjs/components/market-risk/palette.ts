import type { RiskTone } from "@/lib/marketRisk";

export const TONE_TEXT: Record<RiskTone, string> = {
  positive: "text-risk-positive",
  warning: "text-risk-warning",
  elevated: "text-risk-elevated",
  negative: "text-risk-negative",
  recovery: "text-risk-recovery",
  muted: "text-muted-foreground",
};

export function riskColor(tone: RiskTone, opacity = 1) {
  const token = tone === "muted" ? "muted-foreground" : `risk-${tone}`;
  return `rgb(var(--${token}) / ${opacity})`;
}
