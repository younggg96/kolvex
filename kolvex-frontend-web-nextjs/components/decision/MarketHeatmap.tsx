"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { quietTrackClass } from "@/components/ui/card";
import CompanyLogo from "@/components/ui/company-logo";
import { ContentLoading } from "@/components/ui/content-loading";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { useCachedResource } from "@/hooks/useCachedResource";
import { useIsPhone } from "@/hooks/useIsPhone";
import { useVisiblePolling } from "@/hooks/useVisiblePolling";
import { signedPercent } from "@/lib/format";
import {
  averageChange,
  fetchHeatmap,
  heatmapGroup,
  heatmapQuery,
  heatmapView,
  HEATMAP_VIEWS,
  LONGER_PERIOD,
  showsThemeChange,
  themeLayout,
  rankThemes,
  themeRanks,
  type HeatmapView,
} from "@/lib/heatmapGroups";
import {
  heatColor,
  heatFullPercent,
  heatmapHeight,
  heatmapLayout,
  heatmapPeriod,
  HEATMAP_PERIODS,
  type HeatmapBox,
  type HeatmapIndustry,
  type HeatmapPeriod,
  type HeatmapStock,
  type HeatmapTile,
  type MarketHeatmapData,
} from "@/lib/marketHeatmap";
import { markedStocks, type StockMark, type StockMarks } from "@/lib/myStocks";
import { isProductFeatureEnabled } from "@/lib/productFeatures";
import { marketStockHref } from "@/lib/stockLinks";
import { cn } from "@/lib/utils";
import { useDecisionCommand } from "./CommandLayer";
import { MarketInfoButton, MarketRefreshButton, MarketToolbarControls } from "./MarketToolbar";
import { HeldMark, money, useCopy, WatchedMark } from "./shared";
import ThemeOpinions from "./ThemeOpinions";
import ThemeRanking, { ThemeRankingSkeleton } from "./ThemeRanking";
import { useMyStocks } from "./useMyStocks";

const ALL = "all";
/** Legend steps as shares of the full-colour move. */
const LEGEND = [-3, -2, -1, 0, 1, 2, 3].map((step) => step / 3);
const place = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) => ({
  left: x,
  top: y,
  width: w,
  height: h,
});

/** A theme's equal-weighted move beside its name. */
function ThemeChange({ stocks, className }: { stocks: HeatmapStock[]; className?: string }) {
  const change = averageChange(stocks);
  return (
    <span
      className={cn(
        "shrink-0 tabular-nums",
        change !== null && change > 0 && "text-positive",
        change !== null && change < 0 && "text-negative",
        className,
      )}
    >
      {signedPercent(change)}
    </span>
  );
}

/** Outline of a stock the user holds (thick) or watches (dashed), told apart without colour. */
const markOutline: Record<StockMark, string> = {
  held: "border-2 border-foreground",
  watched: "border border-dashed border-foreground",
};

type Active = { tile: HeatmapTile; industry: HeatmapIndustry };

