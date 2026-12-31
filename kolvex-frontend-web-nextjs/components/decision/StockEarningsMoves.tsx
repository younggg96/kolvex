"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ListRowsSkeleton } from "@/components/ui/content-loading";
import { InfoTip } from "@/components/ui/info-tip";
import {
  ListCard,
  ListColumnHeader,
  ListLoadMore,
  ListRow,
  ListRows,
} from "@/components/ui/list-card";
import { useCachedResource } from "@/hooks/useCachedResource";
import {
  chartEventsKey,
  getChartEvents,
  hasChartEvents,
  type ReportDate,
} from "@/lib/chart/events";
import {
  earningsMoves,
  EXPECTED_MOVE_DAYS,
  loadExpectedMove,
  moveSummary,
  movesWindow,
  pastReports,
  upcomingReport,
  type EarningsMove,
} from "@/lib/earningsMoves";
import { signedPercent } from "@/lib/format";
import { opinionDay } from "@/lib/opinionDates";
import { OptionsError } from "@/lib/optionsChain";
import { getStockHistory, stockHistoryKey } from "@/lib/stockApi";
import { finite } from "@/lib/stockFundamentals";
import { cn } from "@/lib/utils";
import { useFinancialFormat } from "./StockFinancialData";
import { Change, useCopy } from "./shared";

const SHOWN = 8;
const COLUMNS =
  "grid grid-cols-[7rem_minmax(3rem,1fr)_4.5rem] gap-x-3 sm:grid-cols-[11rem_8rem_minmax(4rem,1fr)_5rem] sm:gap-x-4";

const useSessionLabel = () => {
  const c = useCopy();
  return (session: ReportDate["session"]) =>
    session === "pre"
      ? c("Pre-market", "盘前")
      : session === "post"
        ? c("After hours", "盘后")
        : c("Time unknown", "时段未知");
};

