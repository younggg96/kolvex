"use client";
import { RailRowsSkeleton } from "@/components/decision/MarketSkeletons";
import { peekClientCache } from "@/lib/clientCache";
import { loadMarketSeries, marketSeriesKey } from "@/lib/marketSeries";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { LayoutGrid, LineChart, List } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useVisiblePolling } from "@/hooks/useVisiblePolling";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { quietCardClass, quietTrackClass } from "@/components/ui/card";
import CompanyLogo from "@/components/ui/company-logo";
import { ListCard, ListRow, ListRows } from "@/components/ui/list-card";
import OpinionStrength from "@/components/youtube/OpinionStrength";
import { Button } from "@/components/ui/button";
import { HeaderLink } from "@/components/ui/header-link";
import { AssetComparison } from "@/components/market-risk/AssetComparison";
import { CtaView } from "@/components/market-risk/CtaView";
import { SentimentView } from "@/components/market-risk/SentimentView";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { type StockQuote } from "@/lib/stockApi";
import { cn } from "@/lib/utils";
import { isProductFeatureEnabled } from "@/lib/productFeatures";
import { MARKET_RANGES, marketRangeBaseline } from "@/lib/marketObservations";
import { useMarketQuotes } from "@/hooks/useMarketQuotes";
import {
  BENCHMARKS,
  MARKET_GROUPS,
  isMarketIndex,
  indexValue,
  type MarketInstrument,
} from "@/lib/marketBenchmarks";
import { marketStockHref } from "@/lib/stockLinks";
import { HeldMark, money, useCopy, useCreatorCatalogue, useHeldTickers } from "./shared";
import ScrubChart, { type ScrubPoint } from "./ScrubChart";
import { useDecisionCommand } from "./CommandLayer";
import MacroIndicators from "./MacroIndicators";
import FedCutChart from "./FedCutChart";
import PolymarketTechMarkets from "./PolymarketTechMarkets";
import MarketEventCalendar from "./MarketEventCalendar";
import MarketHeatmap from "./MarketHeatmap";
import StockObservationList from "./StockObservationList";
import MarketComparison from "./MarketComparison";
import MarketCompareDialog from "./MarketCompareChart";
import FearGreedCard from "./FearGreedCard";
import MarketRiskCard from "./MarketRiskCard";
import KolSentimentCard from "./KolSentimentCard";
import FundHoldingsDialog from "./FundHoldingsDialog";
import { MarketInfoButton } from "./MarketToolbar";
import { signedPercent, withSign } from "@/lib/format";
import { latestChartQuote, sessionLabel } from "@/lib/chart/quote";
import {
  augmentTrendWithQuote,
  currentTradingDay,
  loadStockTrend,
  type TrendPoint,
} from "@/lib/stockTrends";
import { PriceFlash } from "@/components/ui/price-flash";

type MarketGroup = (typeof MARKET_GROUPS)[number];
const OVERVIEW_GROUPS: MarketGroup[] = MARKET_GROUPS.filter((group) => group.key === "indices");
const DOLLAR_GROUPS: MarketGroup[] = MARKET_GROUPS.filter(
  (group) => group.key === "dollar-oil-gold",
);
const BOND_GROUPS: MarketGroup[] = MARKET_GROUPS.filter((group) => group.key === "cross-assets");
const MACRO_GROUPS = [...DOLLAR_GROUPS, ...BOND_GROUPS];
const TREND_GROUPS = MARKET_GROUPS.filter(
  (group) => !OVERVIEW_GROUPS.includes(group) && !MACRO_GROUPS.includes(group),
);
const TREND_QUOTE_SYMBOLS = TREND_GROUPS.flatMap((group) =>
  group.instruments.filter((item) => item.source !== "fred").map((item) => item.symbol),
);
const MACRO_QUOTE_SYMBOLS = MACRO_GROUPS.flatMap((group) =>
  group.instruments.filter((item) => item.source !== "fred").map((item) => item.symbol),
);
/** Index cards also need their tracking ETFs' extended-hours quotes. */
const OVERVIEW_QUOTE_SYMBOLS = BENCHMARKS.flatMap((item) =>
  "extendedProxy" in item ? [item.symbol, item.extendedProxy] : [item.symbol],
);
const RANGES = MARKET_RANGES;
/** Equity ETF groups whose cards open the fund's top holdings. */
const HOLDINGS_GROUPS = new Set<string>(["sectors", "styles"]);
/** Trades nearly around the clock, so each card says when its latest price was made. */
const TIMED_GROUPS = new Set<string>(["dollar-oil-gold"]);
const QUOTE_TIME = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

type MarketView = "card" | "list";
const MARKET_VIEW_KEY = "kolvex:market-view";

type RangeKey = (typeof RANGES)[number]["key"];

