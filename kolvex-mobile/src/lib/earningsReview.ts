import { calendarDays } from "./marketEvents";
import { opinionDay } from "./opinionDates";
import type { ActivityOpinion } from "./opinionActivity";
import { finite, type EarningsData } from "./stockResearch";
type PriceBar = { date: string; close: number };

export function datedEarnings(data: EarningsData, today: string) {
  const reports = new Map<string, EarningsData["earnings_dates"][number]>();
  for (const row of data.earnings_dates) {
    const day = opinionDay(row.date);
    if (!day || day > today || !finite(row.reported_eps) || reports.has(day))
      continue;
    reports.set(day, row);
  }
  return [...reports].sort(([left], [right]) => right.localeCompare(left));
}

export function earningsOpinionPairs(opinions: ActivityOpinion[], day: string) {
  const byCreator = new Map<
    string,
    { before?: ActivityOpinion; after?: ActivityOpinion }
  >();
  const [start] = calendarDays(day, -7, 1);
  const [end] = calendarDays(day, 7, 1);
  for (const row of opinions) {
    if (
      row.opinion_date < start ||
      row.opinion_date > end ||
      row.opinion_date === day
    )
      continue;
    const side = row.opinion_date < day ? "before" : "after";
    const pair = byCreator.get(row.channel_id) ?? {};
    const prior = pair[side];
    if (!prior || prior.opinion_date < row.opinion_date) pair[side] = row;
    byCreator.set(row.channel_id, pair);
  }
  return [...byCreator].sort(
    ([, left], [, right]) =>
      Number(Boolean(right.before && right.after)) -
      Number(Boolean(left.before && left.after)),
  );
}

/** Before the open or after the close, from a report's New York timestamp; null when unknown. */
export function reportSession(date: string): "pre" | "post" | null {
  const time = /T(\d{2}):(\d{2})/.exec(date);
  if (!time) return null;
  const minutes = Number(time[1]) * 60 + Number(time[2]);
  return minutes < 9 * 60 + 30 ? "pre" : minutes >= 16 * 60 ? "post" : null;
}

/**
 * The first settled close that could react to the report, against the close before it: the report
 * day itself before the open, the next session after the close. Without a session, the closes on
 * either side of the report day. Today's candle can still be live.
 */
export function earningsCloseReaction(
  bars: PriceBar[],
  day: string,
  today: string,
  session: "pre" | "post" | null = null,
) {
  const [start] = calendarDays(day, -7, 1);
  const [end] = calendarDays(day, 7, 1);
  const closes = bars
    .map((bar) => ({ day: opinionDay(bar.date), close: bar.close }))
    .filter(
      (bar) =>
        bar.day >= start && bar.day <= end && bar.day < today && bar.close > 0,
    )
    .sort((left, right) => left.day.localeCompare(right.day));
  const before = closes
    .filter((bar) => bar.day < day || (session === "post" && bar.day === day))
    .at(-1);
  const after = closes.find(
    (bar) => bar.day > day || (session === "pre" && bar.day === day),
  );
  if (!before || !after) return null;
  return { before, after, percent: (after.close / before.close - 1) * 100 };
}
