"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { markColor } from "@/components/market-risk/palette";
import { MoodBar } from "@/components/market-risk/MoodBar";
import { Button } from "@/components/ui/button";
import { quietCardClass } from "@/components/ui/card";
import CompanyLogo from "@/components/ui/company-logo";
import { ContentLoading } from "@/components/ui/content-loading";
import { HeaderLink } from "@/components/ui/header-link";
import { RevealCard, revealStep } from "@/components/ui/reveal";
import { RollingNumber } from "@/components/ui/rolling-number";
import { Skeleton } from "@/components/ui/skeleton";
import { useCachedResource } from "@/hooks/useCachedResource";
import { useMarketQuotes } from "@/hooks/useMarketQuotes";
import {
  getEconomicIndicators,
  indicatorPeriod,
  indicatorValue,
  macroHistory,
} from "@/lib/economicIndicators";
import { FEAR_GREED_RATINGS, bandFor } from "@/lib/fearGreed";
import { getFedWatch } from "@/lib/fedwatch";
import { signedPercent, withSign } from "@/lib/format";
import { MARKET_GROUPS } from "@/lib/marketBenchmarks";
import { bullBearSpread, fetchMarketContext, sharePercent } from "@/lib/marketContext";
import { calendarDays, eventTime, loadMarketCalendar } from "@/lib/marketEvents";
import {
  eventName,
  heatmapCounts,
  largestStocks,
  leadingOutcome,
  rankedMoves,
  topMarkets,
  upcomingEvents,
} from "@/lib/marketGlance";
import { fetchMarketHeatmap, heatColor, heatFullPercent } from "@/lib/marketHeatmap";
import { getPolymarketTech } from "@/lib/polymarketTech";
import { isProductFeatureEnabled } from "@/lib/productFeatures";
import { marketStockHref } from "@/lib/stockLinks";
import { fedWatchFact, indicatorFacts } from "@/lib/topicMarketData";
import { cn } from "@/lib/utils";
import { useCopy } from "./shared";

const SECTORS = MARKET_GROUPS.find((group) => group.key === "sectors")!.instruments;
const SECTOR_SYMBOLS = SECTORS.map((item) => item.symbol);
const RISK_CACHE = { ttl: 5 * 60_000, maxAge: 30 * 60_000 };

/** Phone cards are half as wide, so a long label gives way to a short one there. */
function Label({ short, children }: { short: string; children: string }) {
  return (
    <>
      <span className="md:hidden">{short}</span>
      <span className="max-md:hidden">{children}</span>
    </>
  );
}

/** The cards' order, so a row of them arrives from left to right. */
const GLANCE_TABS = [
  "trends",
  "heatmap",
  "sentiment",
  "cta",
  "macro",
  "rates",
  "calendar",
  "predictions",
];

