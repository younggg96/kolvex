import { calendarDays } from "./marketEvents";

export type UpcomingReport = {
  /** As Yahoo writes it: BRK-B. */
  symbol: string;
  name: string;
  market_cap: number | null;
  /** New York calendar day. */
  date: string;
  session: "pre" | "post" | null;
  /** Yahoo's guess; the company has not announced the date. */
  estimated: boolean;
  /** Creators by their newest view; null when none covered the stock. */
  creators: { total: number; bullish: number; bearish: number; neutral: number } | null;
};
export type EarningsCalendar = {
  today: string;
  /** Monday of the first week. */
  start_date: string;
  weeks: number;
  opinion_days: number;
  opinions_available: boolean;
  /** False when part of the stocks or published events could not be read. */
  complete: boolean;
  reports: UpcomingReport[];
};

export const EARNINGS_CALENDAR_KEY = "/api/market/earnings-calendar";

export function isEarningsCalendar(value: unknown): value is EarningsCalendar {
  const data = value as EarningsCalendar | null;
  return (
    !!data &&
    typeof data === "object" &&
    /^\d{4}-\d{2}-\d{2}$/.test(data.start_date) &&
    Number.isInteger(data.weeks) &&
    Array.isArray(data.reports)
  );
}

export async function loadEarningsCalendar(signal: AbortSignal): Promise<EarningsCalendar> {
  const response = await fetch(EARNINGS_CALENDAR_KEY, { signal, cache: "no-store" });
  if (!response.ok) throw new Error("Earnings calendar unavailable");
  const data: unknown = await response.json();
  if (!isEarningsCalendar(data)) throw new Error("Invalid earnings calendar response");
  return data;
}

/** "This week", "Next week", then the Monday the week starts on. */
export function weekLabel(monday: string, today: string): readonly [string, string] {
  const noon = (day: string) => Date.parse(`${day}T12:00:00Z`);
  const ahead = (noon(monday) - noon(today)) / 86_400_000;
  if (ahead > -7 && ahead <= 0) return ["This week", "本周"];
  if (ahead > 0 && ahead <= 7) return ["Next week", "下周"];
  if (ahead <= -7 && ahead > -14) return ["Last week", "上周"];
  const month = (locale: string) =>
    new Intl.DateTimeFormat(locale, { timeZone: "UTC", month: "short", day: "numeric" }).format(
      noon(monday),
    );
  return [`Week of ${month("en-US")}`, `${month("zh-CN")}当周`];
}

export type ReportDay = {
  day: string;
  count: number;
  /** Before the open, after the close, then time unknown; empty groups are left out. */
  groups: { session: UpcomingReport["session"]; reports: UpcomingReport[] }[];
};

export function reportDays(reports: readonly UpcomingReport[], days: readonly string[]) {
  return days.flatMap((day): ReportDay[] => {
    const rows = reports.filter((report) => report.date === day);
    if (!rows.length) return [];
    const groups = (["pre", "post", null] as const)
      .map((session) => ({ session, reports: rows.filter((row) => row.session === session) }))
      .filter((group) => group.reports.length);
    return [{ day, count: rows.length, groups }];
  });
}

export const scheduleWeeks = (data: Pick<EarningsCalendar, "start_date" | "weeks">) =>
  Array.from({ length: data.weeks }, (_, week) => calendarDays(data.start_date, week * 7));
