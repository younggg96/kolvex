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
  spx_rsi?: number | null;
  ndx?: number | null;
  ndx_ma200?: number | null;
  ndx_rsi?: number | null;
  above_50?: number | null;
  above_200?: number | null;
  up?: number;
  down?: number;
  new_highs?: number;
  new_lows?: number;
  fear_greed?: number | null;
  put_call?: number | null;
  put_call_equity?: number | null;
  aaii_spread?: number | null;
  dxy?: number | null;
  wti?: number | null;
  gold?: number | null;
}

/** Cboe put volume divided by call volume for one session, by product group. */
export interface PutCallDay {
  date: string;
  total: number;
  index_options: number;
  etp: number;
  equity: number;
  call_volume: number;
  put_volume: number;
}

/** One weekly AAII survey: percent of members in each camp for the next six months. */
export interface AaiiWeek {
  date: string;
  bullish: number;
  neutral: number;
  bearish: number;
}

export interface MarketContext {
  range: HistoryRange;
  indexes: Record<IndexKey, IndexFacts> | null;
  breadth: {
    date: string;
    universe: number;
    above_50: Share;
    above_200: Share;
    /** [up, down, unchanged] against the session before */
    moves: [number, number, number] | null;
    /** [52-week closing highs, lows, stocks with a year of history] */
    extremes: [number, number, number] | null;
    /** The latest session's new highs and lows, largest first; absent from an older backend. */
    extreme_stocks?: Record<"highs" | "lows", { symbol: string; name: string }[]> | null;
  } | null;
  fear_greed: { date: string; score: number } | null;
  put_call: (PutCallDay & { previous: PutCallDay | null }) | null;
  aaii: (AaiiWeek & { previous: AaiiWeek | null }) | null;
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

/** A stretch of already loaded sessions. The API has no week; it is cut from a longer range. */
export type ChartRange = "1W" | HistoryRange;

const RANGE_MONTHS = { "1M": 1, "3M": 3, "6M": 6, "1Y": 12, "3Y": 36 } as const;

/** Sessions within the calendar range that ends on the last one; the API sends a few extra. */
export function pointsInRange<Row extends { date: string }>(
  points: Row[],
  range: ChartRange,
): Row[] {
  if (range === "MAX" || !points.length) return points;
  const start = new Date(`${points[points.length - 1].date}T00:00:00Z`);
  const day = start.getUTCDate();
  if (range === "1W") {
    // Seven calendar days hold each weekday once: five sessions, fewer with a holiday.
    start.setUTCDate(day - 6);
  } else {
    start.setUTCDate(1);
    start.setUTCMonth(start.getUTCMonth() - RANGE_MONTHS[range]);
    // The 31st maps to the last day of a shorter month instead of spilling into the next.
    const days = new Date(
      Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0),
    ).getUTCDate();
    start.setUTCDate(Math.min(day, days));
  }
  const first = start.toISOString().slice(0, 10);
  return points.filter((point) => point.date >= first);
}

/**
 * Sessions on which the index closed higher while more stocks fell than rose. Needs the session
 * before each one, so pass every loaded point and narrow the result to the range afterwards.
 */
export function narrowRallies(points: ContextPoint[], index: IndexKey): string[] {
  const key = index === "SPX" ? "spx" : "ndx";
  return points.flatMap((point, i) => {
    const close = point[key];
    const previous = points[i - 1]?.[key];
    if (close == null || previous == null || point.up == null || point.down == null) return [];
    return close > previous && point.down > point.up ? [point.date] : [];
  });
}

/**
 * Two opposite daily counts over the given sessions: their averages, and the days on which the
 * first was larger. Sessions without both counts are left out; null when none has them.
 */
export function dailyCounts(
  points: ContextPoint[],
  [first, second]: readonly ["up", "down"] | readonly ["new_highs", "new_lows"],
) {
  const days = points.flatMap((point) => {
    const [a, b] = [point[first], point[second]];
    return a == null || b == null ? [] : [{ date: point.date, first: a, second: b }];
  });
  if (!days.length) return null;
  const mean = (key: "first" | "second") =>
    days.reduce((sum, day) => sum + day[key], 0) / days.length;
  return {
    days,
    average: [mean("first"), mean("second")] as const,
    firstAhead: days.filter((day) => day.first > day.second).length,
  };
}

export type DailyCounts = NonNullable<ReturnType<typeof dailyCounts>>;

/** A round axis limit that holds every value on both sides of zero. */
export function signedLimit(values: number[]): number {
  const largest = Math.max(0, ...values.map(Math.abs));
  if (!largest) return 1;
  const unit = 10 ** Math.floor(Math.log10(largest));
  return unit * ([1, 2, 4, 6, 8].find((step) => step * unit >= largest) ?? 10);
}

/** Bullish minus bearish, in percentage points. */
export function bullBearSpread({ bullish, bearish }: AaiiWeek): number {
  return Math.round((bullish - bearish) * 10) / 10;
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
