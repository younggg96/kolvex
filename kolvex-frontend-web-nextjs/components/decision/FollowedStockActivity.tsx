"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowUpRight, CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { DirectionBadge, useCopy, useHeldTickers } from "./shared";

const PAGE_SIZE = 4;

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
  const activities = new Map<string, { opinions: typeof updates; events: MarketEvent[] }>();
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
              <ListRow
                key={ticker}
                className="!block border-b border-border px-2 py-3 last:border-b-0"
              >
                <Link
                  href={`/dashboard/market/${encodeURIComponent(ticker)}?tab=${entry.events.length ? "earnings" : "creators"}`}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg font-semibold"
                >
                  {ticker}
                  <ArrowUpRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
                </Link>
                {entry.events.map((event) => (
                  <div key={event.id} className="flex flex-wrap items-center gap-x-2 py-1 text-sm">
                    <CalendarDays
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <a
                      href={event.source_url!}
                      target="_blank"
                      rel="noreferrer"
                      className="underline-offset-4 hover:underline"
                    >
                      {c(event.title_en, event.title)}
                    </a>
                    <span className="text-xs text-muted-foreground">
                      {formatOpinionDateShort(event.event_date, locale)} ·{" "}
                      {eventTime(event, locale === "en-US")} ET
                    </span>
                  </div>
                ))}
                {entry.opinions.length > 0 && (
                  <details className="group">
                    <summary className="min-h-9 cursor-pointer rounded-lg py-2 text-sm">
                      {c(
                        `${entry.opinions.length} opinions in 7 days`,
                        `近 7 天 ${entry.opinions.length} 条观点`,
                      )}
                      {entry.opinions.some((item) => item.reversalFrom) && (
                        <span className="ml-2 text-xs font-medium text-warning">
                          {c("Direction changed", "有观点转向")}
                        </span>
                      )}
                    </summary>
                    <ul className="space-y-3 pb-2">
                      {entry.opinions.map(({ opinion, reversalFrom }) => {
                        const source = opinionVideoUrl(opinion);
                        const previousSource = reversalFrom && opinionVideoUrl(reversalFrom);
                        return (
                          <li key={opinion.id} className="border-t border-border pt-2">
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
                            <p className="mt-1 break-words text-sm text-muted-foreground">
                              {opinion.thesis || opinion.summary}
                            </p>
                            <div className="flex flex-wrap gap-x-3">
                              {source && (
                                <a
                                  className="inline-flex min-h-9 items-center text-xs underline"
                                  href={source}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  {c("Source video", "原视频")}
                                </a>
                              )}
                              {previousSource && (
                                <a
                                  className="inline-flex min-h-9 items-center text-xs underline"
                                  href={previousSource}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  {c("Earlier source", "此前出处")}
                                </a>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </details>
                )}
              </ListRow>
            ))}
          </ListRows>
        )}
        {activities.size > limit && (
          <ListLoadMore onClick={() => setLimit((value) => value + PAGE_SIZE)}>
            {c("Show more stocks", "查看更多股票")}
          </ListLoadMore>
        )}
      </ListCard>
    </section>
  );
}
