/** Buy and sell points of the sentiment timeline: fixed rules on daily closes, not a model. */

import type { ContextPoint, IndexKey } from "./marketContext";
import type { HistoryPoint } from "./marketRisk";

export type TimingSide = "buy" | "sell";
export type TimingReading = "fear_greed" | "vix" | "rsi" | "stretch";

/** Extremes of each reading. A side needs `NEEDED` of its three on one close. */
export const TIMING_LIMITS = {
  buy: { fear_greed: 25, vix: 28, rsi: 30 },
  sell: { fear_greed: 75, stretch: 10, rsi: 70 },
} as const;
export const NEEDED = 2;
/** Extremes no more than this many sessions apart belong to one point, set on the first day. */
const SAME_RUN = 5;
export const LATER_SESSIONS = 20;

/** One session of the timeline for one index; a value its source does not have stays null. */
export interface TimingDay {
  date: string;
  close: number | null;
  ma200: number | null;
  /** Percent above or below the 200-day average. */
  stretch: number | null;
  rsi: number | null;
  fear_greed: number | null;
  vix: number | null;
  /** Readings at their extreme on this close, by side. */
  buy: TimingReading[];
  sell: TimingReading[];
}

export interface TimingPoint {
  day: TimingDay;
  side: TimingSide;
  close: number;
  /** Percent change of the index over the next 20 sessions; null until they have passed. */
  later: number | null;
  /** Percent change of the index up to the last close. */
  since: number;
}

export function timingDays(
  context: ContextPoint[],
  history: Pick<HistoryPoint, "date" | "vix">[],
  index: IndexKey,
): TimingDay[] {
  const name = index === "SPX" ? "spx" : "ndx";
  const vixOn = new Map(history.map((point) => [point.date, point.vix]));
  return context.map((point) => {
    const close = point[name] ?? null;
    const ma200 = point[`${name}_ma200`] ?? null;
    const readings = {
      stretch: close !== null && ma200 !== null ? (close / ma200 - 1) * 100 : null,
      rsi: point[`${name}_rsi`] ?? null,
      fear_greed: point.fear_greed ?? null,
      vix: vixOn.get(point.date) ?? null,
    };
    const { stretch, rsi, fear_greed, vix } = readings;
    const { buy, sell } = TIMING_LIMITS;
    const met = (checks: [TimingReading, boolean][]) =>
      checks.filter(([, extreme]) => extreme).map(([reading]) => reading);
    return {
      date: point.date,
      close,
      ma200,
      ...readings,
      buy: met([
        ["fear_greed", fear_greed !== null && fear_greed <= buy.fear_greed],
        ["vix", vix !== null && vix >= buy.vix],
        ["rsi", rsi !== null && rsi <= buy.rsi],
      ]),
      sell: met([
        ["fear_greed", fear_greed !== null && fear_greed >= sell.fear_greed],
        ["stretch", stretch !== null && stretch >= sell.stretch],
        ["rsi", rsi !== null && rsi >= sell.rsi],
      ]),
    };
  });
}

/** Every reading has data. With one missing, points would silently go unmarked. */
export function timingReady(days: TimingDay[]): boolean {
  return (["close", "ma200", "rsi", "fear_greed", "vix"] as const).every((key) =>
    days.some((day) => day[key] !== null),
  );
}

/** First close of each run that meets a side's rule. Pass every loaded day, then narrow. */
export function timingPoints(days: TimingDay[]): TimingPoint[] {
  const last = days.reduce<number | null>((close, day) => day.close ?? close, null);
  const points: TimingPoint[] = [];
  for (const side of ["buy", "sell"] as const) {
    let previous = -Infinity;
    days.forEach((day, i) => {
      if (day[side].length < NEEDED || day.close === null || last === null) return;
      if (i - previous > SAME_RUN) {
        const later = days[i + LATER_SESSIONS]?.close ?? null;
        points.push({
          day,
          side,
          close: day.close,
          later: later === null ? null : (later / day.close - 1) * 100,
          since: (last / day.close - 1) * 100,
        });
      }
      previous = i;
    });
  }
  return points.sort((a, b) => a.day.date.localeCompare(b.day.date));
}

/** Runs of consecutive sessions that meet a side's rule, each reaching to the next session. */
export function timingSpans(days: TimingDay[]) {
  const spans: { side: TimingSide; start: string; end: string }[] = [];
  for (const side of ["buy", "sell"] as const) {
    let start: string | null = null;
    days.forEach((day, i) => {
      const extreme = day[side].length >= NEEDED;
      if (extreme) start ??= day.date;
      if (start !== null && (!extreme || i === days.length - 1)) {
        spans.push({ side, start, end: day.date });
        start = null;
      }
    });
  }
  return spans;
}