const HeatmapTiles = memo(function HeatmapTiles({
  boxes,
  marks,
  themed,
  full,
  focused,
  returnTo,
  tapOpensIndustry,
  onIndustry,
  onActive,
}: {
  boxes: HeatmapBox[];
  marks: StockMarks;
  /** Boxes are themes: their name row also shows the theme's move. */
  themed: boolean;
  /** The move shown in full colour. */
  full: number;
  focused: boolean;
  returnTo: string;
  tapOpensIndustry: boolean;
  onIndustry: (key: string) => void;
  onActive: (active: Active | null) => void;
}) {
  const c = useCopy();
  return (
    <>
      {boxes.map(({ industry, header, tiles, ...box }) => {
        const name = c(industry.name, industry.name_zh);
        return (
          <div key={industry.key} role="group" aria-label={name}>
            {header > 0 && (
              <button
                type="button"
                onClick={() => onIndustry(industry.key)}
                title={themed ? `${name} ${signedPercent(averageChange(industry.stocks))}` : name}
                className="absolute flex justify-between gap-1.5 rounded-t-md bg-foreground/[0.06] px-1.5 text-left text-xs font-medium leading-5 text-foreground transition-colors hover:bg-foreground/[0.14] focus-visible:bg-foreground/[0.14] focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                style={place({ ...box, h: header })}
              >
                <span className="truncate">{name}</span>
                {themed && showsThemeChange(name, box.w) && (
                  <ThemeChange stocks={industry.stocks} />
                )}
              </button>
            )}
            {tiles.map((tile) => {
              const { stock, symbolSize, changeSize } = tile;
              const percent = signedPercent(stock.change_percent);
              const mark = marks.get(stock.symbol);
              const owned =
                mark &&
                (mark === "held" ? c(", held", "，持有") : c(", on your Watchlist", "，自选"));
              const shared = {
                "aria-label": `${stock.symbol} ${stock.name} ${percent}${owned ?? ""}`,
                className:
                  "absolute flex flex-col items-center justify-center overflow-hidden text-foreground transition-[background-color] duration-500 hover:z-10 hover:outline hover:outline-2 hover:outline-foreground/70 focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary",
                style: { ...place(tile), backgroundColor: heatColor(stock.change_percent, full) },
                children: (
                  <>
                    {symbolSize && (
                      <span
                        className="whitespace-nowrap font-semibold leading-[1.2]"
                        style={{ fontSize: symbolSize }}
                      >
                        {stock.symbol}
                      </span>
                    )}
                    {changeSize && (
                      <span
                        className="whitespace-nowrap tabular-nums leading-[1.2]"
                        style={{ fontSize: changeSize }}
                      >
                        {percent}
                      </span>
                    )}
                    {mark && (
                      <span
                        aria-hidden
                        className={cn("pointer-events-none absolute inset-0", markOutline[mark])}
                      />
                    )}
                  </>
                ),
              };
              // Phone tiles are too small to aim at, so the first tap enlarges the industry.
              if (tapOpensIndustry)
                return (
                  <button
                    key={stock.symbol}
                    type="button"
                    tabIndex={-1}
                    onClick={() => onIndustry(industry.key)}
                    {...shared}
                  />
                );
              return (
                <Link
                  key={stock.symbol}
                  href={marketStockHref(stock.symbol, returnTo)}
                  prefetch={false}
                  // The full map has ~900 stocks: keyboard users step through industries first.
                  tabIndex={focused ? undefined : -1}
                  onPointerEnter={(event) => {
                    if (event.pointerType === "mouse") onActive({ tile, industry });
                  }}
                  onFocus={() => onActive({ tile, industry })}
                  onBlur={() => onActive(null)}
                  {...shared}
                />
              );
            })}
          </div>
        );
      })}
    </>
  );
});

const CARD_WIDTH = 224;
const CARD_HEIGHT = 124;

function StockCard({
  active: { tile, industry },
  mark,
  themed,
  width,
  height,
}: {
  active: Active;
  mark?: StockMark;
  themed: boolean;
  width: number;
  height: number;
}) {
  const c = useCopy();
  const { stock } = tile;
  const right = tile.x + tile.w + 8;
  const left = right + CARD_WIDTH <= width ? right : Math.max(0, tile.x - CARD_WIDTH - 8);
  const change = stock.change_percent;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute z-20 rounded-2xl border border-border bg-card p-3 text-xs text-card-foreground shadow-lg"
      style={{
        left,
        top: Math.max(0, Math.min(tile.y, height - CARD_HEIGHT)),
        width: CARD_WIDTH,
      }}
    >
      <div className="flex items-center gap-2.5">
        <CompanyLogo symbol={stock.symbol} name={stock.name} customSize={36} />
        <div className="min-w-0 flex-1">
          <p className="flex items-baseline justify-between gap-2 text-sm font-semibold">
            <span>
              {stock.symbol}
              {mark && (mark === "held" ? <HeldMark /> : <WatchedMark />)}
            </span>
            <span
              className={cn(
                "tabular-nums",
                change !== null && change > 0 && "text-positive",
                change !== null && change < 0 && "text-negative",
              )}
            >
              {signedPercent(change)}
            </span>
          </p>
          <p className="mt-0.5 truncate text-muted-foreground">{stock.name}</p>
        </div>
      </div>
      <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 [&_dd]:truncate [&_dd]:text-right [&_dd]:tabular-nums [&_dt]:text-muted-foreground">
        <dt>{c("Price", "价格")}</dt>
        <dd>{money(stock.price)}</dd>
        <dt>{c("Market cap", "市值")}</dt>
        <dd>
          {new Intl.NumberFormat(c("en-US", "zh-CN"), {
            style: "currency",
            currency: "USD",
            currencyDisplay: "narrowSymbol",
            notation: "compact",
            maximumFractionDigits: 2,
          }).format(stock.market_cap)}
        </dd>
        <dt>{themed ? c("Theme", "主题") : c("Industry", "行业")}</dt>
        <dd>{c(industry.name, industry.name_zh)}</dd>
      </dl>
    </div>
  );
}

