import type { MarketObservation } from "./marketObservations";

export type ComparePoint = { t: number; value: number };
export type CompareRow = { t: number } & Record<string, number>;
type CompareLine = { key: string; points: ComparePoint[] };

/** Percent change of each observation since the first one in the range. */
export function changeFromStart(points: MarketObservation[]): ComparePoint[] {
  const usable = points.filter((point) => Number.isFinite(point.value));
  const base = usable[0]?.value;
  if (!base || usable.length < 2) return [];
  return usable
    .map((point) => ({
      t: Date.parse(point.date),
      value: (point.value / Math.abs(base) - Math.sign(base)) * 100,
    }))
    .filter((point) => Number.isFinite(point.t));
}

/** Sessions are sampled at different times, so each line holds its last value until its own series ends. */
export function mergeRows(lines: CompareLine[]): CompareRow[] {
  const times = Array.from(
    new Set(lines.flatMap((line) => line.points.map((point) => point.t))),
  ).sort((a, b) => a - b);
  const cursors = lines.map(() => 0);
  return times.map((t) => {
    const row = { t } as CompareRow;
    lines.forEach((line, index) => {
      const last = line.points[line.points.length - 1];
      if (!last || t < line.points[0].t || t > last.t) return;
      while (cursors[index] + 1 < line.points.length && line.points[cursors[index] + 1].t <= t)
        cursors[index] += 1;
      row[line.key] = line.points[cursors[index]].value;
    });
    return row;
  });
}

const DAY = 86_400_000;
/** Monday-based week number; the epoch was a Thursday. */
const week = (t: number) => Math.floor((Math.floor(t / DAY) + 3) / 7);

/**
 * Keeps the last row of each week. Every line's own first and last row stays, so the drawn
 * ends always equal the range return shown beside the chart.
 */
export function weeklyRows(rows: CompareRow[], lines: CompareLine[]): CompareRow[] {
  const ends = new Set(
    lines.flatMap(({ points }) =>
      points.length ? [points[0].t, points[points.length - 1].t] : [],
    ),
  );
  return rows.filter(
    (row, index) =>
      ends.has(row.t) || index === rows.length - 1 || week(rows[index + 1].t) !== week(row.t),
  );
}

/** First row of each month after the opening one, for month labels on long daily ranges. */
export function monthTicks(rows: CompareRow[]): number[] {
  const month = (t: number) => new Date(t).toISOString().slice(0, 7);
  return rows
    .filter((row, index) => index > 0 && month(row.t) !== month(rows[index - 1].t))
    .map((row) => row.t);
}

/** Difference in percentage points between two returns, as shown with two decimals. */
export function shownGap(high: number, low: number): number {
  return Number((Number(high.toFixed(2)) - Number(low.toFixed(2))).toFixed(2));
}

/** False when sessions differ so much (a 1D bond ETF against futures) that ranking returns would mislead. */
export function sameWindow(lines: CompareLine[]): boolean {
  const drawn = lines.filter((line) => line.points.length > 0);
  if (drawn.length < 2) return true;
  const starts = drawn.map((line) => line.points[0].t);
  const ends = drawn.map((line) => line.points[line.points.length - 1].t);
  const spread = (values: number[]) => Math.max(...values) - Math.min(...values);
  const total = Math.max(...ends) - Math.min(...starts);
  return Math.max(spread(starts), spread(ends)) <= total * 0.1;
}
