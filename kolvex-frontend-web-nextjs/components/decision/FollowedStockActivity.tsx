"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useId, useMemo, useState } from "react";
import { CalendarDays, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import CompanyLogo from "@/components/ui/company-logo";
import { ListCard, ListLoadMore, ListRow, ListRows } from "@/components/ui/list-card";
import { ListRowsSkeleton } from "@/components/ui/content-loading";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useCachedResource } from "@/hooks/useCachedResource";
import { calendarDays, eventTime, loadMarketCalendar, type MarketEvent } from "@/lib/marketEvents";
import { formatOpinionDateShort, opinionDay } from "@/lib/opinionDates";
import {
  loadOpinionActivity,
  opinionActivityKey,
  opinionVideoUrl,
  recentOpinionUpdates,
} from "@/lib/opinionActivity";
import { isProductFeatureEnabled } from "@/lib/productFeatures";
import { cn } from "@/lib/utils";
import { DirectionBadge, useCopy, useHeldTickers } from "./shared";

const PAGE_SIZE = 4;

type StockActivity = {
  opinions: ReturnType<typeof recentOpinionUpdates>;
  events: MarketEvent[];
};

/** One stock per line: identity, upcoming earnings, then the opinion count that expands below. */
function ActivityRow({ ticker, opinions, events }: StockActivity & { ticker: string }) {
  const c = useCopy();
  const locale = c("en-US", "zh-CN");
  const [open, setOpen] = useState(false);
  const panelId = useId();

  return (
    <ListRow className="!block !pr-0">
      {/* The stock link covers the line, so the hover wash is clickable; other controls sit above it. */}
      <div className="relative grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-2 py-1.5 sm:grid-cols-[8rem_minmax(0,1fr)_auto]">
        <Link
          href={`/dashboard/market/${encodeURIComponent(ticker)}?tab=${events.length ? "earnings" : "creators"}`}
          className="flex min-h-11 min-w-0 items-center gap-2 rounded-2xl text-base font-semibold after:absolute after:inset-0 after:rounded-2xl sm:gap-3"
        >
          <span aria-hidden="true" className="shrink-0">
            <CompanyLogo symbol={ticker} size="sm" />
          </span>
          <span className="truncate">{ticker}</span>
        </Link>
        {events.length > 0 && (
          <ul className="order-last col-span-2 space-y-1 pb-1.5 pl-10 sm:order-none sm:col-span-1 sm:py-1.5 sm:pl-0">
            {events.map((event) => (
              <li key={event.id} className="flex items-start gap-2 text-sm">
                <CalendarDays
                  className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="min-w-0">
                  <a
                    href={event.source_url!}
                    target="_blank"
                    rel="noreferrer"
                    className="relative z-10 mr-2 underline-offset-4 hover:underline"
                  >
                    {c(event.title_en, event.title)}
                  </a>
                  <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">
                    {formatOpinionDateShort(event.event_date, locale)} ·{" "}
                    {eventTime(event, locale === "en-US")} ET
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
        {opinions.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="relative z-10 min-h-11 gap-2 !px-2 !font-normal tabular-nums sm:col-start-3"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((value) => !value)}
          >
            {opinions.some((item) => item.reversalFrom) && (
              <span className="text-xs font-medium text-warning">
                {c("Direction changed", "有观点转向")}
              </span>
            )}
            {c(`${opinions.length} opinions in 7 days`, `近 7 天 ${opinions.length} 条观点`)}
            <ChevronDown
              className={cn(
                "size-4 text-muted-foreground transition-transform motion-reduce:transition-none",
                open && "rotate-180",
              )}
              aria-hidden="true"
            />
          </Button>
        )}
      </div>
      {opinions.length > 0 && (
        <div id={panelId} hidden={!open} className="px-2 pb-2">
          <ul className="pl-10 sm:pl-[8.75rem]">
            {opinions.map(({ opinion, reversalFrom }) => {
              const source = opinionVideoUrl(opinion);
              const previousSource = reversalFrom && opinionVideoUrl(reversalFrom);
              return (
                <li key={opinion.id} className="border-t border-border py-3">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                    <span className="font-medium">
                      {opinion.channel_title || opinion.channel_id}
                    </span>
                    {reversalFrom && (
                      <>
                        <DirectionBadge direction={reversalFrom.sentiment} />
                        <span aria-hidden="true">→</span>
                      </>
                    )}
                    <DirectionBadge direction={opinion.sentiment} />
                    <span className="text-xs text-muted-foreground">
                      {formatOpinionDateShort(opinion.opinion_date, locale)}
                    </span>
                  </div>
                  <p className="mt-1 max-w-prose break-words text-sm leading-6 text-muted-foreground">
                    {opinion.thesis || opinion.summary}
                  </p>
                  {(source || previousSource) && (
                    <div className="flex flex-wrap gap-x-3">
                      {source && (
                        <a
                          className="inline-flex min-h-9 items-center text-xs underline underline-offset-4"
                          href={source}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {c("Source video", "原视频")}
                        </a>
                      )}
                      {previousSource && (
                        <a
                          className="inline-flex min-h-9 items-center text-xs underline underline-offset-4"
                          href={previousSource}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {c("Earlier source", "此前出处")}
                        </a>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </ListRow>
  );
}

export default function FollowedStockActivity({ watchlist }: { watchlist: readonly string[] }) {
  const c = useCopy();
  const locale = c("en-US", "zh-CN");
  const params = useSearchParams();
  const portfolioEnabled = isProductFeatureEnabled("portfolio");
  const scope =
    portfolioEnabled && params.get("activity") === "holdings" ? "holdings" : "watchlist";
  const [attempt, setAttempt] = useState(0);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const held = useHeldTickers(attempt, scope === "holdings");
  const symbols = scope === "holdings" ? held.tickers : watchlist;
  const enabled = symbols.length > 0;
  const today = opinionDay(new Date().toISOString());
  const [contextStart] = calendarDays(today, -34, 1);
  const [weekStart] = calendarDays(today, -6, 1);
  const [weekEnd] = calendarDays(today, 7, 1);
  const key = opinionActivityKey(contextStart, today);
  const opinions = useCachedResource(key, (signal) => loadOpinionActivity(key, signal), {
    enabled,
    ttl: 60_000,
    maxAge: 300_000,
  });
  const calendar = useCachedResource("/api/market/events", loadMarketCalendar, {
    enabled,
    ttl: 60_000,
    maxAge: 300_000,
  });
  const updates = useMemo(
    () => recentOpinionUpdates(opinions.data ?? [], weekStart, today),
    [opinions.data, weekStart, today],
  );
  const scopeSymbols = new Set(symbols);
  const activities = new Map<string, StockActivity>();
  function group(ticker: string) {
    let entry = activities.get(ticker);
    if (!entry) {
      entry = { opinions: [], events: [] };
      activities.set(ticker, entry);
    }
    return entry;
  }
  for (const event of calendar.data?.events ?? []) {
    if (
      event.category !== "earnings" ||
      event.status !== "published" ||
      event.event_date < today ||
      event.event_date >= weekEnd ||
      !event.source_url ||
      !/^https?:\/\//i.test(event.source_url)
    )
      continue;
    for (const ticker of new Set(event.tickers)) {
      if (scopeSymbols.has(ticker)) group(ticker).events.push(event);
    }
  }
  for (const update of updates) {
    if (scopeSymbols.has(update.opinion.ticker)) group(update.opinion.ticker).opinions.push(update);
  }
  const loading = (scope === "holdings" && held.loading) || opinions.loading || calendar.loading;
  const error = Boolean(held.error || opinions.error || calendar.error);
  const setScope = (next: "watchlist" | "holdings") => {
    const query = new URLSearchParams(window.location.search);
    if (next === "holdings") query.set("activity", next);
    else query.delete("activity");
    window.history.replaceState(null, "", `/dashboard/watchlist${query.size ? `?${query}` : ""}`);
    setLimit(PAGE_SIZE);
  };
  const retry = () => {
    if (held.error) setAttempt((value) => value + 1);
    if (opinions.error) opinions.refresh();
    if (calendar.error) calendar.refresh();
  };

  return (
    <section aria-labelledby="followed-activity" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="followed-activity" className="text-lg font-semibold">
          {c("Followed stock activity", "我的关注动态")}
        </h2>
        {portfolioEnabled && (
          <SegmentedControl
            size="sm"
            label={c("Activity scope", "动态范围")}
            value={scope}
            onChange={setScope}
            options={[
              { value: "watchlist", label: c("Watchlist", "自选股") },
              { value: "holdings", label: c("Holdings", "我的持仓") },
            ]}
          />
        )}
      </div>
      <ListCard>
        {loading && !activities.size && <ListRowsSkeleton rows={2} />}
        {error && (
          <div role="alert" className="flex flex-wrap items-center gap-2 px-2 py-1 text-sm">
            <span className="text-warning">
              {held.error && c("Holdings unavailable.", "持仓暂不可用。")}{" "}
              {!!opinions.error && c("Creator opinions unavailable.", "博主观点暂不可用。")}{" "}
              {!!calendar.error && c("Earnings calendar unavailable.", "财报日历暂不可用。")}
            </span>
            <Button size="sm" variant="ghost" onClick={retry}>
              {c("Retry", "重试")}
            </Button>
          </div>
        )}
        {!loading && !error && !activities.size && (
          <p role="status" className="p-3 text-sm text-muted-foreground">
            {enabled
              ? c(
                  "No covered opinions or earnings dates in this window.",
                  "这段时间暂无已收录的观点或财报日程。",
                )
              : scope === "holdings"
                ? c("No stock holdings to follow.", "暂无可跟踪的股票持仓。")
                : c("Add a stock to see its activity here.", "添加自选股后，这里会显示相关动态。")}
          </p>
        )}
        {activities.size > 0 && (
          <ListRows>
            {[...activities].slice(0, limit).map(([ticker, entry]) => (
              <ActivityRow key={ticker} ticker={ticker} {...entry} />
            ))}
          </ListRows>
        )}
        {activities.size > limit && (
          <ListLoadMore className="mt-2" onClick={() => setLimit((value) => value + PAGE_SIZE)}>
            {c("Show more stocks", "查看更多股票")}
          </ListLoadMore>
        )}
      </ListCard>
    </section>
  );
}