function MarketInstrumentCard({
  benchmark,
  quote,
  quoteLoading,
  range,
  attempt,
  onRetry,
  onOpen,
  proxyQuote,
  showTime = false,
}: {
  benchmark: MarketInstrument;
  /** Quote of `benchmark.extendedProxy`, for the ETF's extended-hours change. */
  proxyQuote?: StockQuote;
  /** Label the headline as the latest price, with its own trade time. */
  showTime?: boolean;
  /** When set, the card opens this (e.g. the holdings sheet) instead of navigating. */
  onOpen?: () => void;
  quote?: StockQuote;
  quoteLoading: boolean;
  range: RangeKey;
  attempt: number;
  onRetry: () => void;
}) {
  const c = useCopy();
  const isIndex = isMarketIndex(benchmark.symbol);
  const unit = benchmark.unit ?? (isIndex ? "points" : "usd");
  const note = benchmark.note
    ? c(benchmark.note.en, benchmark.note.zh)
    : unit === "percent"
      ? c("FRED · Yield in %", "FRED · 收益率 %")
      : null;
  const host = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!host.current) return;
    if (!("IntersectionObserver" in window)) {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(host.current);
    return () => observer.disconnect();
  }, []);
  const seriesKey = marketSeriesKey(benchmark.symbol, range);
  const [series, setSeries] = useState<ScrubPoint[]>(
    () => peekClientCache<ScrubPoint[]>(seriesKey) ?? [],
  );
  const [seriesState, setSeriesState] = useState<"loading" | "ready" | "error">(
    (peekClientCache<ScrubPoint[]>(seriesKey)?.length ?? 0) > 1 ? "ready" : "loading",
  );
  const [scrub, setScrub] = useState<ScrubPoint | null>(null);
  const [seriesRevision, setSeriesRevision] = useState(0);
  const refreshSeries = useCallback(() => setSeriesRevision((value) => value + 1), []);
  useVisiblePolling(refreshSeries, 60_000, near && benchmark.source !== "fred" && !benchmark.daily);

  const seriesAttempt = useRef(attempt);
  const previousSeriesKey = useRef(seriesKey);
  useEffect(() => {
    const controller = new AbortController();
    const saved = peekClientCache<ScrubPoint[]>(seriesKey);
    const changed = previousSeriesKey.current !== seriesKey;
    previousSeriesKey.current = seriesKey;
    if (changed || saved?.length) {
      setSeriesState(saved?.length ? "ready" : "loading");
      setSeries(saved ?? []);
    }
    if (changed) setScrub(null);
    if (!near) return () => controller.abort();
    const forceRefresh = seriesAttempt.current !== attempt || seriesRevision > 0;
    seriesAttempt.current = attempt;
    loadMarketSeries(benchmark, range, { force: forceRefresh, signal: controller.signal })
      .then((points) => {
        if (controller.signal.aborted) return;
        setSeries(points);
        setSeriesState(points.length > 1 ? "ready" : "error");
      })
      .catch(() => {
        if (!controller.signal.aborted) setSeriesState("error");
      });
    return () => controller.abort();
  }, [benchmark, range, attempt, near, seriesKey, seriesRevision]);

  // Cash indices have no extended-hours prints: load the tracking ETF's current trading day.
  const proxySymbol = range === "1D" ? benchmark.extendedProxy : undefined;
  const [proxySeries, setProxySeries] = useState<TrendPoint[] | null>(null);
  const proxyAttempt = useRef(attempt);
  useEffect(() => setProxySeries(null), [proxySymbol]);
  useEffect(() => {
    if (!proxySymbol || !near) return;
    const controller = new AbortController();
    const force = seriesRevision > 0 || proxyAttempt.current !== attempt;
    proxyAttempt.current = attempt;
    loadStockTrend(proxySymbol, { period: "1d", interval: "5m" }, controller.signal, force)
      .then((points) => {
        if (!controller.signal.aborted) setProxySeries(points);
      })
      .catch(() => {
        // The index's own regular-session line remains; nothing stands in for missing ETF data.
      });
    return () => controller.abort();
  }, [proxySymbol, near, seriesRevision, attempt]);
  const proxyLive = proxySymbol ? latestChartQuote(proxyQuote) : null;
  const proxyDay = useMemo(
    () => (proxySeries ? currentTradingDay(augmentTrendWithQuote(proxySeries, proxyLive)) : null),
    [proxySeries, proxyLive],
  );
  const indexLast = series.at(-1)?.date;
  const proxyLast = proxyDay?.at(-1);
  // Only once the ETF trades after the index's last calculated value, outside regular hours.
  const proxyActive = Boolean(
    proxyDay &&
    proxyDay.length > 1 &&
    proxyLast?.session &&
    proxyLast.session !== "regular" &&
    indexLast &&
    Date.parse(proxyLast.date) > Date.parse(indexLast),
  );
  const proxySession = proxyActive ? proxyLast!.session! : null;
  const proxyPercent =
    proxyActive && proxyDay
      ? proxyLive && proxyLive.session !== "regular" && proxyLive.changePercent != null
        ? proxyLive.changePercent
        : ((proxyDay.at(-1)!.value - proxyDay[0].value) / proxyDay[0].value) * 100
      : null;

  const live =
    !benchmark.daily && (range === "1D" || range === "1W") ? latestChartQuote(quote) : null;
  const ext = range === "1D" ? live : null;
  const isExtended = Boolean(ext && ext.session !== "regular");

  const value =
    scrub?.value ??
    (benchmark.daily
      ? series.at(-1)?.value
      : isExtended && ext
        ? ext.price
        : (quote?.price ?? series.at(-1)?.value));
  // Only live ticks flash: scrubbing the chart or a closed daily series is not a price change.
  const liveValue = scrub || benchmark.daily ? undefined : value;
  const flashIdentity = `${benchmark.symbol}:${range}`;
  // 1D compares with the prior close; longer ranges compare with the close before the range starts.
  const versusPriorClose = range === "1D" && !benchmark.daily;
  const quoteDelta = versusPriorClose && !scrub && quote;
  const baseline = versusPriorClose
    ? (quote?.previousClose ?? (quote ? quote.price - quote.change : undefined))
    : marketRangeBaseline(series, range);
  const change = quoteDelta
    ? isExtended && ext && ext.change !== undefined
      ? ext.change
      : quote.change
    : value !== undefined && baseline !== undefined
      ? value - baseline
      : undefined;
  const percent = quoteDelta
    ? isExtended && ext && ext.changePercent !== null && ext.changePercent !== undefined
      ? ext.changePercent
      : quote.changePercent
    : change !== undefined && baseline
      ? (change / Math.abs(baseline)) * 100
      : undefined;
  const positive = (change ?? 0) >= 0;
  const pointDate =
    !scrub && !benchmark.daily && (isExtended && ext?.time ? ext.time : quote?.marketTime)
      ? new Date(
          ((isExtended && ext?.time ? ext.time : quote?.marketTime) as number) * 1000,
        ).toISOString()
      : (scrub ?? series[series.length - 1])?.date;
  // Use the trading date supplied by the data, rather than the viewer's local day.
  const date = pointDate?.slice(0, 10);
  const spec = RANGES.find((item) => item.key === range)!;
  // Only a live quote is a latest price; a value taken from the daily series is not.
  const quoteTime = isExtended ? ext?.time : quote?.marketTime;
  const quoteTimeText =
    showTime && quote && quoteTime ? QUOTE_TIME.format(quoteTime * 1000).replace(",", "") : null;

  const valueDisplay = (
    <>
      {value === undefined && (quoteLoading || seriesState === "loading") ? (
        <Skeleton className="h-8 w-28" />
      ) : value === undefined ? (
        "—"
      ) : unit === "percent" ? (
        `${indexValue(value)}%`
      ) : unit === "points" ? (
        indexValue(value)
      ) : (
        money(value)
      )}
    </>
  );
  const changeDisplay = (
    <>
      {change !== undefined && unit === "percent" ? (
        withSign(change, (magnitude) => `${indexValue(magnitude * 100)} bp`)
      ) : change !== undefined && percent !== undefined ? (
        signedPercent(percent)
      ) : quoteLoading || seriesState === "loading" ? (
        <Skeleton className="inline-block h-4 w-32 align-middle" />
      ) : (
        c("Change unavailable", "暂无涨跌数据")
      )}
    </>
  );
  const effectiveSeries = useMemo(() => {
    const withQuote = augmentTrendWithQuote(series, live);
    // A cash index's 16:00 print is its close, not after-hours trading.
    if (isIndex) return withQuote.map(({ date, value }) => ({ date, value }));
    return range === "1D" && !benchmark.daily ? currentTradingDay(withQuote) : withQuote;
  }, [series, live, range, benchmark.daily, isIndex]);
  const proxySessionName = proxySession
    ? sessionLabel(proxySession, c("en", "zh"), proxyLive?.delayMinutes)
    : "";
  const chartDisplay = (
    <>
      {seriesState === "loading" ? (
        <Skeleton className="h-full w-full" />
      ) : seriesState === "error" ? (
        <div
          role="status"
          className="flex h-full flex-col items-center justify-center gap-1 text-xs text-muted-foreground"
        >
          <span>{c("Chart unavailable", "走势暂不可用")}</span>
          <span aria-hidden className="h-7" />
        </div>
      ) : (
        <>
          {proxyActive && proxyDay ? (
            // ETF prices are not index points: no scrubbing into the index headline.
            <ScrubChart
              data={proxyDay}
              positive={(proxyPercent ?? 0) >= 0}
              baseline={proxyDay[0].value}
              height="100%"
              onScrub={() => {}}
              label={c(
                `${proxySymbol} ETF ${proxySessionName} trend, shown while ${benchmark.en} is not calculated`,
                `${proxySymbol} ETF ${proxySessionName}走势，指数非计算时段参考`,
              )}
            />
          ) : (
            <ScrubChart
              data={effectiveSeries}
              positive={positive}
              height="100%"
              onScrub={setScrub}
              label={c(`${benchmark.en} trend, ${spec.en}`, `${benchmark.zh}走势，${spec.zh}`)}
            />
          )}
        </>
      )}
    </>
  );

  return (
    <article
      ref={host}
      className={cn(
        "relative w-60 shrink-0 snap-start max-md:w-[min(44%,13.25rem)] overflow-hidden rounded-3xl border glass-card bg-card-glass transition-colors duration-200 hover:bg-foreground/[0.04] dark:hover:!bg-foreground/[0.08] xl:w-auto xl:min-w-0",
        quietCardClass,
      )}
    >
      <CardTarget
        onOpen={onOpen}
        href={benchmark.sourceUrl ?? marketStockHref(benchmark.symbol)}
        external={Boolean(benchmark.sourceUrl)}
        label={
          onOpen
            ? c(`Show ${benchmark.en} top holdings`, `查看${benchmark.zh}权重股`)
            : c(`Open ${benchmark.en} market details`, `查看${benchmark.zh}行情详情`)
        }
      >
        <div className="flex h-6 min-w-0 items-baseline justify-between gap-x-2 max-md:h-5">
          <h3
            className={cn(
              "min-w-0 truncate text-sm font-medium text-muted-foreground",
              note && "pr-8",
            )}
            title={`${c(benchmark.en, benchmark.zh)} · ${benchmark.symbol}`}
          >
            {c(benchmark.en, benchmark.zh)}
          </h3>
          {/* Dates matter while reading a past point, and for series that publish with a lag. */}
          {(scrub || benchmark.daily) && date && (
            <time dateTime={date} className="figure shrink-0 text-xs text-muted-foreground">
              {`${date.slice(5, 7)}/${date.slice(8, 10)}`}
            </time>
          )}
        </div>
        <div className="figure mt-3 min-h-9 text-[1.75rem] font-semibold leading-9 tracking-tight max-md:mt-2 max-md:min-h-0 max-md:text-2xl">
          <PriceFlash value={liveValue} identity={flashIdentity}>
            {valueDisplay}
          </PriceFlash>
        </div>
        <div className="mt-1 flex min-h-6 min-w-0 flex-wrap items-baseline justify-between gap-x-2">
          <span
            className={cn(
              "figure text-sm font-semibold",
              change === undefined
                ? "text-muted-foreground"
                : positive
                  ? "text-positive"
                  : "text-negative",
            )}
          >
            <PriceFlash value={liveValue} identity={flashIdentity}>
              {changeDisplay}
            </PriceFlash>
          </span>
          {isExtended && ext ? (
            <span
              className="figure text-xs text-muted-foreground"
              title={c(
                `Regular close: ${indexValue(quote?.price ?? 0)} (${signedPercent(quote?.changePercent ?? 0)})`,
                `收盘价: ${indexValue(quote?.price ?? 0)} (${signedPercent(quote?.changePercent ?? 0)})`,
              )}
            >
              {sessionLabel(ext.session, c("en", "zh"), ext.delayMinutes)}
            </span>
          ) : (
            proxyActive &&
            proxyPercent !== null && (
              // The line below is the ETF's, so its name and move stay beside the chart.
              <span
                className="figure text-xs text-muted-foreground"
                title={c(
                  `${benchmark.en} is calculated 09:30–16:00 ET; the line is the ${proxySymbol} ETF's ${proxySessionName.toLowerCase()} trades, versus its last close.`,
                  `${benchmark.zh}只在美东 09:30–16:00 计算；走势为 ${proxySymbol} ETF 的${proxySessionName}成交，较其上一收盘。`,
                )}
              >
                {proxySymbol} {proxySessionName} {signedPercent(proxyPercent)}
              </span>
            )
          )}
        </div>
        {showTime && (
          <p className="figure mt-1 min-h-4 text-xs text-muted-foreground">
            {!scrub && quoteTimeText && (
              <>
                {/* Phone cards are too narrow for the prefix on one line. */}
                <span className="max-md:hidden">{c("Latest · ", "最新价 · ")}</span>
                {c(`${quoteTimeText} ET`, `美东 ${quoteTimeText}`)}
              </>
            )}
          </p>
        )}
        <div className="mt-4 h-16 max-md:mt-3 max-md:h-12" aria-busy={seriesState === "loading"}>
          {chartDisplay}
        </div>
      </CardTarget>
      {note && (
        <div className={cn("absolute right-2", benchmark.daily ? "top-11" : "top-3")}>
          <MarketInfoButton label={c(`About ${benchmark.en}`, `${benchmark.zh}说明`)}>
            <p>{note}</p>
            {benchmark.daily && <p>{c("Daily observations", "日度观测")}</p>}
          </MarketInfoButton>
        </div>
      )}
      {seriesState === "error" && (
        <Button
          size="xs"
          variant="ghost"
          className={cn("absolute bottom-4 left-1/2 -translate-x-1/2 max-md:bottom-3")}
          aria-label={c(`Retry ${benchmark.en} chart`, `重试${benchmark.zh}走势`)}
          onClick={onRetry}
        >
          {c("Retry", "重试")}
        </Button>
      )}
    </article>
  );
}

