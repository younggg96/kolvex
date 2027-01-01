"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, quietTrackClass } from "@/components/ui/card";
import CompanyLogo from "@/components/ui/company-logo";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCachedResource } from "@/hooks/useCachedResource";
import {
  EARNINGS_CALENDAR_KEY,
  loadEarningsCalendar,
  reportDays,
  scheduleWeeks,
  weekLabel,
  type EarningsCalendar,
  type UpcomingReport,
} from "@/lib/earningsCalendar";
import type { StockMark } from "@/lib/myStocks";
import { formatMarketCap } from "@/lib/stockApi";
import { marketStockHref } from "@/lib/stockLinks";
import { MarketEventCalendarSkeleton } from "./MarketEventCalendarSkeleton";
import { MarketInfoButton, MarketRefreshButton, MarketToolbarControls } from "./MarketToolbar";
import { HeldMark, useCopy, WatchedMark } from "./shared";
import { useMyStocks } from "./useMyStocks";

type Scope = "all" | "mine" | "covered";
/** A busy day in earnings season has dozens of companies; the largest come first. */
const SHOWN = 12;

function ReportRow({ report, mark }: { report: UpcomingReport; mark?: StockMark }) {
  const c = useCopy();
  const { creators } = report;
  const views = creators
    ? [
        creators.bullish > 0 && c(`${creators.bullish} bullish`, `${creators.bullish} 看多`),
        creators.bearish > 0 && c(`${creators.bearish} bearish`, `${creators.bearish} 看空`),
        creators.neutral > 0 && c(`${creators.neutral} neutral`, `${creators.neutral} 中性`),
      ]
        .filter(Boolean)
        .join(" · ")
    : "";
  return (
    <li className="min-w-0">
      <Link
        href={`${marketStockHref(report.symbol)}?tab=earnings`}
        prefetch={false}
        className="list-control flex min-h-14 items-center gap-3 rounded-2xl px-2 py-2 text-sm transition-colors hover:bg-foreground/[0.06] focus-visible:bg-foreground/[0.06] focus-visible:outline-2 focus-visible:outline-primary motion-reduce:transition-none"
      >
        <span aria-hidden="true" className="shrink-0">
          <CompanyLogo symbol={report.symbol} size="sm" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate">
            <span className="font-semibold">{report.symbol}</span>
            {mark === "held" ? <HeldMark /> : mark === "watched" ? <WatchedMark /> : null}
            {report.estimated && (
              <span className="ml-1.5 text-xs text-muted-foreground">
                {c("Estimated date", "日期为预计")}
              </span>
            )}
          </span>
          <span className="block truncate text-xs text-muted-foreground" title={report.name}>
            {report.name}
          </span>
        </span>
        <span className="shrink-0 text-right text-xs tabular-nums text-muted-foreground">
          <span className="block">
            {report.market_cap === null ? "" : formatMarketCap(report.market_cap)}
          </span>
          {views && <span className="block text-foreground">{views}</span>}
        </span>
      </Link>
    </li>
  );
}

function SessionReports({
  label,
  reports,
  marks,
}: {
  label: string;
  reports: UpcomingReport[];
  marks: ReadonlyMap<string, StockMark>;
}) {
  const c = useCopy();
  const [open, setOpen] = useState(false);
  const shown = open ? reports : reports.slice(0, SHOWN);
  return (
    <div>
      <h4 className="px-2 text-xs font-medium text-muted-foreground">
        {label} · {reports.length}
      </h4>
      <ul className="mt-1 grid gap-x-6 md:grid-cols-2 xl:grid-cols-3">
        {shown.map((report) => (
          <ReportRow key={report.symbol} report={report} mark={marks.get(report.symbol)} />
        ))}
      </ul>
      {reports.length > SHOWN && (
        <Button
          variant="text"
          className="px-2 text-xs"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          {open
            ? c("Show less", "收起")
            : c(`Show all ${reports.length}`, `显示全部 ${reports.length} 家`)}
        </Button>
      )}
    </div>
  );
}

