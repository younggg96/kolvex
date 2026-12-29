/** Market backdrop beside the risk score: API types and pure helpers. Not part of the model. */

import { MARKET_RISK_API_PREFIX, type HistoryPoint, type HistoryRange } from "./marketRisk";

export type IndexKey = "SPX" | "NDX";
export const INDEX_LABELS: Record<IndexKey, readonly [string, string]> = {
  SPX: ["S&P 500", "标普 500"],
  NDX: ["Nasdaq-100", "纳指 100"],
};

export interface IndexFacts {
  date: string;
  close: number;
  previous_close: number;
  high: number;
  high_date: string;
  drawdown: number;
  average_distance: number;
  rsi: number | null;
}

/** [stocks above the average, stocks counted] */
export type Share = [number, number];

export interface ContextPoint {
  date: string;
  spx?: number | null;
  spx_ma200?: number | null;
  ndx?: number | null;
  ndx_ma200?: number | null;
  above_50?: number | null;
  above_200?: number | null;
  fear_greed?: number | null;
}

export interface MarketContext {
  range: HistoryRange;
  indexes: Record<IndexKey, IndexFacts> | null;
  breadth: { date: string; universe: number; above_50: Share; above_200: Share } | null;
  fear_greed: { date: string; score: number } | null;
  points: ContextPoint[];
}

export type LinkedPoint = HistoryPoint & ContextPoint;

/**
 * One row per scored session, so every stacked chart shares the same x positions. Sessions
 * without a context value keep a gap; nothing is carried forward.
 */
export function linkContext(points: HistoryPoint[], context: ContextPoint[]): LinkedPoint[] {
  const byDate = new Map(context.map((point) => [point.date, point]));
  return points.map((point) => ({ ...byDate.get(point.date), ...point }));
}

/** First and last sessions that have a value for `key`; null when none has. */
export function valueSpan(points: LinkedPoint[], key: keyof ContextPoint) {
  const present = points.filter((point) => point[key] != null);
  return present.length ? { first: present[0], last: present[present.length - 1] } : null;
}

export function sharePercent([above, counted]: Share): number {
  return (above / counted) * 100;
}

export async function fetchMarketContext(range: HistoryRange): Promise<MarketContext> {
  const response = await fetch(`${MARKET_RISK_API_PREFIX}/context?range=${range}`, {
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Request failed: ${response.status}`);
  return response.json();
}