const CARD_TARGET_CLASS =
  "block h-full cursor-pointer rounded-3xl p-5 text-left focus-visible:outline-none focus-visible:bg-foreground/[0.06] max-md:p-4";

/** The card body either navigates or, for ETFs with holdings, opens a sheet. A div keeps the block layout valid inside. */
function CardTarget({
  onOpen,
  href,
  external,
  label,
  children,
}: {
  onOpen?: () => void;
  href: string;
  external: boolean;
  label: string;
  children: React.ReactNode;
}) {
  if (onOpen)
    return (
      <div
        role="button"
        tabIndex={0}
        aria-haspopup="dialog"
        aria-label={label}
        className={CARD_TARGET_CLASS}
        onClick={onOpen}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " "))
            return;
          event.preventDefault();
          onOpen();
        }}
      >
        {children}
      </div>
    );
  return (
    <Link
      href={href}
      target={external ? "_blank" : undefined}
      rel={external ? "noopener noreferrer" : undefined}
      aria-label={label}
      className={CARD_TARGET_CLASS}
    >
      {children}
    </Link>
  );
}

type MarketRangeControlsProps = {
  range: RangeKey;
  setRange: (range: RangeKey) => void;
  view: MarketView;
  setView: (view: MarketView) => void;
};

/** `inline` sits beside a section title on phones instead of filling its own row. */
function MarketRangeControls({
  range,
  setRange,
  view,
  setView,
  inline = false,
}: MarketRangeControlsProps & { inline?: boolean }) {
  const c = useCopy();
  return (
    <div
      className={cn(
        "flex min-w-0 items-center justify-end gap-2 md:gap-3",
        !inline && "max-md:w-full",
      )}
    >
      {view === "card" ? (
        <SegmentedControl
          label={c("Chart range", "走势区间")}
          value={range}
          onChange={setRange}
          className={cn(
            quietTrackClass,
            "min-w-0 !shrink flex-nowrap overflow-x-auto scrollbar-hide max-md:!max-w-[9.75rem] max-md:!gap-0.5",
            !inline && "max-md:mr-auto",
          )}
          itemClassName="!min-h-9 max-md:!min-h-8 max-md:!px-2.5 max-md:!text-[0.8125rem]"
          options={RANGES.map((item) => ({
            value: item.key,
            label: c(item.en, item.zh),
            ariaLabel:
              item.key === "QTD"
                ? c("QTD, quarter to date", "QTD，本季度至今")
                : item.key === "YTD"
                  ? c("YTD, year to date", "YTD，今年至今")
                  : undefined,
            title:
              item.key === "QTD"
                ? c("Quarter to date", "本季度至今")
                : item.key === "YTD"
                  ? c("Year to date", "今年至今")
                  : undefined,
          }))}
        />
      ) : (
        <p
          className={cn(
            "min-w-0 truncate text-sm text-muted-foreground",
            inline ? "max-md:hidden" : "max-md:mr-auto",
          )}
        >
          {c("Compare all periods", "多区间表现对比")}
        </p>
      )}
      <SegmentedControl
        label={c("Display mode", "显示方式")}
        value={view}
        onChange={setView}
        className={cn(quietTrackClass, "max-md:!gap-0.5")}
        itemClassName="!min-h-9 max-md:!min-h-8 max-md:!w-8 max-md:!px-0"
        options={[
          {
            value: "card",
            label: (
              <>
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden />
                <span className="max-md:sr-only">{c("Cards", "卡片")}</span>
              </>
            ),
          },
          {
            value: "list",
            label: (
              <>
                <List className="h-3.5 w-3.5" aria-hidden />
                <span className="max-md:sr-only">{c("List", "列表")}</span>
              </>
            ),
          },
        ]}
      />
    </div>
  );
}

