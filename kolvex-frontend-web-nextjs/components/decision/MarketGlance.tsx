"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, quietCardClass } from "@/components/ui/card";
import { ContentLoading } from "@/components/ui/content-loading";
import { HeaderLink } from "@/components/ui/header-link";
import { Skeleton } from "@/components/ui/skeleton";
import { useCachedResource } from "@/hooks/useCachedResource";
import { useMarketQuotes } from "@/hooks/useMarketQuotes";
import { getEconomicIndicators, indicatorPeriod, indicatorValue } from "@/lib/economicIndicators";
import { FEAR_GREED_RATINGS, bandFor } from "@/lib/fearGreed";
import { getFedWatch } from "@/lib/fedwatch";
import { signedPercent, withSign } from "@/lib/format";
import { MARKET_GROUPS } from "@/lib/marketBenchmarks";
import { bullBearSpread, fetchMarketContext } from "@/lib/marketContext";
import { eventTime, loadMarketCalendar } from "@/lib/marketEvents";
import { extremes, heatmapCounts, leadingOutcome, upcomingEvents } from "@/lib/marketGlance";
import { fetchMarketHeatmap } from "@/lib/marketHeatmap";
import { getPolymarketTech } from "@/lib/polymarketTech";
import { isProductFeatureEnabled } from "@/lib/productFeatures";
import { fedWatchFact, indicatorFacts } from "@/lib/topicMarketData";
import { cn } from "@/lib/utils";
import { useCopy } from "./shared";

type Row = { key: string; label: string; value: ReactNode };

const SECTORS = MARKET_GROUPS.find((group) => group.key === "sectors")!.instruments;
const SECTOR_SYMBOLS = SECTORS.map((item) => item.symbol);
const RISK_CACHE = { ttl: 5 * 60_000, maxAge: 30 * 60_000 };

/** Three lines from one Markets tab, with the way into it. */
function GlanceCard({
  tab,
  title,
  rows,
  loading,
  stale = false,
  empty,
  onRetry,
}: {
  tab: string;
  title: string;
  /** Null when there is nothing to show: still loading, or failed. */
  rows: Row[] | null;
  loading: boolean;
  stale?: boolean;
  /** Said when the source answered with no rows, as opposed to failing. */
  empty?: string;
  onRetry: () => void;
}) {
  const c = useCopy();
  return (
    <Card
      role="group"
      aria-label={title}
      className={cn(
        quietCardClass,
        "flex w-72 shrink-0 snap-start flex-col p-5 max-md:w-[78%] max-md:p-4 xl:w-auto xl:min-w-0",
      )}
    >
      <div className="mb-2 flex items-center gap-2">
        <h3 className="min-w-0 truncate text-sm font-medium">{title}</h3>
        {stale && rows && (
          <span className="shrink-0 text-xs text-warning">{c("Delayed", "数据延迟")}</span>
        )}
        <HeaderLink
          href={`/dashboard?tab=${tab}`}
          label={c(`More: ${title}`, `更多：${title}`)}
          className="-my-2 -mr-2 ml-auto"
          // The page keeps its scroll position across tabs; the full view starts at its top.
          onClick={(event) => event.currentTarget.closest("main")?.scrollTo({ top: 0 })}
        >
          {c("More", "更多")}
        </HeaderLink>
      </div>
      {rows?.length ? (
        <dl className="space-y-2.5 text-sm">
          {rows.map((row) => (
            <div key={row.key} className="flex items-baseline justify-between gap-3">
              <dt className="min-w-0 truncate text-muted-foreground" title={row.label}>
                {row.label}
              </dt>
              <dd className="figure shrink-0 font-semibold">{row.value}</dd>
            </div>
          ))}
        </dl>
      ) : loading ? (
        <ContentLoading label={c(`Loading ${title}`, `正在加载${title}`)}>
          <div className="space-y-2.5">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-5 w-full rounded-md" />
            ))}
          </div>
        </ContentLoading>
      ) : rows && empty ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <div
          role="status"
          className="flex items-center justify-between gap-3 text-sm text-muted-foreground"
        >
          {c("Unavailable right now", "暂时无法加载")}
          <Button
            size="xs"
            variant="outline"
            onClick={onRetry}
            aria-label={c(`Retry ${title}`, `重试${title}`)}
          >
            {c("Retry", "重试")}
          </Button>
        </div>
      )}
    </Card>
  );
}

function Move({ value, children }: { value: number; children?: ReactNode }) {
  return (
    <span className={cn(value >= 0.005 && "text-positive", value <= -0.005 && "text-negative")}>
      {children ?? signedPercent(value)}
    </span>
  );
}

