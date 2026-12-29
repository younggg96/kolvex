// The Web's CTA trend model (components/market-risk/CtaView.tsx): a daily trend-following model's
// exposure for three indexes, from the signed-in GET /market-risk/cta/{symbol}. Model
// estimates only; changes are in percentage points, never shown as a percent of anything.
import { withSign } from "./format";
import { apiRequest } from "./http";

export const CTA_SYMBOLS = ["SPX", "NDX", "RUT"] as const;
export type CtaSymbol = (typeof CTA_SYMBOLS)[number];

export type CtaSnapshot = {
  date: string;
  close: number;
  position: number;
  change: number;
  percentile: number;
  triggers: { days: number; level: number; distance: number; trend: number }[];
  scenarios: { move: number; week: number; month: number }[];
  history: { date: string; close: number; position: number }[];
  backtest: {
    start: string;
    returnPct: number;
    benchmark: number;
    drawdown: number;
  };
};

/** Sessions per history range, as on the Web. */
export const CTA_RANGES = { "3M": 63, "1Y": 252, "3Y": 756, "10Y": Infinity };
export type CtaRange = keyof typeof CTA_RANGES;

export const rangeHistory = (
  history: CtaSnapshot["history"],
  range: CtaRange,
) => history.slice(-CTA_RANGES[range]);

/** Index level, e.g. 5,821.37. */
export const indexPoints = (value: number) =>
  value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

/** A change in percentage points, e.g. +1.25 / −0.40. */
export const ppDelta = (value: number) =>
  withSign(value, (magnitude) => magnitude.toFixed(2), { digits: 2 });

/** The Web's `tone`: changes that round to 0.00 carry no colour. */
export const flowDirection = (value: number) =>
  Math.abs(value) < 0.005 ? "flat" : value > 0 ? "buy" : "sell";

/** The Web drops a snapshot missing any section and shows the index as unavailable. */
export function isCompleteSnapshot(row: unknown): row is CtaSnapshot {
  const r = row as Partial<CtaSnapshot> | null;
  return (
    !!r?.history?.length &&
    !!r.triggers?.length &&
    !!r.scenarios?.length &&
    !!r.backtest
  );
}

export async function loadCta(
  symbol: CtaSymbol,
  signal: AbortSignal,
): Promise<CtaSnapshot> {
  // A cold cache downloads twelve years of daily prices first.
  const row = await apiRequest<unknown>(`/market-risk/cta/${symbol}`, {
    signal,
    timeout: 30_000,
  });
  if (!isCompleteSnapshot(row)) throw new Error("暂无数据");
  return row;
}