function MarketCharts({
  groups,
  quotes,
  loading,
  range,
  attempt,
  onRetry,
  view,
  comparable = false,
  sectionControls,
}: {
  comparable?: boolean;
  /** Controls shown beside the first section title. */
  sectionControls?: React.ReactNode;
  groups: readonly (typeof MARKET_GROUPS)[number][];
  view: MarketView;
  quotes: Record<string, StockQuote>;
  loading: boolean;
  range: RangeKey;
  attempt: number;
  onRetry: () => void;
}) {
  const c = useCopy();
  const [comparing, setComparing] = useState<(typeof MARKET_GROUPS)[number] | null>(null);
  const [holdingsOf, setHoldingsOf] = useState<MarketInstrument | null>(null);
  return (
    <section
      aria-label={
        groups.length === 1 ? c(groups[0].en, groups[0].zh) : c("Market trends", "市场走势")
      }
    >
      {view === "list" && (
        <div className="mb-5 md:mb-3 flex min-h-14 max-md:min-h-0 items-center justify-between gap-3">
          <h2 className="min-w-0 truncate text-xl font-semibold tracking-[-0.01em]">
            {c(groups[0].en, groups[0].zh)}
          </h2>
          {sectionControls}
        </div>
      )}
      {view === "list" ? (
        <MarketComparison groups={groups} attempt={attempt} />
      ) : (
        groups.map((group, index) => (
          <section
            key={group.key}
            aria-labelledby={`market-${group.key}-heading`}
            className="[&:not(:first-child)]:mt-12 max-md:[&:not(:first-child)]:mt-10"
          >
            <div
              className={cn(
                "mb-5 md:mb-3 flex min-h-14 max-md:min-h-0 items-center justify-between gap-3",
                // Title, range, view and compare do not fit one phone row.
                comparable && sectionControls && "max-md:flex-wrap",
              )}
            >
              <h2
                id={`market-${group.key}-heading`}
                className={cn(
                  "min-w-0 truncate text-xl font-semibold tracking-[-0.01em] md:mr-auto",
                  comparable && sectionControls && "max-md:w-full",
                )}
              >
                {c(group.en, group.zh)}
              </h2>
              {index === 0 && sectionControls}
              {comparable && (
                <Button
                  variant="outline"
                  size="sm"
                  className="shrink-0 gap-1.5"
                  onClick={() => setComparing(group)}
                >
                  <LineChart className="h-3.5 w-3.5" aria-hidden />
                  {c("Compare", "对比")}
                </Button>
              )}
            </div>
            <div
              role="region"
              aria-label={c(`${group.en}, scroll horizontally`, `${group.zh}，可横向滚动`)}
              tabIndex={0}
              // On phones the strip runs to the screen edge and the next card always peeks in.
              className="flex snap-x snap-proximity gap-4 overflow-x-auto overscroll-x-contain scrollbar-hide max-md:-mx-[16px] max-md:scroll-px-[16px] max-md:px-[16px] xl:grid xl:grid-cols-5 focus-visible:outline-none"
            >
              {group.instruments.map((item) => (
                <MarketInstrumentCard
                  key={item.symbol}
                  benchmark={item}
                  quote={quotes[item.symbol]}
                  quoteLoading={loading}
                  range={range}
                  attempt={attempt}
                  onRetry={onRetry}
                  onOpen={HOLDINGS_GROUPS.has(group.key) ? () => setHoldingsOf(item) : undefined}
                  showTime={TIMED_GROUPS.has(group.key)}
                  proxyQuote={item.extendedProxy ? quotes[item.extendedProxy] : undefined}
                />
              ))}
            </div>
          </section>
        ))
      )}
      {holdingsOf && (
        <FundHoldingsDialog instrument={holdingsOf} onClose={() => setHoldingsOf(null)} />
      )}
      {comparing && (
        <MarketCompareDialog
          instruments={comparing.instruments}
          initialRange={range}
          attempt={attempt}
          title={c(comparing.en, comparing.zh)}
          onClose={() => setComparing(null)}
        />
      )}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground empty:hidden">
        {view === "card" &&
          !loading &&
          groups.some((group) =>
            group.instruments.some((item) => item.source !== "fred" && !quotes[item.symbol]),
          ) && (
            <Button size="xs" variant="ghost" onClick={onRetry}>
              {c("Retry missing quotes", "重试缺失报价")}
            </Button>
          )}
      </div>
    </section>
  );
}

