/**
 * How the stock moved after each past earnings report, and what options price in before the next
 * one. Dates are New York calendar days; see docs/decision-workspace.md (历次财报后的涨跌).
 */
import type { ReportDate } from "./chart/events";
import { earningsCloseReaction } from "./earningsReview";
import { calendarDays } from "./marketEvents";
import { loadOptionsChain, optionsChainKey, type OptionsChain } from "./optionsChain";
import type { PriceBar } from "./stockApi";
import { finite } from "./stockFundamentals";

/** Three years of quarterly reports. */
export const MOVES_LIMIT = 12;
/** Options are compared only this close to a report; further out they mostly price ordinary days. */
export const EXPECTED_MOVE_DAYS = 14;

export interface EarningsMove {
  report: ReportDate;
  /** Null until the session after the report has closed, or when its prices are missing. */
  reaction: ReturnType<typeof earningsCloseReaction>;
}

/** The latest published reports, newest first. */
export const pastReports = (reports: ReportDate[], today: string) =>
  reports
    .filter((report) => report.date <= today && finite(report.reported_eps))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, MOVES_LIMIT);

/** The daily bars `earningsMoves` needs; `end` is exclusive, so today's live bar is left out. */
export const movesWindow = (reports: ReportDate[], today: string) => ({
  start: calendarDays(reports.at(-1)?.date ?? today, -10, 1)[0],
  end: today,
  interval: "1d",
});

export const earningsMoves = (
  reports: ReportDate[],
  bars: PriceBar[],
  today: string,
): EarningsMove[] =>
  reports.map((report) => ({
    report,
    reaction: earningsCloseReaction(bars, report.date, today, report.session),
  }));

/** Null without any settled move. */
export function moveSummary(moves: EarningsMove[]) {
  const settled = moves.flatMap(({ report, reaction }) =>
    reaction ? [{ date: report.date, percent: reaction.percent }] : [],
  );
  if (!settled.length) return null;
  const ordered = [...settled].sort((a, b) => b.percent - a.percent);
  const best = ordered[0];
  const worst = ordered[ordered.length - 1];
  return {
    count: settled.length,
    average: settled.reduce((sum, { percent }) => sum + Math.abs(percent), 0) / settled.length,
    up: settled.filter(({ percent }) => percent > 0).length,
    down: settled.filter(({ percent }) => percent < 0).length,
    best: best.percent > 0 ? best : null,
    worst: worst.percent < 0 ? worst : null,
  };
}

/** The scheduled report options can be compared with, or null when none is near. */
export function upcomingReport(reports: ReportDate[], today: string): ReportDate | null {
  const [last] = calendarDays(today, EXPECTED_MOVE_DAYS, 1);
  return (
    reports
      .filter(
        ({ date, session, reported_eps }) =>
          !finite(reported_eps) &&
          date <= last &&
          // A pre-market report dated today is already out.
          (date > today || (date === today && session !== "pre")),
      )
      .sort((a, b) => a.date.localeCompare(b.date))[0] ?? null
  );
}

/** The first expiration that still trades through the session reacting to the report. */
export const expirationAfter = (
  expirations: string[],
  { date, session }: Pick<ReportDate, "date" | "session">,
) => [...expirations].sort().find((day) => (session === "pre" ? day >= date : day > date)) ?? null;

export interface ExpectedMove {
  expiration: string;
  percent: number;
}

/** Null when no listed expiration covers the report or its quotes give no expected move. */
export async function loadExpectedMove(
  symbol: string,
  report: Pick<ReportDate, "date" | "session">,
  signal: AbortSignal,
  load: (key: string, signal: AbortSignal) => Promise<OptionsChain> = loadOptionsChain,
): Promise<{ move: ExpectedMove | null }> {
  // Options tickers write share classes with a dot (BRK.B).
  const ticker = symbol.replace("-", ".");
  const nearest = await load(optionsChainKey(ticker), signal);
  const expiration = expirationAfter(nearest.expirations, report);
  if (!expiration) return { move: null };
  const chain =
    expiration === nearest.expiration
      ? nearest
      : await load(optionsChainKey(ticker, expiration), signal);
  const move = chain.metrics.expected_move;
  return { move: move && finite(move.pct) ? { expiration, percent: move.pct } : null };
}