/** Every dated report of the next four weeks; see docs/market-events.md. */
export default function EarningsSchedule({ toolbar }: { toolbar: HTMLElement | null }) {
  const c = useCopy();
  const english = c("en", "zh") === "en";
  const { marks, heldFailed, watchedFailed, retry } = useMyStocks();
  const [picked, setPicked] = useState<string | null>(null);
  const [scope, setScope] = useState<Scope>("all");
  const { data, error, loading, refreshing, refresh } = useCachedResource<EarningsCalendar>(
    EARNINGS_CALENDAR_KEY,
    loadEarningsCalendar,
    { ttl: 5 * 60_000, maxAge: 30 * 60_000, timeout: 60_000 },
  );
  const refreshButton = (
    <MarketRefreshButton
      refreshing={refreshing}
      disabled={loading || refreshing}
      onClick={refresh}
    />
  );
  const toolbarRefresh = (
    <MarketToolbarControls toolbar={toolbar}>{refreshButton}</MarketToolbarControls>
  );
  const shell =
    "p-2.5 sm:p-4 max-md:!border-0 max-md:!bg-transparent max-md:!p-0 max-md:!shadow-none";
  if (!data)
    return (
      <Card className={shell}>
        {toolbarRefresh}
        {error ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 p-2">
            <p className="text-sm">
              {c("Earnings dates unavailable. Please retry.", "暂时无法加载财报日程，请重试。")}
            </p>
            <Button variant="outline" size="sm" onClick={refresh}>
              {c("Retry", "重试")}
            </Button>
          </div>
        ) : (
          <MarketEventCalendarSkeleton
            label={c("Loading earnings dates", "正在加载财报日程")}
            calendar={false}
          />
        )}
      </Card>
    );

  const weeks = scheduleWeeks(data);
  const inWeek = (days: string[], rows = data.reports) =>
    rows.filter((report) => days.includes(report.date));
  // Open on the first week that still has reports: on a Friday this one may have none left.
  const active =
    weeks.find((days) => days[0] === picked) ??
    weeks.find((days) => inWeek(days).length) ??
    weeks[0];
  const reports = inWeek(active);
  const scoped: Record<Scope, UpcomingReport[]> = {
    all: reports,
    mine: reports.filter((report) => marks.has(report.symbol)),
    covered: reports.filter((report) => report.creators),
  };
  const days = reportDays(scoped[scope], active);
  const sessions = {
    pre: c("Before open", "盘前"),
    post: c("After close", "盘后"),
    unknown: c("Time not known", "时间待定"),
  };
  return (
    <Card className={shell}>
      {toolbarRefresh}
      <div className="flex items-center justify-between gap-3 px-1 pb-3 max-md:px-0">
        <Tabs value={active[0]} onValueChange={setPicked} className="min-w-0">
          <TabsList
            aria-label={c("Earnings week", "财报周")}
            className="flex min-w-0 max-w-full flex-nowrap overflow-x-auto"
          >
            {weeks.map(([monday]) => (
              <TabsTrigger
                key={monday}
                value={monday}
                className="shrink-0 max-md:!min-h-8 max-md:!px-3 max-md:!text-[0.8125rem]"
              >
                {c(...weekLabel(monday, data.today))}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="flex shrink-0 items-center gap-2">
          <MarketInfoButton label={c("About earnings dates", "财报日程说明")}>
            <p>
              {c(
                "US-listed companies worth $10B or more, plus the stocks in the heatmap themes. Dates come from Yahoo Finance; an event published in the Kolvex calendar replaces them. An estimated date has not been announced by the company.",
                "包含市值 100 亿美元以上的美股，以及热力图主题里的股票。日期来自 Yahoo Finance，Kolvex 日历已发布的以日历为准。「日期为预计」表示公司还没有公布。",
              )}
            </p>
            <p>
              {c(
                `Bullish, bearish and neutral count creators over the last ${data.opinion_days} days, each by their newest view.`,
                `看多、看空、中性是近 ${data.opinion_days} 天谈到这只股票的博主人数，每人只算最新一次观点。`,
              )}
            </p>
          </MarketInfoButton>
          <div className="md:hidden">{refreshButton}</div>
        </div>
      </div>
      <div className="space-y-3">
        <SegmentedControl
          size="sm"
          label={c("Which companies", "公司范围")}
          className={quietTrackClass}
          value={scope}
          onChange={setScope}
          options={[
            { value: "all", label: c(`All ${scoped.all.length}`, `全部 ${scoped.all.length}`) },
            {
              value: "mine",
              label: c(`Mine ${scoped.mine.length}`, `持仓和自选 ${scoped.mine.length}`),
            },
            {
              value: "covered",
              label: c(
                `With creator views ${scoped.covered.length}`,
                `博主谈过 ${scoped.covered.length}`,
              ),
            },
          ]}
        />
        {Boolean(error) && (
          <p role="status" className="px-1 text-sm text-muted-foreground">
            {c("Refresh failed. Showing the previous dates.", "刷新失败，正在显示上次的日程。")}
          </p>
        )}
        {(!data.complete || !data.opinions_available) && (
          <p role="status" className="px-1 text-sm text-muted-foreground">
            {!data.complete &&
              c(
                "Part of the sources could not be read, so companies may be missing. ",
                "部分数据没有读到，名单可能不全。",
              )}
            {!data.opinions_available &&
              c("Creator views are unavailable.", "博主观点暂时无法加载。")}
          </p>
        )}
        {(heldFailed || watchedFailed) && (
          <p role="alert" className="flex items-center gap-2 px-1 text-sm text-muted-foreground">
            {c("Your holdings or Watchlist could not be loaded.", "你的持仓或自选暂时无法加载。")}
            <Button variant="text" className="text-xs" onClick={retry}>
              {c("Retry", "重试")}
            </Button>
          </p>
        )}
        {!days.length && (
          <p role="status" className="p-3 text-sm text-muted-foreground">
            {scope === "mine"
              ? c(
                  "None of your holdings or Watchlist stocks report this week.",
                  "这一周没有你的持仓或自选发财报。",
                )
              : scope === "covered"
                ? c(
                    "Creators have not covered this week's companies.",
                    "这一周发财报的公司，近期没有博主谈到。",
                  )
                : c("No more reports this week.", "这一周没有待公布的财报。")}
          </p>
        )}
        {days.map(({ day, count, groups }) => (
          <section
            key={day}
            aria-label={day}
            className="glass-card bg-card-glass min-w-0 rounded-3xl border border-border p-3 sm:p-4"
          >
            <h3 className="mb-3 flex items-center gap-2 px-2 text-sm font-semibold">
              <time dateTime={day} aria-current={day === data.today ? "date" : undefined}>
                {new Intl.DateTimeFormat(english ? "en-US" : "zh-CN", {
                  timeZone: "UTC",
                  month: "short",
                  day: "numeric",
                  weekday: "short",
                }).format(new Date(`${day}T12:00:00Z`))}
              </time>
              {day === data.today && <span className="text-positive">{c("Today", "今天")}</span>}
              <span className="ml-auto text-xs font-normal tabular-nums text-muted-foreground">
                {c(`${count} ${count === 1 ? "company" : "companies"}`, `${count} 家`)}
              </span>
            </h3>
            <div className="space-y-4">
              {groups.map((group) => (
                <SessionReports
                  key={`${scope}-${group.session}`}
                  label={sessions[group.session ?? "unknown"]}
                  reports={group.reports}
                  marks={marks}
                />
              ))}
            </div>
          </section>
        ))}
      </div>
    </Card>
  );
}