type MarketTabProps = { range: RangeKey; view: MarketView; attempt: number; retry: () => void };

function MarketTrends({ range, view, attempt, retry }: MarketTabProps) {
  const { setContext } = useDecisionCommand();
  const { quotes, loading } = useMarketQuotes(TREND_QUOTE_SYMBOLS, true, attempt);

  const context = JSON.stringify({
    workspace: "Markets / Market trends",
    instruments: TREND_GROUPS.map((group) => ({
      group: group.en,
      symbols: group.instruments.map((item) => item.symbol),
    })),
    range,
    quotes,
  });
  useEffect(() => {
    setContext(context);
    return () => setContext("");
  }, [context, setContext]);

  return (
    <div className="min-w-0 pt-10 max-md:pt-6">
      <MarketCharts
        comparable
        view={view}
        groups={TREND_GROUPS}
        quotes={quotes}
        loading={loading}
        range={range}
        attempt={attempt}
        onRetry={retry}
      />
    </div>
  );
}

/** Government indicators, then the dollar, oil and gold with their comparison, then bonds. */
function MacroTab({
  range,
  view,
  attempt,
  retry,
  toolbar,
  controls,
}: MarketTabProps & { toolbar: HTMLElement | null; controls: React.ReactNode }) {
  const { quotes, loading } = useMarketQuotes(MACRO_QUOTE_SYMBOLS, true, attempt);
  const markets = useMemo(() => ({ range, quotes }), [range, quotes]);
  const shared = { comparable: true, view, quotes, loading, range, attempt, onRetry: retry };
  return (
    <div className="min-w-0 space-y-12 max-md:space-y-10">
      <MacroIndicators toolbar={toolbar} markets={markets} />
      <MarketCharts {...shared} groups={DOLLAR_GROUPS} sectionControls={controls} />
      <AssetComparison />
      <MarketCharts {...shared} groups={BOND_GROUPS} sectionControls={controls} />
    </div>
  );
}