function TrendsGlance({ title }: { title: string }) {
  const c = useCopy();
  const { quotes, loading, refresh } = useMarketQuotes(SECTOR_SYMBOLS);
  const sectors = extremes(SECTORS, quotes);
  const spread = sectors && sectors.strongest.change - sectors.weakest.change;
  return (
    <GlanceCard
      tab="trends"
      title={title}
      loading={loading}
      onRetry={refresh}
      rows={
        sectors && [
          {
            key: "strongest",
            label: c(
              `Strongest · ${sectors.strongest.item.en}`,
              `最强板块 · ${sectors.strongest.item.zh}`,
            ),
            value: <Move value={sectors.strongest.change} />,
          },
          {
            key: "weakest",
            label: c(
              `Weakest · ${sectors.weakest.item.en}`,
              `最弱板块 · ${sectors.weakest.item.zh}`,
            ),
            value: <Move value={sectors.weakest.change} />,
          },
          {
            key: "spread",
            label: c("Gap between them", "强弱相差"),
            value: c(`${spread!.toFixed(2)} pp`, `${spread!.toFixed(2)} 个百分点`),
          },
        ]
      }
    />
  );
}

function HeatmapGlance({ title }: { title: string }) {
  const c = useCopy();
  const { data, loading, error, refresh } = useCachedResource(
    "/api/market/heatmap?period=1d",
    (signal) => fetchMarketHeatmap("1d", signal),
    { ttl: 60_000, maxAge: 15 * 60_000, timeout: 60_000 },
  );
  const counts = data && heatmapCounts(data);
  const stocks = (count: number) => c(`${count} stocks`, `${count} 只`);
  return (
    <GlanceCard
      tab="heatmap"
      title={title}
      loading={loading}
      stale={Boolean(error) || data?.stale}
      onRetry={refresh}
      rows={
        counts
          ? [
              {
                key: "up",
                label: c("Up today", "今日上涨"),
                value: <Move value={1}>{stocks(counts.up)}</Move>,
              },
              {
                key: "down",
                label: c("Down today", "今日下跌"),
                value: <Move value={-1}>{stocks(counts.down)}</Move>,
              },
              { key: "flat", label: c("Unchanged", "持平"), value: stocks(counts.flat) },
            ]
          : null
      }
    />
  );
}

function SentimentGlance({ title }: { title: string }) {
  const c = useCopy();
  const { data, loading, error, refresh } = useCachedResource(
    "market-risk:context:1M",
    () => fetchMarketContext("1M"),
    RISK_CACHE,
  );
  const mood = data?.fear_greed;
  const rating = mood && FEAR_GREED_RATINGS[bandFor(mood.score).rating];
  return (
    <GlanceCard
      tab="sentiment"
      title={title}
      loading={loading}
      stale={Boolean(error)}
      onRetry={refresh}
      rows={
        data
          ? [
              {
                key: "mood",
                label: c("CNN Fear & Greed", "CNN 恐慌与贪婪"),
                value: mood && rating ? `${mood.score.toFixed(1)} ${c(rating.en, rating.zh)}` : "—",
              },
              {
                key: "put-call",
                label: c("Cboe put/call ratio", "Cboe 看跌/看涨比"),
                value: data.put_call?.total.toFixed(2) ?? "—",
              },
              {
                key: "aaii",
                label: c("AAII bulls minus bears", "AAII 看涨减看跌"),
                value: data.aaii
                  ? withSign(bullBearSpread(data.aaii), (m) => m.toFixed(1), { digits: 1 })
                  : "—",
              },
            ]
          : null
      }
    />
  );
}

function CtaGlance({ title }: { title: string }) {
  const c = useCopy();
  const { data, loading, error, refresh } = useCachedResource(
    "/api/market-risk/cta/SPX",
    async (signal) => {
      const response = await fetch("/api/market-risk/cta/SPX", { signal, cache: "no-store" });
      if (!response.ok) throw new Error("CTA model unavailable");
      // Only the headline is kept; the ten-year history stays out of the cache.
      const { position, change, percentile } = await response.json();
      if (![position, change, percentile].every(Number.isFinite))
        throw new Error("CTA model unavailable");
      return { position, change, percentile } as Record<
        "position" | "change" | "percentile",
        number
      >;
    },
    RISK_CACHE,
  );
  return (
    <GlanceCard
      tab="cta"
      title={title}
      loading={loading}
      stale={Boolean(error)}
      onRetry={refresh}
      rows={
        data
          ? [
              {
                key: "position",
                label: c("S&P 500 model exposure", "标普 500 模型仓位"),
                value: signedPercent(data.position, 1),
              },
              {
                key: "change",
                label: c("Daily change", "日变动"),
                value: (
                  <Move value={data.change}>
                    {withSign(data.change, (m) => m.toFixed(2), { digits: 2 })}
                    {c(" pp", " 个百分点")}
                  </Move>
                ),
              },
              {
                key: "percentile",
                label: c("10-year percentile", "十年仓位分位"),
                value: `${data.percentile.toFixed(1)}%`,
              },
            ]
          : null
      }
    />
  );
}

const MACRO_IDS = ["cpi", "unemployment", "us10y"];

