/**
 * Earnings reports and analyst rating changes marked on the price chart. Dates are New York
 * calendar days. Pure helpers plus the loader; see docs/technical-analysis-focus.md.
 */

export interface ReportDate {
  date: string;
  session: "pre" | "post" | null;
  eps_estimate: number | null;
  /** Null until the company has reported. */
  reported_eps: number | null;
  surprise_percent: number | null;
}

export interface RatingChange {
  date: string;
  action: "up" | "down";
  firm: string;
  from_grade: string | null;
  to_grade: string | null;
}

/** A source is null when it could not be read, and empty when the symbol has none. */
export interface ChartEvents {
  symbol: string;
  earnings: ReportDate[] | null;
  ratings: RatingChange[] | null;
}

export interface BarEvents {
  earnings: ReportDate[];
  ratings: RatingChange[];
}

const isDate = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
const isNumber = (value: unknown) =>
  value === null || (typeof value === "number" && Number.isFinite(value));
const isText = (value: unknown) => value === null || typeof value === "string";
const listOf = (value: unknown, valid: (item: Record<string, unknown>) => boolean) =>
  value === null ||
  (Array.isArray(value) && value.every((item) => item && typeof item === "object" && valid(item)));

export function isChartEvents(value: unknown, symbol: string): value is ChartEvents {
  if (!value || typeof value !== "object") return false;
  const { symbol: answered, earnings, ratings } = value as Record<string, unknown>;
  return (
    answered === symbol &&
    (earnings !== null || ratings !== null) &&
    listOf(
      earnings,
      (item) =>
        isDate(item.date) &&
        [null, "pre", "post"].includes(item.session as null) &&
        isNumber(item.eps_estimate) &&
        isNumber(item.reported_eps) &&
        isNumber(item.surprise_percent),
    ) &&
    listOf(
      ratings,
      (item) =>
        isDate(item.date) &&
        (item.action === "up" || item.action === "down") &&
        typeof item.firm === "string" &&
        isText(item.from_grade) &&
        isText(item.to_grade),
    )
  );
}

/** Stocks and funds; indexes (`^GSPC`) and futures (`GC=F`) have no reports or ratings. */
export const hasChartEvents = (symbol: string) => /^[A-Z0-9.-]{1,20}$/.test(symbol);

export const chartEventsKey = (symbol: string) =>
  `/api/market/chart-events/${encodeURIComponent(symbol)}`;

export async function getChartEvents(symbol: string, signal: AbortSignal): Promise<ChartEvents> {
  const response = await fetch(chartEventsKey(symbol), { signal, cache: "no-store" });
  if (!response.ok) throw new Error("Chart events unavailable");
  const data: unknown = await response.json();
  if (!isChartEvents(data, symbol)) throw new Error("Invalid chart events response");
  return data;
}

/**
 * The bar a calendar day belongs to, or -1. Weekly and monthly bars contain it; otherwise a
 * weekend or holiday lands on the next session, or on the last bar while that is still to come.
 */
export function barIndexOf(starts: readonly string[], date: string, containing: boolean): number {
  if (!starts.length || date < starts[0]) return -1;
  if (containing) return starts.findLastIndex((start) => start <= date);
  const index = starts.findIndex((start) => start >= date);
  if (index !== -1) return index;
  const last = starts.length - 1;
  return (Date.parse(date) - Date.parse(starts[last])) / 86_400_000 > 4 ? -1 : last;
}

/** Events by bar index. Days after `today` are left out: their bars do not exist yet. */
export function eventsByBar(
  starts: readonly string[],
  events: ChartEvents,
  containing: boolean,
  today: string,
): Map<number, BarEvents> {
  const byBar = new Map<number, BarEvents>();
  const add = (date: string, put: (entry: BarEvents) => void) => {
    const index = date > today ? -1 : barIndexOf(starts, date, containing);
    if (index === -1) return;
    const entry = byBar.get(index) ?? { earnings: [], ratings: [] };
    put(entry);
    byBar.set(index, entry);
  };
  for (const item of events.earnings ?? []) add(item.date, (entry) => entry.earnings.push(item));
  for (const item of events.ratings ?? []) add(item.date, (entry) => entry.ratings.push(item));
  return byBar;
}

/** Events within `reach` bars of `index`, newest first: a narrow bar is hard to point at. */
export function eventsNear(
  byBar: ReadonlyMap<number, BarEvents>,
  index: number,
  reach: number,
): BarEvents {
  const near = [...byBar].filter(([bar]) => Math.abs(bar - index) <= reach);
  const newest = <T extends { date: string }>(items: T[]) =>
    items.sort((a, b) => b.date.localeCompare(a.date));
  return {
    earnings: newest(near.flatMap(([, entry]) => entry.earnings)),
    ratings: newest(near.flatMap(([, entry]) => entry.ratings)),
  };
}

export interface EventBadgeSpec {
  kind: "earnings" | "up" | "down" | "mixed";
  count: number;
  /** The first bar of the group, so two badges are always `gap` apart. */
  index: number;
}

/** One badge per group of same-row events within `gap` px of its first, so badges never overlap. */
export function eventBadges(
  byBar: ReadonlyMap<number, BarEvents>,
  {
    first,
    last,
    xOf,
    gap,
  }: { first: number; last: number; xOf: (i: number) => number; gap: number },
): EventBadgeSpec[] {
  const bars = [...byBar]
    .filter(([index]) => index >= first && index <= last)
    .sort(([a], [b]) => a - b);
  const badges: EventBadgeSpec[] = [];
  for (const row of ["earnings", "ratings"] as const) {
    let group: EventBadgeSpec | null = null;
    for (const [index, entry] of bars) {
      if (!entry[row].length) continue;
      const kinds =
        row === "earnings"
          ? (["earnings"] as const)
          : [...new Set(entry.ratings.map(({ action }) => action))];
      const kind = kinds.length === 1 ? kinds[0] : "mixed";
      if (group && xOf(index) - xOf(group.index) < gap) {
        group.count += entry[row].length;
        if (group.kind !== kind) group.kind = "mixed";
      } else {
        group = { kind, count: entry[row].length, index };
        badges.push(group);
      }
    }
  }
  return badges;
}