/** One picture from one Markets tab, with the way into it. */
function GlanceCard({
  tab,
  title,
  children,
  loading,
  stale = false,
  onRetry,
}: {
  tab: string;
  title: string;
  /** Null when there is nothing to show: still loading, or failed. */
  children: ReactNode;
  loading: boolean;
  stale?: boolean;
  onRetry: () => void;
}) {
  const c = useCopy();
  return (
    <RevealCard
      order={GLANCE_TABS.indexOf(tab) % 4}
      role="group"
      aria-label={title}
      className={cn(
        quietCardClass,
        "flex w-72 shrink-0 snap-start flex-col p-5 max-md:w-auto max-md:min-w-0 max-md:p-3.5 xl:w-auto xl:min-w-0",
      )}
    >
      <div className="mb-3 flex items-center gap-2 max-md:mb-1.5 max-md:gap-1">
        <h3 className="min-w-0 truncate text-sm font-medium">{title}</h3>
        {stale && children && (
          <span className="shrink-0 text-xs text-warning">
            <Label short={c("Late", "延迟")}>{c("Delayed", "数据延迟")}</Label>
          </span>
        )}
        <HeaderLink
          href={`/dashboard?tab=${tab}`}
          label={c(`More: ${title}`, `更多：${title}`)}
          className="-my-2 -mr-2 ml-auto max-md:pl-1"
          // The page keeps its scroll position across tabs; the full view starts at its top.
          onClick={(event) => event.currentTarget.closest("main")?.scrollTo({ top: 0 })}
        >
          {c("More", "更多")}
        </HeaderLink>
      </div>
      {children ? (
        <div className="flex min-h-[7.5rem] flex-1 flex-col justify-between gap-3 text-sm">
          {children}
        </div>
      ) : loading ? (
        <ContentLoading label={c(`Loading ${title}`, `正在加载${title}`)}>
          <Skeleton className="h-[7.5rem] w-full rounded-xl" />
        </ContentLoading>
      ) : (
        <div
          role="status"
          className="flex items-center justify-between gap-3 text-sm text-muted-foreground max-md:flex-1 max-md:flex-col max-md:items-start max-md:justify-start"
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
    </RevealCard>
  );
}

const moveTone = (value: number) =>
  cn(value >= 0.005 && "text-positive", value <= -0.005 && "text-negative");

/** A thin axis-free line with a dot on the latest value; its numbers stand beside it. */
function GlanceLine({
  values,
  zero = false,
  className,
}: {
  values: number[];
  /** Keep zero on the scale and mark it, for a value that changes sign. */
  zero?: boolean;
  className?: string;
}) {
  if (values.length < 2) return <div className={className} aria-hidden />;
  const low = Math.min(...values, ...(zero ? [0] : []));
  const high = Math.max(...values, ...(zero ? [0] : []));
  const y = (value: number) => (high === low ? 50 : ((high - value) / (high - low)) * 100);
  const line = values.map((value, i) => `${(i / (values.length - 1)) * 100},${y(value)}`);
  return (
    <div className={cn("data-wipe relative py-1 pr-1", className)} aria-hidden>
      <div className="relative h-full">
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full overflow-visible"
        >
          {zero && (
            <line
              x2="100"
              y1={y(0)}
              y2={y(0)}
              className="stroke-foreground/25"
              strokeDasharray="3 3"
              vectorEffect="non-scaling-stroke"
            />
          )}
          <polyline
            points={line.join(" ")}
            fill="none"
            className="stroke-foreground/60"
            strokeWidth="1.5"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <span
          className="absolute right-0 h-2 w-2 -translate-y-1/2 translate-x-1/2 rounded-full bg-foreground outline outline-2 outline-card"
          style={{ top: `${y(values[values.length - 1])}%` }}
        />
      </div>
    </div>
  );
}

/** Parts of a whole as one bar, in the order given. */
function SplitBar({
  parts,
  className,
}: {
  parts: [value: number, fill: string][];
  className?: string;
}) {
  return (
    <div className={cn("data-wipe flex h-1.5 gap-0.5", className)} aria-hidden>
      {parts.map(([value, fill], i) =>
        value > 0 ? (
          <span
            key={i}
            className={cn(
              "min-w-1 rounded-full transition-[flex-grow] duration-500 motion-reduce:transition-none",
              fill,
            )}
            style={{ flex: `${value} 1 0%` }}
          />
        ) : null,
      )}
    </div>
  );
}

/** Every sector as a bar from zero, strongest first, with the two ends named. */
function TrendsGlance({ title }: { title: string }) {
  const c = useCopy();
  const { quotes, loading, refresh } = useMarketQuotes(SECTOR_SYMBOLS);
  const sectors = rankedMoves(SECTORS, quotes);
  const high = Math.max(0, sectors?.[0].change ?? 0);
  const low = Math.min(0, sectors?.[sectors.length - 1].change ?? 0);
  const span = high - low || 1;
  return (
    <GlanceCard tab="trends" title={title} loading={loading} onRetry={refresh}>
      {sectors && (
        <>
          <div className="flex justify-between gap-3">
            {[sectors[0], sectors[sectors.length - 1]].map(({ item, change }, i) => (
              <div key={item.symbol} className={cn("min-w-0", i && "text-right")}>
                <p className="truncate text-xs text-muted-foreground">
                  <span className="max-md:hidden">
                    {i ? c("Worst", "最弱") : c("Best", "最强")} ·{" "}
                  </span>
                  {c(item.en, item.zh)}
                </p>
                <p
                  className={cn(
                    "figure text-lg font-semibold leading-tight max-md:text-sm",
                    moveTone(change),
                  )}
                >
                  <RollingNumber value={change} text={signedPercent(change)} />
                </p>
              </div>
            ))}
          </div>
          <ul
            className="relative flex min-h-16 flex-1 gap-1 max-md:min-h-20 max-md:gap-0.5"
            aria-label={c("Sectors today", "今日各板块")}
          >
            <li
              role="presentation"
              className="absolute inset-x-0 h-px bg-foreground/25"
              style={{ top: `${(high / span) * 100}%` }}
            />
            {sectors.map(({ item, change }, rank) => {
              const label = `${c(item.en, item.zh)} ${signedPercent(change)}`;
              return (
                // Keyed by rank: when the order changes, each place moves to its new height.
                <li key={rank} title={label} className="relative h-full flex-1">
                  <span className="sr-only">{label}</span>
                  <span
                    aria-hidden
                    className={cn(
                      "data-grow absolute inset-x-0 min-h-px transition-[top,height] duration-500 motion-reduce:transition-none",
                      change < 0
                        ? "origin-top rounded-b bg-negative-fill"
                        : "origin-bottom rounded-t bg-positive-fill",
                    )}
                    style={{
                      ...revealStep(rank),
                      top: `${((high - Math.max(change, 0)) / span) * 100}%`,
                      height: `${(Math.abs(change) / span) * 100}%`,
                    }}
                  />
                </li>
              );
            })}
          </ul>
        </>
      )}
    </GlanceCard>
  );
}

/** The ten largest companies as heat tiles, over how many stocks rose and fell. */
function HeatmapGlance({ title }: { title: string }) {
  const c = useCopy();
  const { data, loading, error, refresh } = useCachedResource(
    "/api/market/heatmap?period=1d",
    (signal) => fetchMarketHeatmap("1d", signal),
    { ttl: 60_000, maxAge: 15 * 60_000, timeout: 60_000 },
  );
  const counts = data && heatmapCounts(data);
  return (
    <GlanceCard
      tab="heatmap"
      title={title}
      loading={loading}
      stale={Boolean(error) || data?.stale}
      onRetry={refresh}
    >
      {data && counts && (
        <>
          <ul className="grid flex-1 auto-rows-fr grid-cols-5 gap-0.5 overflow-hidden rounded-lg max-md:grid-cols-3">
            {largestStocks(data, 10).map((stock, i) => {
              const percent = signedPercent(stock.change_percent);
              return (
                <li
                  key={stock.symbol}
                  className="data-pop max-md:last:hidden"
                  style={revealStep(i)}
                >
                  <Link
                    href={marketStockHref(stock.symbol)}
                    aria-label={`${stock.symbol} ${stock.name} ${percent}`}
                    className="flex h-full min-h-10 flex-col items-center max-md:min-h-9 justify-center leading-tight transition-[background-color] duration-500 hover:outline hover:outline-2 hover:-outline-offset-2 hover:outline-foreground/70 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
                    style={{
                      backgroundColor: heatColor(stock.change_percent, heatFullPercent(data)),
                    }}
                  >
                    <span className="text-xs font-semibold max-md:text-[10px]">{stock.symbol}</span>
                    <span className="figure text-[11px] max-md:text-[10px]">{percent}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <div>
            <div className="mb-1.5 flex justify-between gap-2 text-xs font-medium">
              <span className="figure text-positive">
                <RollingNumber value={counts.up} text={String(counts.up)} />
                {c(" up", " 只上涨")}
              </span>
              <span className="figure text-negative">
                <RollingNumber value={counts.down} text={String(counts.down)} />
                {c(" down", " 只下跌")}
              </span>
            </div>
            <SplitBar
              parts={[
                [counts.up, "bg-positive-fill"],
                [counts.flat, "bg-foreground/25"],
                [counts.down, "bg-negative-fill"],
              ]}
            />
          </div>
        </>
      )}
    </GlanceCard>
  );
}

const BULL = "bg-positive-fill";
const NEUTRAL = "bg-foreground/15";
const BEAR = "bg-negative-fill";

/** Fear & Greed on its scale, how traders and individual investors lean, and market breadth. */
function SentimentGlance({ title }: { title: string }) {
  const c = useCopy();
  const { data, loading, error, refresh } = useCachedResource(
    "market-risk:context:1M",
    () => fetchMarketContext("1M"),
    RISK_CACHE,
  );
  const mood = data?.fear_greed;
  const rating = mood && FEAR_GREED_RATINGS[bandFor(mood.score).rating];
  const leans: {
    short: string;
    label: string;
    value: string | null | undefined;
    parts: [number, string][];
  }[] = data
    ? [
        {
          short: "Cboe",
          label: c("Cboe put/call", "Cboe 看跌/看涨"),
          value: data.put_call?.total.toFixed(2),
          parts: data.put_call
            ? [
                [data.put_call.call_volume, BULL],
                [data.put_call.put_volume, BEAR],
              ]
            : [],
        },
        {
          short: "AAII",
          label: c("AAII bull−bear", "AAII 看涨减看跌"),
          value:
            data.aaii && withSign(bullBearSpread(data.aaii), (m) => m.toFixed(1), { digits: 1 }),
          parts: data.aaii
            ? [
                [data.aaii.bullish, BULL],
                [data.aaii.neutral, NEUTRAL],
                [data.aaii.bearish, BEAR],
              ]
            : [],
        },
      ]
    : [];
  const breadth = data?.breadth;
  const above = breadth && `${sharePercent(breadth.above_200).toFixed(1)}%`;
  const extremes = breadth?.extremes;
  const figures = [
    {
      short: c("> 200-day", "站上200日"),
      label: c("Above 200-day", "站上 200 日线"),
      value: above && <RollingNumber text={above} />,
    },
    {
      short: c("Hi / Lo", "新高 / 低"),
      label: c("52w high / low", "52 周新高 / 低"),
      value: extremes && (
        <>
          <RollingNumber value={extremes[0]} text={String(extremes[0])} />
          <span className="mx-0.5 font-normal text-muted-foreground">/</span>
          <RollingNumber value={extremes[1]} text={String(extremes[1])} />
        </>
      ),
    },
  ];
  return (
    <GlanceCard
      tab="sentiment"
      title={title}
      loading={loading}
      stale={Boolean(error)}
      onRetry={refresh}
    >
      {data && (
        <>
          <div>
            <p className="mb-2.5 flex items-baseline gap-2">
              <span className="figure text-2xl font-semibold leading-none max-md:text-xl">
                {mood ? <RollingNumber value={mood.score} text={mood.score.toFixed(1)} /> : "—"}
              </span>
              {rating && <span className="font-semibold">{c(rating.en, rating.zh)}</span>}
              <span className="ml-auto text-xs text-muted-foreground">
                <Label short="CNN">{c("CNN Fear & Greed", "CNN 恐慌与贪婪")}</Label>
              </span>
            </p>
            {mood && (
              <div className="data-wipe">
                <MoodBar score={mood.score} />
              </div>
            )}
          </div>
          <dl className="grid grid-cols-2 gap-4 max-md:gap-3">
            {leans.map((lean) => (
              <div key={lean.label} className="min-w-0">
                <dt className="truncate text-xs text-muted-foreground">
                  <Label short={lean.short}>{lean.label}</Label>
                </dt>
                <dd className="figure mb-1.5 font-semibold">
                  {lean.value ? <RollingNumber text={lean.value} /> : "—"}
                </dd>
                <dd>
                  <SplitBar parts={lean.parts} />
                </dd>
              </div>
            ))}
          </dl>
          <p
            className="flex flex-wrap gap-x-3 text-xs text-muted-foreground max-md:gap-x-2 max-md:text-[10px]"
            aria-hidden
          >
            {(
              [
                [BULL, c("Bullish", "看涨")],
                [NEUTRAL, c("Neutral", "中性")],
                [BEAR, c("Bearish", "看跌")],
              ] as const
            ).map(([fill, label]) => (
              <span key={fill} className="flex items-center gap-1.5 max-md:gap-1">
                <span className={cn("h-2 w-2 rounded-sm", fill)} />
                {label}
              </span>
            ))}
          </p>
          <dl className="flex flex-wrap justify-between gap-x-4 gap-y-1 max-md:grid max-md:grid-cols-2 max-md:gap-3">
            {figures.map(({ short, label, value }) => (
              <div key={label} className="flex min-w-0 items-baseline gap-2 max-md:block">
                <dt className="truncate text-xs text-muted-foreground" title={label}>
                  <Label short={short}>{label}</Label>
                </dt>
                <dd className="figure shrink-0 font-semibold">{value ?? "—"}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </GlanceCard>
  );
}

/** Three months of the S&P 500 model's exposure, ending on today's. */
function CtaGlance({ title }: { title: string }) {
  const c = useCopy();
  const { data, loading, error, refresh } = useCachedResource(
    "/api/market-risk/cta/SPX",
    async (signal) => {
      const response = await fetch("/api/market-risk/cta/SPX", { signal, cache: "no-store" });
      if (!response.ok) throw new Error("CTA model unavailable");
      // Only what the card draws is kept; the ten-year history stays out of the cache.
      const { position, change, percentile, history } = await response.json();
      if (![position, change, percentile].every(Number.isFinite) || !Array.isArray(history))
        throw new Error("CTA model unavailable");
      const line: number[] = history.slice(-63).map((point) => point.position);
      return { position, change, percentile, line: line.filter(Number.isFinite) } as {
        position: number;
        change: number;
        percentile: number;
        line: number[];
      };
    },
    RISK_CACHE,
  );
  return (
    <GlanceCard tab="cta" title={title} loading={loading} stale={Boolean(error)} onRetry={refresh}>
      {data && (
        <>
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="figure text-2xl font-semibold leading-none max-md:text-xl">
              <RollingNumber value={data.position} text={signedPercent(data.position, 1)} />
            </span>
            <span className={cn("figure text-xs font-medium", moveTone(data.change))}>
              {withSign(data.change, (m) => m.toFixed(2), { digits: 2 })}
              <Label short=" pp">{c(" pp", " 个百分点")}</Label>
            </span>
            <span className="ml-auto text-xs text-muted-foreground max-md:order-first max-md:mb-1 max-md:w-full">
              {c("S&P 500", "标普 500")}
            </span>
          </p>
          <GlanceLine values={data.line} zero className="min-h-14 flex-1" />
          <p className="flex justify-between gap-3 text-xs text-muted-foreground">
            <span>
              <Label short={c("3M", "3 个月")}>{c("Past 3 months", "近 3 个月")}</Label>
            </span>
            <span className="figure">
              <Label short={c("10Y pct.", "十年分位")}>{c("10Y percentile", "十年分位")}</Label>{" "}
              {data.percentile.toFixed(1)}%
            </span>
          </p>
        </>
      )}
    </GlanceCard>
  );
}

/** English names short enough for the card; the macro tab spells them out. */
const MACRO_NAMES: Record<string, string> = {
  cpi: "CPI, YoY",
  unemployment: "Unemployment",
  us10y: "10Y Treasury",
};
const MACRO_IDS = Object.keys(MACRO_NAMES);

/** Three indicators, each with its past year. */
function MacroGlance({ title }: { title: string }) {
  const c = useCopy();
  const locale = c("en-US", "zh-CN");
  const { data, loading, error, refresh } = useCachedResource(
    "/api/market/indicators",
    getEconomicIndicators,
    { ttl: 5 * 60_000, timeout: 30_000 },
  );
  const facts = indicatorFacts(data, MACRO_IDS);
  const year = (id: string) => {
    const item = data?.indicators.find((indicator) => indicator.id === id);
    return item ? macroHistory(item.history, item.frequency, "1Y").map((point) => point.value) : [];
  };
  return (
    <GlanceCard
      tab="macro"
      title={title}
      loading={loading}
      stale={Boolean(error) || facts.some((fact) => fact.stale)}
      onRetry={refresh}
    >
      {facts.length > 0 && (
        <dl className="flex flex-1 flex-col justify-between gap-2">
          {facts.map((fact) => (
            <div
              key={fact.id}
              className="grid grid-cols-[minmax(0,1fr)_4rem_3.25rem] items-center gap-3 max-md:grid-cols-[minmax(0,1fr)_auto] max-md:gap-x-2 max-md:gap-y-0 max-md:text-xs"
            >
              <dt className="min-w-0">
                <span className="block truncate leading-tight">
                  {c(MACRO_NAMES[fact.id], fact.name_zh)}
                </span>
                <span className="figure block truncate text-xs text-muted-foreground max-md:text-[10px]">
                  {indicatorPeriod(fact, fact.period, locale)}
                </span>
              </dt>
              <dd title={c("Past year", "近一年")} className="max-md:order-last max-md:col-span-2">
                <GlanceLine values={year(fact.id)} className="h-8 max-md:h-5" />
              </dd>
              <dd className="figure text-right font-semibold">
                <RollingNumber
                  value={fact.value}
                  text={indicatorValue(fact.value, fact.unit, locale)}
                />
              </dd>
            </div>
          ))}
        </dl>
      )}
    </GlanceCard>
  );
}

/** Odds for the next meeting as three columns, like the facade on the rates tab. */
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
  const odds = fact
    ? [
        { label: c("Cut", "降息"), value: fact.cut },
        { label: c("No change", "维持不变"), short: c("Hold", "不变"), value: fact.unchanged },
        { label: c("Hike", "加息"), value: fact.hike ?? 0 },
      ]
    : [];
  const highest = Math.max(...odds.map((item) => item.value));
  return (
    <GlanceCard
      tab="rates"
      title={title}
      loading={loading}
      stale={Boolean(error) || fact?.stale}
      onRetry={refresh}
    >
      {fact && (
        <>
          <p className="text-xs text-muted-foreground">
            <Label short={c(`${day} meeting`, `${day}会议`)}>
              {c(`Odds for the ${day} meeting`, `${day}会议概率`)}
            </Label>
          </p>
          <dl className="grid flex-1 grid-cols-3 gap-3 text-center max-md:gap-1.5">
            {odds.map(({ label, short = label, value }, i) => (
              <div key={label} className="flex flex-col">
                <dt className="order-last mt-1.5 text-xs text-muted-foreground">
                  <Label short={short}>{label}</Label>
                </dt>
                <dd
                  className={cn(
                    "figure font-semibold max-md:text-xs",
                    value === highest ? "text-lg leading-tight" : "text-muted-foreground",
                  )}
                >
                  <RollingNumber value={value} text={`${value.toFixed(1)}%`} />
                </dd>
                <dd
                  aria-hidden
                  className="relative mt-auto h-14 overflow-hidden max-md:mt-1 max-md:min-h-14 max-md:flex-1 rounded-lg bg-foreground/[0.06]"
                >
                  <span
                    className="data-grow absolute inset-x-0 bottom-0 origin-bottom transition-[height] duration-500 motion-reduce:transition-none"
                    style={{
                      ...revealStep(i * 3),
                      height: `${value}%`,
                      background: markColor(
                        value === highest ? "positive" : "muted",
                        value === highest ? 1 : 0.5,
                      ),
                    }}
                  />
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </GlanceCard>
  );
}

/** The next seven days with a dot per important event, then the next two by name. */
function CalendarGlance({ title }: { title: string }) {
  const c = useCopy();
  const english = c("en", "zh") === "en";
  const { data, loading, error, refresh } = useCachedResource(
    "/api/market/events",
    loadMarketCalendar,
    { ttl: 60_000, maxAge: 5 * 60_000 },
  );
  const ahead = data ? upcomingEvents(data.events, data.today, Infinity) : [];
  const weekday = new Intl.DateTimeFormat(english ? "en-US" : "zh-CN", {
    weekday: "narrow",
    timeZone: "UTC",
  });
  const shortDay = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
  return (
    <GlanceCard
      tab="calendar"
      title={title}
      loading={loading}
      stale={Boolean(error)}
      onRetry={refresh}
    >
      {data && (
        <>
          <ol className="grid grid-cols-7 gap-1 text-center max-md:gap-0">
            {calendarDays(data.today, 0).map((date, day) => {
              const count = ahead.filter((event) => event.event_date === date).length;
              const label = `${shortDay(date)} · ${c(`${count} ${count === 1 ? "event" : "events"}`, `${count} 个事件`)}`;
              return (
                <li
                  key={date}
                  title={label}
                  aria-current={date === data.today ? "date" : undefined}
                  className={cn(
                    "flex flex-col items-center rounded-lg py-1.5",
                    date === data.today && "bg-foreground/[0.08]",
                  )}
                >
                  <span className="sr-only">{label}</span>
                  <span className="text-xs leading-tight text-muted-foreground" aria-hidden>
                    {weekday.format(new Date(`${date}T00:00:00Z`))}
                  </span>
                  <span
                    className={cn(
                      "figure font-semibold leading-snug max-md:text-xs",
                      !count && "text-muted-foreground",
                    )}
                    aria-hidden
                  >
                    {Number(date.slice(8))}
                  </span>
                  <span
                    className="data-pop mt-0.5 flex h-1.5 items-center gap-0.5 max-md:gap-px"
                    style={revealStep(day * 2)}
                    aria-hidden
                  >
                    {Array.from({ length: Math.min(count, 3) }, (_, i) => (
                      <span
                        key={i}
                        className={cn("h-1.5 w-1.5 rounded-full max-md:h-1 max-md:w-1", BULL)}
                      />
                    ))}
                  </span>
                </li>
              );
            })}
          </ol>
          {ahead.length ? (
            <ul className="space-y-1.5">
              {ahead.slice(0, 2).map((event) => {
                const name = c(event.title_en || event.title, event.title);
                return (
                  <li
                    key={event.id}
                    className="flex items-baseline gap-3 max-md:flex-col max-md:gap-0 max-md:text-xs"
                  >
                    <span className="min-w-0 truncate max-md:max-w-full" title={name}>
                      {eventName(name)}
                    </span>
                    <span className="figure ml-auto shrink-0 text-xs text-muted-foreground max-md:ml-0 max-md:text-[10px]">
                      {shortDay(event.event_date)} {eventTime(event, english)}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-muted-foreground">
              {c("No upcoming events.", "近期没有重要事件。")}
            </p>
          )}
        </>
      )}
    </GlanceCard>
  );
}

/** Three questions, each with its odds as one split bar. */
function PredictionsGlance({ title }: { title: string }) {
  const c = useCopy();
  const { data, loading, error, refresh } = useCachedResource(
    "/api/market/polymarket-tech",
    getPolymarketTech,
    { ttl: 60_000, timeout: 60_000 },
  );
  const failed = data?.status === "unavailable" || data?.status === "pending";
  const answer = (label: string) =>
    label === "Yes" ? c("Yes", "是") : label === "No" ? c("No", "否") : label;
  return (
    <GlanceCard
      tab="predictions"
      title={title}
      loading={loading}
      stale={Boolean(error) || data?.status === "stale"}
      onRetry={refresh}
    >
      {!data || failed ? null : data.markets.length ? (
        <ul className="flex flex-1 flex-col justify-between gap-2.5">
          {topMarkets(data.markets, 3).map((market) => {
            const outcome = leadingOutcome(market);
            const symbol = market.symbols[0];
            return (
              <li
                key={market.id}
                className="flex items-center gap-2.5 max-md:items-start max-md:gap-2 max-md:[&:nth-child(3)]:hidden"
              >
                {symbol && (
                  <Link
                    href={marketStockHref(symbol)}
                    aria-label={symbol}
                    className="-m-1.5 shrink-0 rounded-full p-1.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    <CompanyLogo symbol={symbol} customSize={24} />
                  </Link>
                )}
                <div className="min-w-0 flex-1">
                  <p className="mb-1.5 flex items-baseline gap-3 leading-tight max-md:flex-col max-md:gap-1 max-md:text-xs">
                    <span
                      className="line-clamp-2 min-w-0 md:line-clamp-1 md:break-all"
                      title={market.question}
                    >
                      {market.question}
                    </span>
                    <span className="figure ml-auto shrink-0 font-semibold max-md:ml-0">
                      {outcome ? (
                        <>
                          {answer(outcome.label)}{" "}
                          <RollingNumber
                            value={outcome.probability}
                            text={`${outcome.probability.toFixed(1)}%`}
                          />
                        </>
                      ) : (
                        "—"
                      )}
                    </span>
                  </p>
                  <SplitBar
                    parts={market.outcomes.map(({ probability }, i) => [
                      probability ?? 0,
                      i ? "bg-foreground/25" : "bg-[rgb(var(--primary))]",
                    ])}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-muted-foreground">{c("No open markets.", "暂时没有预测事件。")}</p>
      )}
    </GlanceCard>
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
        className="flex snap-x snap-proximity gap-4 max-md:grid max-md:auto-cols-[45%] max-md:grid-flow-col max-md:grid-rows-2 max-md:gap-3 overflow-x-auto overflow-y-hidden overscroll-x-contain scrollbar-hide max-md:-mx-[16px] max-md:scroll-px-[16px] max-md:px-[16px] xl:grid xl:grid-cols-4 focus-visible:outline-none"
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
