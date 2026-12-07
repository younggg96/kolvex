/** 博主画像（蒸馏）的类型和纯展示逻辑。后端：creator_distill.py；文档：docs/creator-distillation.md */

export type DistillHorizon = "short" | "medium" | "long" | "unspecified";
export type DistillSentiment = "bullish" | "bearish" | "neutral" | "mixed";

export interface BilingualText {
  zh: string;
  en: string;
}

export interface DistillClaim {
  text: BilingualText;
  /** Opinion ids; each one is a key of `evidence`. */
  evidence: string[];
  label?: BilingualText;
  tickers?: string[];
  ticker?: string;
}

export interface DistillEvidence {
  ticker: string | null;
  sentiment: DistillSentiment | null;
  opinion_date: string | null;
  video_id: string | null;
  video_title: string | null;
  video_url: string | null;
}

export interface DistillShift {
  ticker: string;
  from_sentiment: "bullish" | "bearish";
  to_sentiment: "bullish" | "bearish";
  from_date: string;
  to_date: string;
  from_id: string;
  to_id: string;
}

export interface DistillStats {
  opinion_count: number;
  video_count: number;
  ticker_count: number;
  first_date: string | null;
  last_date: string | null;
  span_days: number;
  sentiment: Record<DistillSentiment, number>;
  horizon: Record<DistillHorizon, number>;
  avg_strength: number | null;
  avg_confidence: number | null;
  shifts: DistillShift[];
}

export interface DistilledProfile {
  id: string;
  generated_at: string;
  model: string | null;
  opinion_count: number;
  sampled_count: number;
  latest_opinion_date: string | null;
  stats: DistillStats;
  profile: {
    one_liner: DistillClaim | null;
    style: DistillClaim | null;
    horizon: DistillClaim | null;
    lenses: DistillClaim[];
    themes: DistillClaim[];
    risks: DistillClaim[];
    shifts: DistillClaim[];
  };
  evidence: Record<string, DistillEvidence>;
}

export interface CreatorDistillation {
  channel_id: string;
  profile: DistilledProfile | null;
  new_opinions_since: number | null;
  opinion_count: number;
  min_opinions: number;
  job: {
    status: "running" | "failed";
    started_at: string | null;
    error: string | null;
  } | null;
}

export type DistillState = "running" | "ready" | "empty" | "tooFew";

/** What the card shows. A failed newer run never hides an older good profile. */
export function distillState(view: CreatorDistillation): DistillState {
  if (view.job?.status === "running") return "running";
  if (view.profile) return "ready";
  return view.opinion_count < view.min_opinions ? "tooFew" : "empty";
}

export function pickText(text: BilingualText, locale: string): string {
  return locale === "zh" ? text.zh : text.en;
}

const HORIZON_ORDER: DistillHorizon[] = [
  "short",
  "medium",
  "long",
  "unspecified",
];

/** Horizon buckets with whole-number shares that add up to 100 (largest remainder). */
export function horizonShares(horizon: Record<DistillHorizon, number>) {
  const total = HORIZON_ORDER.reduce(
    (sum, key) => sum + (horizon[key] || 0),
    0,
  );
  if (!total) return [];
  const raw = HORIZON_ORDER.map((key) => {
    const exact = ((horizon[key] || 0) * 100) / total;
    return {
      key,
      count: horizon[key] || 0,
      share: Math.floor(exact),
      rest: exact % 1,
    };
  });
  let left = 100 - raw.reduce((sum, item) => sum + item.share, 0);
  [...raw]
    .sort((a, b) => b.rest - a.rest)
    .forEach((item) => {
      if (left > 0 && item.rest > 0) {
        item.share += 1;
        left -= 1;
      }
    });
  return raw
    .filter((item) => item.count > 0)
    .map(({ key, count, share }) => ({ key, count, share }));
}

/** Citations of one claim, newest first, skipping ids the backend has pruned. */
export function claimSources(
  claim: DistillClaim,
  evidence: Record<string, DistillEvidence>,
) {
  return claim.evidence
    .map((id) => ({ id, ...evidence[id] }))
    .filter((item) => evidence[item.id])
    .sort((a, b) => (b.opinion_date || "").localeCompare(a.opinion_date || ""));
}

/**
 * The shift a "changed views" claim explains. A creator can flip on one stock more than
 * once, so match the two opinions the claim cites; fall back to the ticker only when that
 * stock has a single shift, and otherwise show no direction rather than the wrong one.
 */
export function claimShift(claim: DistillClaim, shifts: DistillShift[]) {
  const cited = new Set(claim.evidence);
  const exact = shifts.find(
    (shift) => cited.has(shift.from_id) && cited.has(shift.to_id),
  );
  if (exact) return exact;
  const sameTicker = shifts.filter((shift) => shift.ticker === claim.ticker);
  return sameTicker.length === 1 ? sameTicker[0] : undefined;
}