function MacroGlance({ title }: { title: string }) {
  const c = useCopy();
  const locale = c("en-US", "zh-CN");
  const { data, loading, error, refresh } = useCachedResource(
    "/api/market/indicators",
    getEconomicIndicators,
    { ttl: 5 * 60_000, timeout: 30_000 },
  );
  const facts = indicatorFacts(data, MACRO_IDS);
  return (
    <GlanceCard
      tab="macro"
      title={title}
      loading={loading}
      stale={Boolean(error) || facts.some((fact) => fact.stale)}
      onRetry={refresh}
      rows={
        facts.length
          ? facts.map((fact) => ({
              key: fact.id,
              label: `${c(fact.name_en, fact.name_zh)} · ${indicatorPeriod(fact, fact.period, locale)}`,
              value: indicatorValue(fact.value, fact.unit, locale),
            }))
          : null
      }
    />
  );
}

function RatesGlance({ title }: { title: string }) {
  const c = useCopy();
  const { data, loading, error, refresh } = useCachedResource("/api/market/fedwatch", getFedWatch, {
    ttl: 60_000,
    timeout: 35_000,
  });
  const fact = fedWatchFact(data);
  const day =
    fact &&
    new Intl.DateTimeFormat(c("en-US", "zh-CN"), {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${fact.meeting_date}T00:00:00Z`));
  const odds = (value: number) => `${value.toFixed(1)}%`;
  return (
    <GlanceCard
      tab="rates"
      title={title}
      loading={loading}
      stale={Boolean(error) || fact?.stale}
      onRetry={refresh}
      rows={
        fact && [
          {
            key: "cut",
            label: c(`Cut on ${day}`, `${day}会议降息`),
            value: odds(fact.cut),
          },
          { key: "hold", label: c("No change", "维持不变"), value: odds(fact.unchanged) },
          { key: "hike", label: c("Hike", "加息"), value: odds(fact.hike ?? 0) },
        ]
      }
    />
  );
}

function CalendarGlance({ title }: { title: string }) {
  const c = useCopy();
  const { data, loading, error, refresh } = useCachedResource(
    "/api/market/events",
    loadMarketCalendar,
    { ttl: 60_000, maxAge: 5 * 60_000 },
  );
  const day = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
  return (
    <GlanceCard
      tab="calendar"
      title={title}
      loading={loading}
      stale={Boolean(error)}
      empty={c("No upcoming events.", "近期没有重要事件。")}
      onRetry={refresh}
      rows={
        data
          ? upcomingEvents(data.events, data.today, 3).map((event) => ({
              key: event.id,
              label: c(event.title_en || event.title, event.title),
              value: `${day(event.event_date)} ${eventTime(event, c("en", "zh") === "en")}`,
            }))
          : null
      }
    />
  );
}

function PredictionsGlance({ title }: { title: string }) {
  const c = useCopy();
  const { data, loading, error, refresh } = useCachedResource(
    "/api/market/polymarket-tech",
    getPolymarketTech,
    { ttl: 60_000, timeout: 60_000 },
  );
  const failed = data?.status === "unavailable" || data?.status === "pending";
  return (
    <GlanceCard
      tab="predictions"
      title={title}
      loading={loading}
      stale={Boolean(error) || data?.status === "stale"}
      empty={c("No open markets.", "暂时没有预测事件。")}
      onRetry={refresh}
      rows={
        data && !failed
          ? data.markets.slice(0, 3).map((market) => {
              const outcome = leadingOutcome(market);
              return {
                key: market.id,
                label: market.question,
                value: outcome ? `${outcome.label} ${outcome.probability.toFixed(0)}%` : "—",
              };
            })
          : null
      }
    />
  );
}

/** One short card per Markets tab, in the tabs' order. */
export default function MarketGlance({
  labels,
}: {
  /** The tabs' own names, so a card and its tab always read the same. */
  labels: Record<string, readonly [string, string]>;
}) {
  const c = useCopy();
  const title = (tab: string) => c(...labels[tab]);
  const risk = isProductFeatureEnabled("marketRisk");
  return (
    <section aria-labelledby="market-glance-title" className="min-w-0">
      <h2 id="market-glance-title" className="mb-4 text-xl font-semibold tracking-[-0.01em]">
        {c("At a glance", "市场速览")}
      </h2>
      <div
        role="region"
        aria-label={c("At a glance, scroll horizontally", "市场速览，可横向滚动")}
        tabIndex={0}
        className="flex snap-x snap-proximity gap-4 overflow-x-auto overscroll-x-contain scrollbar-hide max-md:-mx-[16px] max-md:scroll-px-[16px] max-md:px-[16px] xl:grid xl:grid-cols-4 focus-visible:outline-none"
      >
        <TrendsGlance title={title("trends")} />
        <HeatmapGlance title={title("heatmap")} />
        {risk && <SentimentGlance title={title("sentiment")} />}
        {risk && <CtaGlance title={title("cta")} />}
        <MacroGlance title={title("macro")} />
        <RatesGlance title={title("rates")} />
        <CalendarGlance title={title("calendar")} />
        <PredictionsGlance title={title("predictions")} />
      </div>
    </section>
  );
}