export default function MarketHeatmap({ toolbar }: { toolbar: HTMLElement | null }) {
  const c = useCopy();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const phone = useIsPhone();
  const period = heatmapPeriod(searchParams.get("period"));
  const group = heatmapGroup(searchParams.get("group"));
  const themed = group === "theme";
  const view = heatmapView(group, searchParams.get("view"));
  const { setContext } = useDecisionCommand();
  const { marks, heldFailed, watchedFailed, retry } = useMyStocks();
  const [map, setMap] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<Active | null>(null);
  const { data, error, loading, refreshing, refresh, revalidate } =
    useCachedResource<MarketHeatmapData>(
      `/api/market/heatmap?${heatmapQuery(group, period)}`,
      (signal) => fetchHeatmap(group, period, signal),
      { ttl: 60_000, maxAge: 15 * 60_000, timeout: 60_000 },
    );
  useVisiblePolling(revalidate, 60_000);

  useEffect(() => {
    if (!map) return;
    const measure = () => setWidth(map.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(map);
    return () => observer.disconnect();
  }, [map]);

  const selected = data?.industries.find(({ key }) => key === searchParams.get(group));
  /** The ranking itself; a theme opened from it shows the theme's own map. */
  const listing = view === "ranking" && !selected;
  const longerPeriod = listing ? LONGER_PERIOD[period] : null;
  const longerRange = HEATMAP_PERIODS.find(({ key }) => key === longerPeriod);
  const longer = useCachedResource<MarketHeatmapData>(
    `/api/market/heatmap?${heatmapQuery("theme", longerPeriod ?? period)}`,
    (signal) => fetchHeatmap("theme", longerPeriod ?? period, signal),
    { ttl: 60_000, maxAge: 15 * 60_000, timeout: 60_000, enabled: Boolean(longerPeriod) },
  );
  useVisiblePolling(longer.revalidate, 60_000);
  const shown = useMemo(() => (selected ? [selected] : (data?.industries ?? [])), [data, selected]);
  const total = shown.reduce((sum, industry) => sum + industry.stocks.length, 0);
  const height = width ? heatmapHeight(width, total, Boolean(selected)) : 0;
  // A period that is still loading keeps the map's height, so the page does not jump.
  const [lastHeight, setLastHeight] = useState(0);
  if (data && height && height !== lastHeight) setLastHeight(height);
  const full = data ? heatFullPercent(data) : 0;
  const boxes = useMemo(
    () =>
      themed && !selected
        ? themeLayout(shown, width, height)
        : heatmapLayout(shown, width, height, !selected),
    [shown, width, height, selected, themed],
  );
  useEffect(() => setActive(null), [boxes]);

  const mine = useMemo(
    () =>
      markedStocks(
        shown.flatMap(({ stocks }) => stocks),
        marks,
      ),
    [shown, marks],
  );

  const sectors = useMemo(() => {
    const groups = new Map<string, HeatmapIndustry[]>();
    for (const industry of data?.industries ?? [])
      groups.set(industry.sector, [...(groups.get(industry.sector) ?? []), industry]);
    return [...groups.values()];
  }, [data]);

  const hrefFor = useCallback(
    (key: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (key === ALL) params.delete(group);
      else params.set(group, key);
      return `${pathname}?${params}`;
    },
    [group, pathname, searchParams],
  );
  const selectIndustry = useCallback(
    (key: string) => router.push(hrefFor(key), { scroll: false }),
    [hrefFor, router],
  );
  function selectView(key: HeatmapView) {
    const params = new URLSearchParams(searchParams.toString());
    for (const name of ["group", "industry", "theme", "view"]) params.delete(name);
    if (key !== "industry") params.set("group", "theme");
    if (key === "ranking") params.set("view", key);
    window.history.replaceState(null, "", `${pathname}?${params}`);
  }
  function selectPeriod(key: HeatmapPeriod) {
    const params = new URLSearchParams(searchParams.toString());
    if (key === "1d") params.delete("period");
    else params.set("period", key);
    // A view setting, not a place to go back to; no server round trip, so the switch is instant.
    window.history.replaceState(null, "", `${pathname}?${params}`);
  }

  const longerRanks = longer.data && themeRanks(rankThemes(longer.data.industries));
  const context = data
    ? JSON.stringify({
        workspace: "Markets / Heatmap",
        grouped_by: group,
        period: data.period,
        change_from_close_of: data.start_date ?? "previous session",
        session_date: data.session_date,
        [group]: selected?.name ?? "All",
        ...(listing && {
          ...(longer.data && { longer_period: longer.data.period }),
          themes_by_average_change: rankThemes(data.industries).map(
            ({ theme, change, rising, quoted, best, worst }) => ({
              theme: theme.name,
              average_change_percent: change,
              rising: `${rising}/${quoted}`,
              best: best?.symbol,
              worst: worst?.symbol,
              rank_over_longer_period: longerRanks?.get(theme.key),
            }),
          ),
        }),
        largest_stocks: shown
          .flatMap((industry) =>
            industry.stocks.map((stock) => ({
              symbol: stock.symbol,
              [group]: industry.name,
              change_percent: stock.change_percent,
              market_cap: stock.market_cap,
            })),
          )
          .sort((a, b) => b.market_cap - a.market_cap)
          .slice(0, 60),
      })
    : "";
  useEffect(() => {
    setContext(context);
    return () => setContext("");
  }, [context, setContext]);

  return (
    <section
      className="min-w-0 pt-6 max-md:pt-[16px]"
      aria-labelledby="heatmap-heading"
      aria-busy={loading}
    >
      <h2 id="heatmap-heading" className="sr-only">
        {c("US market heatmap", "美股热力图")}
      </h2>
      <MarketToolbarControls toolbar={toolbar}>
        <SegmentedControl
          size="toolbar"
          label={c("View", "查看方式")}
          value={view}
          onChange={selectView}
          className={cn(quietTrackClass, "shrink-0")}
          itemClassName="max-md:!px-2"
          options={HEATMAP_VIEWS.map(({ key, en, zh }) => ({
            value: key,
            label: c(en, zh),
            ...(key === "ranking" && {
              ariaLabel: c("Theme ranking", "主题排行"),
              title: c("Theme ranking", "主题排行"),
            }),
          }))}
        />
        <SegmentedControl
          size="toolbar"
          label={c("Change period", "涨跌区间")}
          value={period}
          onChange={selectPeriod}
          className={cn(
            quietTrackClass,
            "min-w-0 !shrink flex-nowrap overflow-x-auto scrollbar-hide max-md:order-first max-md:w-full max-md:justify-between",
          )}
          itemClassName="max-md:flex-1 max-md:px-1"
          options={HEATMAP_PERIODS.map(({ key, en, zh }) => ({
            value: key,
            label: c(en, zh),
            ...(key === "ytd" && {
              ariaLabel: c("YTD, year to date", "YTD，今年至今"),
              title: c("Year to date", "今年至今"),
            }),
          }))}
        />
        <Select value={selected?.key ?? ALL} onValueChange={selectIndustry} disabled={!data}>
          <SelectTrigger
            aria-label={themed ? c("Theme", "主题") : c("Industry", "行业")}
            className="h-11 md:!w-52 md:shrink-0 max-md:h-10 max-md:!w-0 max-md:min-w-0 max-md:flex-1"
          >
            <SelectValue />
          </SelectTrigger>
          {/* Opaque: the tiles behind would show through the glass menu. */}
          <SelectContent className="!bg-card !bg-none !backdrop-blur-none">
            <SelectItem value={ALL}>
              {themed ? c("All themes", "全部主题") : c("All industries", "全部行业")}
            </SelectItem>
            {sectors.map((industries) => (
              <SelectGroup key={industries[0].sector}>
                <SelectLabel>{c(industries[0].sector, industries[0].sector_zh)}</SelectLabel>
                {industries.map((industry) => (
                  <SelectItem key={industry.key} value={industry.key}>
                    {c(industry.name, industry.name_zh)}
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
        <div className="flex shrink-0 items-center gap-2">
          <MarketInfoButton
            label={
              listing
                ? c("About the theme ranking", "主题排行说明")
                : c("About the heatmap", "热力图说明")
            }
          >
            <p>
              {themed
                ? c(
                    "US-listed stocks picked by Kolvex for each theme, small caps included. A stock can be in more than one theme. The figure beside a theme is the plain average of its stocks' changes, not weighted by market cap.",
                    "各主题的成分股由 Kolvex 挑选，都在美国三大交易所上市，包括小市值股票；同一只股票可以出现在多个主题里。主题名旁的涨跌幅是成分股的简单平均，不按市值加权。",
                  )
                : c(
                    "US-listed stocks worth at least $10 billion, grouped by Yahoo Finance industry.",
                    "美国三大交易所市值不低于 100 亿美元的股票，按 Yahoo Finance 行业分组。",
                  )}
            </p>
            {listing ? (
              <p>
                {c(
                  "Rising counts the stocks that are up, out of those with a change for the period.",
                  "上涨一栏是上涨只数 / 有涨跌幅的只数。",
                )}
                {longerRange &&
                  c(
                    ` ${longerRange.en} rank is the theme's place over that longer period; ▲5 means it ranks 5 places higher in the current one.`,
                    `近 ${longerRange.zh}名次是主题在这个更长区间里的名次；▲5 表示当前区间的名次比它高 5 位。`,
                  )}
              </p>
            ) : (
              <p>
                {c(
                  "Tile size follows the square root of today's market cap. Colour shows the price change over the chosen period, deepest at the ends of the scale below the map.",
                  "方块大小按当前市值的平方根计算；颜色表示所选区间的涨跌幅，达到图下刻度两端时最深。",
                )}
              </p>
            )}
            <p>
              {c(
                "1D compares with the previous close. Longer periods compare with the last close on or before the same day a week, month, three months or year earlier; YTD with last year's final close. Dividends are not included.",
                "1天与昨收比较；更长区间与一周、一月、三月、一年前同日或之前最近的收盘价比较；YTD 与去年最后一个收盘价比较。均不含分红。",
              )}
            </p>
            {themed && !listing && (
              <p>
                {c(
                  "Theme areas are evened out so small-cap themes stay readable; compare tile sizes within a theme only.",
                  "主题之间的面积差距已压小，方便看清小盘主题；方块大小只适合在同一主题内比较。",
                )}
              </p>
            )}
            {!listing && (
              <p>
                {c(
                  "A grey tile is unchanged, has no quote for this session, or was not trading yet when the period began.",
                  "灰色表示平盘、该交易日没有报价，或区间开始时还没有上市交易。",
                )}
              </p>
            )}
          </MarketInfoButton>
          <MarketRefreshButton
            refreshing={refreshing}
            disabled={loading || refreshing}
            onClick={() => {
              refresh();
              longer.refresh();
            }}
          />
        </div>
      </MarketToolbarControls>
      {data && (Boolean(error) || data.stale || data.partial || longer.data?.partial) && (
        <p role="status" className="mb-3 text-sm text-muted-foreground">
          {error || data.stale
            ? c("Refresh failed. Showing the previous quotes.", "刷新失败，正在显示上次的行情。")
            : c("Some data could not be loaded.", "部分数据暂时无法加载。")}
        </p>
      )}
      {selected && (
        <div className="mb-3 flex min-w-0 items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            className="shrink-0"
            aria-label={
              themed
                ? c("Back to all themes", "返回全部主题")
                : c("Back to all industries", "返回全部行业")
            }
            onClick={() => selectIndustry(ALL)}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
          </Button>
          <h3 className="truncate text-lg font-semibold">{c(selected.name, selected.name_zh)}</h3>
          {themed && <ThemeChange stocks={selected.stocks} className="text-sm font-medium" />}
        </div>
      )}
      {error && !data ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 p-2">
          <p className="text-sm">
            {listing
              ? c("Theme ranking unavailable.", "暂时无法加载主题排行。")
              : c("Heatmap unavailable.", "暂时无法加载热力图。")}
          </p>
          <Button variant="outline" size="sm" onClick={refresh}>
            {c("Retry", "重试")}
          </Button>
        </div>
      ) : !data ? (
        <ContentLoading
          label={
            listing
              ? c("Loading theme ranking", "正在加载主题排行")
              : c("Loading heatmap", "正在加载热力图")
          }
        >
          {listing ? (
            <ThemeRankingSkeleton />
          ) : (
            <Skeleton
              className="h-[40rem] w-full rounded-2xl"
              style={{ height: lastHeight || undefined }}
            />
          )}
        </ContentLoading>
      ) : (
        <>
          {listing ? (
            <ThemeRanking
              data={data}
              longer={
                longerRange
                  ? {
                      label: c(longerRange.en, longerRange.zh),
                      data: longer.data,
                      loading: longer.loading,
                    }
                  : null
              }
              marks={marks}
              hrefFor={hrefFor}
            />
          ) : (
            <div
              ref={setMap}
              // Opaque backing: the page glow behind translucent tiles would change their shade.
              className="relative w-full bg-background"
              style={{ height: height || undefined }}
              onPointerLeave={() => setActive(null)}
            >
              <HeatmapTiles
                boxes={boxes}
                marks={marks}
                themed={themed}
                full={full}
                focused={Boolean(selected)}
                returnTo={`${pathname}?${searchParams}`}
                tapOpensIndustry={phone && !selected}
                onIndustry={selectIndustry}
                onActive={setActive}
              />
              {active && (
                <StockCard
                  active={active}
                  mark={marks.get(active.tile.stock.symbol)}
                  themed={themed}
                  width={width}
                  height={height}
                />
              )}
            </div>
          )}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-muted-foreground">
            <p className="tabular-nums">
              {data.start_date ? (
                <>
                  {c("Close of", "收盘")} <time>{data.start_date}</time> →{" "}
                </>
              ) : (
                <>{c("Session", "交易日")} </>
              )}
              <time>{data.session_date}</time> · Yahoo Finance
            </p>
            {longerRange && Boolean(longer.error) && !longer.data && (
              <p role="alert" className="flex items-center gap-2">
                {c(
                  `${longerRange.en} ranks could not be loaded.`,
                  `近 ${longerRange.zh}名次暂时无法加载。`,
                )}
                <Button variant="text" className="text-xs" onClick={longer.refresh}>
                  {c("Retry", "重试")}
                </Button>
              </p>
            )}
            {(heldFailed || watchedFailed) && (
              <p role="alert" className="flex items-center gap-2">
                {!watchedFailed
                  ? c("Holdings could not be loaded.", "持仓暂时无法加载。")
                  : !heldFailed
                    ? c("Watchlist could not be loaded.", "自选暂时无法加载。")
                    : c("Holdings and Watchlist could not be loaded.", "持仓和自选暂时无法加载。")}
                <Button variant="text" className="text-xs" onClick={retry}>
                  {c("Retry", "重试")}
                </Button>
              </p>
            )}
            {!listing && mine.held.length + mine.watched.length > 0 && (
              <p className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums md:ml-auto">
                {(["held", "watched"] as const).map(
                  (mark) =>
                    mine[mark].length > 0 && (
                      <span key={mark} className="flex items-center gap-1.5">
                        <span aria-hidden className={cn("h-3 w-4", markOutline[mark])} />
                        {mark === "held"
                          ? c(`Held (${mine.held.length})`, `持有 ${mine.held.length} 只`)
                          : c(
                              `Watching (${mine.watched.length})`,
                              `自选 ${mine.watched.length} 只`,
                            )}
                      </span>
                    ),
                )}
              </p>
            )}
            {!listing && (
              <div
                role="img"
                aria-label={c(
                  `Colour scale from −${full}% to +${full}%`,
                  `颜色刻度：−${full}% 到 +${full}%`,
                )}
                className="flex overflow-hidden rounded-md text-foreground"
              >
                {LEGEND.map((share) => share * full).map((value) => (
                  <span
                    key={value}
                    className="flex h-6 w-10 items-center justify-center tabular-nums"
                    style={{ backgroundColor: heatColor(value, full) }}
                  >
                    {signedPercent(value, 0)}
                  </span>
                ))}
              </div>
            )}
          </div>
          {themed && selected && isProductFeatureEnabled("youtubeOpinions") && (
            <ThemeOpinions key={selected.key} theme={selected} />
          )}
        </>
      )}
    </section>
  );
}