/** How the stock moved after each past report; see docs/decision-workspace.md. */
export default function StockEarningsMoves({ symbol }: { symbol: string }) {
  const c = useCopy();
  const f = useFinancialFormat();
  const [expanded, setExpanded] = useState(false);
  const today = opinionDay(new Date().toISOString());
  // The price chart reads the same key, so the two share one request.
  const events = useCachedResource(
    chartEventsKey(symbol),
    (signal) => getChartEvents(symbol, signal),
    {
      ttl: 10 * 60_000,
      maxAge: 60 * 60_000,
      timeout: 25_000,
      enabled: hasChartEvents(symbol),
    },
  );
  const published = events.data?.earnings;
  const reports = pastReports(published ?? [], today);
  const params = movesWindow(reports, today);
  const historyKey = stockHistoryKey(symbol, params);
  const history = useCachedResource(
    `earnings-moves:${historyKey}`,
    (signal) => getStockHistory(symbol, params, signal),
    { ttl: 10 * 60_000, enabled: reports.length > 0 },
  );
  const upcoming = upcomingReport(published ?? [], today);
  const unread = Boolean(events.error) || published === null;

  if (!hasChartEvents(symbol)) return null;
  // Funds have no reports; the page already says so.
  if (!unread && published && !reports.length) return null;

  const moves = earningsMoves(reports, history.data ?? [], today);
  const summary = moveSummary(moves);
  const scale = Math.max(...moves.map(({ reaction }) => Math.abs(reaction?.percent ?? 0)), 1);
  const loading = events.loading || (reports.length > 0 && history.loading);
  const failed = unread ? events : history.error ? history : null;

  return (
    <section aria-labelledby="earnings-moves" className="space-y-3">
      <div className="flex items-center gap-1">
        <h2 id="earnings-moves" className="text-xl font-semibold">
          {c("Moves after earnings", "历次财报后的涨跌")}
        </h2>
        <InfoTip label={c("How moves are measured", "涨跌口径")}>
          {c(
            `Each move runs from the last close before the report to the first close after it: the same day for a pre-market report, the next session for an after-hours one. The average ignores direction. Within ${EXPECTED_MOVE_DAYS} days of the next report, the move priced by options is shown beside it. Report dates come from Yahoo Finance.`,
            `每次涨跌都是财报发布前最后一次收盘，对比发布后第一次收盘：盘前发布看当天，盘后发布看下一个交易日。平均波动不分涨跌方向。距下次财报 ${EXPECTED_MOVE_DAYS} 天以内时，会同时显示期权价格反映的波动。财报日期来自 Yahoo Finance。`,
          )}
        </InfoTip>
      </div>
      <ListCard className="space-y-3">
        {failed && (
          <div role="alert" className="flex flex-wrap items-center gap-2 px-2 text-sm text-warning">
            {unread
              ? c("Report dates could not be loaded.", "财报日期暂时无法加载。")
              : c("Closing prices could not be loaded.", "收盘价暂时无法加载。")}
            <Button variant="ghost" size="sm" onClick={failed.refresh}>
              {c("Retry", "重试")}
            </Button>
          </div>
        )}
        {loading && <ListRowsSkeleton rows={4} />}
        {!loading && summary && (
          <>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-4 p-2 lg:grid-cols-4">
              <Fact
                label={c("Average move", "平均波动")}
                note={c(`Last ${summary.count} reports`, `近 ${summary.count} 次财报`)}
              >
                ±{summary.average.toFixed(1)}%
              </Fact>
              <Fact label={c("Rose / fell", "上涨 / 下跌")}>
                {c(`${summary.up} / ${summary.down}`, `${summary.up} 次 / ${summary.down} 次`)}
              </Fact>
              <Fact
                label={c("Largest gain", "最大上涨")}
                note={summary.best && f.date(summary.best.date)}
              >
                {summary.best ? <Change value={summary.best.percent} /> : "—"}
              </Fact>
              <Fact
                label={c("Largest drop", "最大下跌")}
                note={summary.worst && f.date(summary.worst.date)}
              >
                {summary.worst ? <Change value={summary.worst.percent} /> : "—"}
              </Fact>
            </dl>
            {upcoming && (
              <UpcomingMove
                key={upcoming.date}
                symbol={symbol}
                report={upcoming}
                average={summary.average}
              />
            )}
          </>
        )}
        {!loading && !!history.data && (
          <div>
            <ListColumnHeader className={cn(COLUMNS, "!grid px-2 max-sm:!hidden")}>
              <span>{c("Report", "财报日")}</span>
              <span className="text-right">{c("EPS vs estimate", "EPS 较预期")}</span>
              <span />
              <span className="text-right">{c("Move", "涨跌")}</span>
            </ListColumnHeader>
            <ListRows>
              {moves.slice(0, expanded ? undefined : SHOWN).map((move) => (
                <MoveRow key={move.report.date} move={move} scale={scale} />
              ))}
            </ListRows>
            {moves.length > SHOWN && !expanded && (
              <ListLoadMore onClick={() => setExpanded(true)}>
                {c("Earlier reports", "查看更早的财报")}
              </ListLoadMore>
            )}
          </div>
        )}
      </ListCard>
    </section>
  );
}

function Fact({
  label,
  note,
  children,
}: {
  label: string;
  note?: string | null;
  children: React.ReactNode;
}) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="figure mt-1 text-lg font-semibold">{children}</dd>
      {note && <dd className="mt-0.5 text-xs text-muted-foreground">{note}</dd>}
    </div>
  );
}