function MarketOverview({
  range,
  view,
  attempt,
  retry,
  sectionControls,
}: MarketTabProps & { sectionControls: React.ReactNode }) {
  const c = useCopy();
  const { setContext } = useDecisionCommand();
  const {
    quotes,
    loading,
    unavailable: failed,
  } = useMarketQuotes(OVERVIEW_QUOTE_SYMBOLS, true, attempt);

  const held = useHeldTickers(attempt);
  const catalogue = useCreatorCatalogue(attempt);
  const consensus = useMemo(
    () => new Map(catalogue.data?.stocks.map((stock) => [stock.ticker, stock]) ?? []),
    [catalogue.data],
  );
  const heldSet = useMemo(() => new Set(held.tickers), [held.tickers]);

  const context = JSON.stringify({
    workspace: "Markets / Market overview",
    benchmarks: BENCHMARKS.map((item) => item.symbol),
    range,
    quotes,
    quotesUnavailable: failed,
  });
  useEffect(() => {
    setContext(context);
    return () => setContext("");
  }, [context, setContext]);

  const shifts = [...(catalogue.data?.changes ?? [])]
    .sort(
      (a, b) =>
        Number(heldSet.has(b.ticker)) - Number(heldSet.has(a.ticker)) ||
        b.current_date.localeCompare(a.current_date),
    )
    .slice(0, 5);
  return (
    <div className="mx-auto grid gap-x-10 gap-y-12 pt-10 max-md:gap-y-10 max-md:pt-6 xl:grid-cols-[minmax(0,1fr)_340px] 2xl:gap-x-14">
      <div className="min-w-0 xl:col-span-2">
        <MarketCharts
          view={view}
          groups={OVERVIEW_GROUPS}
          quotes={quotes}
          loading={loading}
          range={range}
          attempt={attempt}
          onRetry={retry}
          sectionControls={sectionControls}
        />
      </div>
      <div className="min-w-0 space-y-10">
        <StockObservationList
          range={range}
          catalogue={catalogue}
          held={held}
          refreshToken={attempt}
          onRetry={retry}
        />
      </div>

      <aside className="min-w-0 space-y-12 max-md:space-y-10 xl:sticky xl:top-8 xl:self-start">
        <FearGreedCard />
        {isProductFeatureEnabled("marketRisk") && <MarketRiskCard />}
        <KolSentimentCard />
        <section aria-labelledby="market-creator-updates-title" className="min-w-0">
          <header className="mb-3 flex min-h-14 max-md:min-h-0 items-center gap-2">
            <h2 id="market-creator-updates-title" className="text-lg font-semibold">
              {c("Creator updates", "博主新动态")}
            </h2>
            <HeaderLink
              href="/dashboard/youtube-opinions"
              label={c("View all creator opinions", "查看全部观点")}
              className="-mr-2 ml-auto"
            >
              {c("View all", "查看全部")}
            </HeaderLink>
          </header>
          <ListCard className={quietCardClass} aria-busy={catalogue.loading && !catalogue.data}>
            {catalogue.loading && !catalogue.data ? (
              <div role="status" aria-label={c("Loading creator updates", "正在加载博主新动态")}>
                <RailRowsSkeleton rows={5} />
              </div>
            ) : catalogue.error && !catalogue.data ? (
              <div className="px-3 py-6 text-center">
                <p className="text-sm font-medium">
                  {c("Creator updates could not be loaded.", "暂时无法加载博主动态。")}
                </p>
                <Button size="sm" variant="outline" className="mt-4" onClick={retry}>
                  {c("Retry", "重试")}
                </Button>
              </div>
            ) : shifts.length ? (
              <ListRows>
                {shifts.map((shift) => (
                  <ListRow key={shift.ticker} className="pr-0">
                    <Link
                      href={marketStockHref(shift.ticker)}
                      className="grid min-h-12 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-full px-1 text-sm transition-colors duration-150 hover:text-foreground focus-visible:outline-none max-md:px-0"
                      title={c(`${shift.ticker} creator opinions`, `${shift.ticker} 博主观点`)}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="shrink-0" aria-hidden>
                          <CompanyLogo
                            symbol={shift.ticker}
                            size="sm"
                            className="md:max-h-5 md:max-w-5 md:!p-0.5"
                          />
                        </span>
                        <span className="truncate font-medium">
                          {shift.ticker}
                          {heldSet.has(shift.ticker) && <HeldMark />}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-3 whitespace-nowrap text-xs">
                        <OpinionStrength
                          value={consensus.get(shift.ticker)?.avg_score}
                          className="text-xs"
                        />
                        {shift.change == null ? (
                          <span className="text-muted-foreground">
                            {c("First coverage", "首次覆盖")}
                          </span>
                        ) : (
                          <OpinionStrength
                            value={shift.change}
                            change
                            barsOnly
                            className="text-xs"
                          />
                        )}
                      </span>
                    </Link>
                  </ListRow>
                ))}
              </ListRows>
            ) : (
              <div className="px-3 py-6 text-center text-sm text-muted-foreground">
                {c("No creator updates yet.", "暂时没有博主新动态。")}
              </div>
            )}
          </ListCard>
        </section>
      </aside>
    </div>
  );
}

const MARKET_TABS = [
  "overview",
  "heatmap",
  "trends",
  "calendar",
  "macro",
  "sentiment",
  "rates",
  "predictions",
  "cta",
] as const;

/** Tabs that read the experimental market risk API. */
const RISK_TABS = new Set<string>(["sentiment", "cta"]);

export default function Market() {
  const c = useCopy();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // `expectations` held both panels before they became separate tabs; keep old links working.
  const requestedTab =
    searchParams.get("tab") === "expectations" ? "rates" : searchParams.get("tab");
  const riskEnabled = isProductFeatureEnabled("marketRisk");
  const tab =
    MARKET_TABS.find((value) => value === requestedTab && (riskEnabled || !RISK_TABS.has(value))) ??
    "overview";
  const [range, setRange] = useState<RangeKey>("1D");
  const [view, setViewState] = useState<MarketView>("card");
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null);
  const tabList = useRef<HTMLDivElement>(null);
  // Keeps the active tab centred when the list scrolls on narrow screens.
  useEffect(() => {
    const list = tabList.current;
    const active = list?.querySelector<HTMLElement>('[data-state="active"]');
    if (list && active)
      list.scrollLeft = active.offsetLeft - (list.clientWidth - active.offsetWidth) / 2;
  }, [tab]);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(MARKET_VIEW_KEY);
      if (saved === "card" || saved === "list") setViewState(saved);
    } catch {
      /* Keep the default when storage is unavailable. */
    }
  }, []);
  function setView(value: MarketView) {
    setViewState(value);
    try {
      localStorage.setItem(MARKET_VIEW_KEY, value);
    } catch {
      /* The toggle still works without storage. */
    }
  }

  function selectTab(value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value === "overview") params.delete("tab");
    else params.set("tab", value);
    // The focused industry and the period belong to the heatmap only.
    params.delete("industry");
    params.delete("period");
    router.replace(`${pathname}${params.size ? `?${params.toString()}` : ""}`, { scroll: false });
  }

  return (
    <DashboardLayout title={c("Markets", "行情")}>
      <main className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full min-w-0 max-w-[100rem] px-[16px] pb-8 md:pb-10 pt-3 md:px-8 md:pt-8">
          <Tabs value={tab} onValueChange={selectTab} className="min-w-0">
            {/* On phones the row dissolves (`contents`) so the tab bar can stick for the whole page, not just this row. The bar is the page-level nav: larger than in-page tabs, left-aligned, and it scrolls if it overflows. */}
            <div className="flex flex-wrap items-center justify-between gap-3 max-md:contents">
              <TabsList
                ref={tabList}
                variant="pill-solid"
                aria-label={c("Market views", "行情视图")}
                className={cn(
                  quietTrackClass,
                  "max-md:sticky max-md:top-[max(0.75rem,env(safe-area-inset-top))] max-md:z-30 max-md:min-h-12 max-md:gap-1 max-md:self-start max-md:p-1",
                )}
              >
                <TabsTrigger
                  variant="pill"
                  value="overview"
                  className="max-md:!min-h-10 max-md:!px-4 max-md:!text-[0.9375rem]"
                >
                  {c("Market overview", "市场概览")}
                </TabsTrigger>
                <TabsTrigger
                  variant="pill"
                  value="heatmap"
                  className="max-md:!min-h-10 max-md:!px-4 max-md:!text-[0.9375rem]"
                >
                  {c("Heatmap", "热力图")}
                </TabsTrigger>
                <TabsTrigger
                  variant="pill"
                  value="trends"
                  className="max-md:!min-h-10 max-md:!px-4 max-md:!text-[0.9375rem]"
                >
                  {c("Market trends", "市场走势")}
                </TabsTrigger>
                <TabsTrigger
                  variant="pill"
                  value="calendar"
                  className="max-md:!min-h-10 max-md:!px-4 max-md:!text-[0.9375rem]"
                >
                  {c("Event calendar", "事件日历")}
                </TabsTrigger>
                <TabsTrigger
                  variant="pill"
                  value="macro"
                  className="max-md:!min-h-10 max-md:!px-4 max-md:!text-[0.9375rem]"
                >
                  {c("Macro indicators", "宏观指标")}
                </TabsTrigger>
                {riskEnabled && (
                  <TabsTrigger
                    variant="pill"
                    value="sentiment"
                    className="max-md:!min-h-10 max-md:!px-4 max-md:!text-[0.9375rem]"
                  >
                    {c("Sentiment", "市场情绪")}
                  </TabsTrigger>
                )}
                <TabsTrigger
                  variant="pill"
                  value="rates"
                  className="max-md:!min-h-10 max-md:!px-4 max-md:!text-[0.9375rem]"
                >
                  {c("Rate outlook", "利率走势")}
                </TabsTrigger>
                <TabsTrigger
                  variant="pill"
                  value="predictions"
                  className="max-md:!min-h-10 max-md:!px-4 max-md:!text-[0.9375rem]"
                >
                  {c("Prediction markets", "市场预测")}
                </TabsTrigger>
                {riskEnabled && (
                  <TabsTrigger
                    variant="pill"
                    value="cta"
                    className="max-md:!min-h-10 max-md:!px-4 max-md:!text-[0.9375rem]"
                  >
                    {c("CTA model", "CTA 仓位")}
                  </TabsTrigger>
                )}
              </TabsList>
              <div
                ref={setToolbar}
                className={cn(
                  "flex min-w-0 max-w-full items-center justify-end gap-3 max-md:mt-[16px] max-md:w-full max-md:justify-between md:ml-auto",
                  tab === "heatmap" && "max-md:flex-wrap",
                  (tab === "calendar" || tab === "overview" || RISK_TABS.has(tab)) &&
                    "max-md:hidden",
                )}
              >
                {tab === "trends" && (
                  <MarketRangeControls
                    range={range}
                    setRange={setRange}
                    view={view}
                    setView={setView}
                  />
                )}
              </div>
            </div>
            <TabsContent value="overview">
              <MarketOverview
                range={range}
                view={view}
                attempt={attempt}
                retry={retry}
                sectionControls={
                  <MarketRangeControls
                    inline
                    range={range}
                    setRange={setRange}
                    view={view}
                    setView={setView}
                  />
                }
              />
            </TabsContent>
            <TabsContent value="heatmap">
              <MarketHeatmap toolbar={toolbar} />
            </TabsContent>
            <TabsContent value="trends">
              <MarketTrends range={range} view={view} attempt={attempt} retry={retry} />
            </TabsContent>
            <TabsContent value="calendar">
              <MarketEventCalendar toolbar={toolbar} />
            </TabsContent>
            <TabsContent value="macro">
              <MacroTab
                range={range}
                view={view}
                attempt={attempt}
                retry={retry}
                toolbar={toolbar}
                controls={
                  <MarketRangeControls
                    inline
                    range={range}
                    setRange={setRange}
                    view={view}
                    setView={setView}
                  />
                }
              />
            </TabsContent>
            {riskEnabled && (
              <TabsContent value="sentiment" className="pt-10 max-md:pt-6">
                <SentimentView />
              </TabsContent>
            )}
            <TabsContent value="rates">
              <FedCutChart toolbar={toolbar} />
            </TabsContent>
            <TabsContent value="predictions">
              <PolymarketTechMarkets toolbar={toolbar} />
            </TabsContent>
            {riskEnabled && (
              <TabsContent value="cta" className="pt-10 max-md:pt-6">
                <CtaView />
              </TabsContent>
            )}
          </Tabs>
        </div>
      </main>
    </DashboardLayout>
  );
}