function MoveRow({ move: { report, reaction }, scale }: { move: EarningsMove; scale: number }) {
  const c = useCopy();
  const f = useFinancialFormat();
  const session = useSessionLabel();
  const percent = reaction?.percent ?? 0;
  const surprise = finite(report.surprise_percent)
    ? signedPercent(report.surprise_percent, 1)
    : "—";
  return (
    <ListRow className={cn(COLUMNS, "!grid min-h-12 px-2 py-2 text-sm")}>
      <div className="min-w-0">
        <time dateTime={report.date} className="font-medium">
          {f.date(report.date)}
        </time>
        <span className="block text-xs text-muted-foreground sm:ml-2 sm:inline">
          {session(report.session)}
        </span>
        <span className="block text-xs tabular-nums text-muted-foreground sm:hidden">
          {c("vs est.", "较预期")} {surprise}
        </span>
      </div>
      <span className="text-right tabular-nums text-muted-foreground max-sm:hidden">
        <span className="sr-only">{c("EPS vs estimate", "EPS 较预期")} </span>
        {surprise}
      </span>
      <span aria-hidden="true" className="relative h-2.5">
        {reaction && (
          <span
            className={cn(
              "absolute inset-y-0 rounded-sm",
              percent < 0 ? "right-1/2 bg-negative-fill" : "left-1/2 bg-positive-fill",
            )}
            style={{ width: `${(Math.abs(percent) / scale) * 50}%` }}
          />
        )}
        <span className="absolute -inset-y-1 left-1/2 w-px bg-border" />
      </span>
      {reaction ? (
        <span
          className="text-right font-semibold"
          title={`${f.date(reaction.before.day)} → ${f.date(reaction.after.day)}`}
        >
          <Change value={percent} />
        </span>
      ) : (
        <span className="text-right text-xs text-muted-foreground">
          {c("No close yet", "暂无收盘")}
        </span>
      )}
    </ListRow>
  );
}

/** The next report beside the move its options price in. */
function UpcomingMove({
  symbol,
  report,
  average,
}: {
  symbol: string;
  report: ReportDate;
  average: number;
}) {
  const c = useCopy();
  const f = useFinancialFormat();
  const session = useSessionLabel();
  const options = useCachedResource(
    `expected-move:${symbol}:${report.date}:${report.session}`,
    (signal) => loadExpectedMove(symbol, report, signal),
    { ttl: 60_000, timeout: 100_000 },
  );
  const code = options.error instanceof OptionsError ? options.error.code : null;
  const move = options.data?.move;
  return (
    <div className="space-y-1 rounded-2xl bg-foreground/[0.04] p-3 text-sm">
      <p>
        <span className="text-muted-foreground">
          {c("Next report (expected)", "下次财报（预计）")}
        </span>{" "}
        <span className="inline-block font-medium">
          {f.date(report.date)} {session(report.session)}
        </span>
      </p>
      {move ? (
        <p>
          {c("Options price in", "期权价格反映的波动为")}{" "}
          <strong className="tabular-nums">±{move.percent.toFixed(1)}%</strong>{" "}
          <span className="text-muted-foreground">
            {c(
              `by ${f.date(move.expiration)}, ordinary trading days included. Past reports averaged ±${average.toFixed(1)}%.`,
              `（截至 ${f.date(move.expiration)}，含期间的日常波动），历次财报平均 ±${average.toFixed(1)}%。`,
            )}
          </span>
        </p>
      ) : options.loading ? (
        <p className="text-muted-foreground">{c("Loading options…", "正在加载期权数据…")}</p>
      ) : code === "unauthorized" ? (
        <p className="text-muted-foreground">
          {c("Sign in to compare with options.", "登录后可对比期权价格反映的波动。")}
        </p>
      ) : options.error && code !== "no_options" ? (
        <p role="alert" className="flex flex-wrap items-center gap-2 text-warning">
          {c("Options data could not be loaded.", "期权数据暂时无法加载。")}
          <Button variant="ghost" size="sm" onClick={options.refresh}>
            {c("Retry", "重试")}
          </Button>
        </p>
      ) : (
        <p className="text-muted-foreground">
          {c("No options quote covers this report.", "暂无覆盖这次财报的期权报价。")}
        </p>
      )}
    </div>
  );
}
