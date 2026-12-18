"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { Skeleton } from "@/components/ui/skeleton";
import { useCachedResource } from "@/hooks/useCachedResource";
import { useIsPhone } from "@/hooks/useIsPhone";
import { useVisiblePolling } from "@/hooks/useVisiblePolling";
import { signedPercent } from "@/lib/format";
import {
  fetchMarketHeatmap,
  HEAT_FULL_PERCENT,
  heatColor,
  heatmapHeight,
  heatmapLayout,
  type HeatmapBox,
  type HeatmapIndustry,
  type HeatmapTile,
  type MarketHeatmapData,
} from "@/lib/marketHeatmap";
import { marketStockHref } from "@/lib/stockLinks";
import { cn } from "@/lib/utils";
import { useDecisionCommand } from "./CommandLayer";
import { MarketInfoButton, MarketRefreshButton, MarketToolbarControls } from "./MarketToolbar";
import { money, useCopy } from "./shared";

const ALL = "all";
const LEGEND = [-3, -2, -1, 0, 1, 2, 3];
const place = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) => ({
  left: x,
  top: y,
  width: w,
  height: h,
});

type Active = { tile: HeatmapTile; industry: HeatmapIndustry };

const HeatmapTiles = memo(function HeatmapTiles({
  boxes,
  focused,
  returnTo,
  tapOpensIndustry,
  onIndustry,
  onActive,
}: {
  boxes: HeatmapBox[];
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
                title={name}
                className="absolute truncate rounded-t-md bg-foreground/[0.06] px-1.5 text-left text-[11px] font-medium leading-5 text-foreground transition-colors hover:bg-foreground/[0.14] focus-visible:bg-foreground/[0.14] focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                style={place({ ...box, h: header })}
              >
                {name}
              </button>
            )}
            {tiles.map((tile) => {
              const { stock, symbolSize, changeSize } = tile;
              const percent = signedPercent(stock.change_percent);
              const shared = {
                "aria-label": `${stock.symbol} ${stock.name} ${percent}`,
                className:
                  "absolute flex flex-col items-center justify-center overflow-hidden text-foreground hover:z-10 hover:outline hover:outline-2 hover:outline-foreground/70 focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary",
                style: { ...place(tile), backgroundColor: heatColor(stock.change_percent) },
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
  width,
  height,
}: {
  active: Active;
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
            <span>{stock.symbol}</span>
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
        <dt>{c("Industry", "行业")}</dt>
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
  const { setContext } = useDecisionCommand();
  const [map, setMap] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<Active | null>(null);
  const { data, error, loading, refreshing, refresh, revalidate } =
    useCachedResource<MarketHeatmapData>("/api/market/heatmap", fetchMarketHeatmap, {
      ttl: 60_000,
      maxAge: 15 * 60_000,
      timeout: 60_000,
    });
  useVisiblePolling(revalidate, 60_000);

  useEffect(() => {
    if (!map) return;
    const measure = () => setWidth(map.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(map);
    return () => observer.disconnect();
  }, [map]);

  const selected = data?.industries.find(({ key }) => key === searchParams.get("industry"));
  const shown = useMemo(() => (selected ? [selected] : (data?.industries ?? [])), [data, selected]);
  const total = shown.reduce((sum, industry) => sum + industry.stocks.length, 0);
  const height = width ? heatmapHeight(width, total, Boolean(selected)) : 0;
  const boxes = useMemo(
    () => heatmapLayout(shown, width, height, !selected),
    [shown, width, height, selected],
  );
  useEffect(() => setActive(null), [boxes]);

  const sectors = useMemo(() => {
    const groups = new Map<string, HeatmapIndustry[]>();
    for (const industry of data?.industries ?? [])
      groups.set(industry.sector, [...(groups.get(industry.sector) ?? []), industry]);
    return [...groups.values()];
  }, [data]);

  const selectIndustry = useCallback(
    (key: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (key === ALL) params.delete("industry");
      else params.set("industry", key);
      router.push(`${pathname}?${params}`, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const context = data
    ? JSON.stringify({
        workspace: "Markets / Heatmap",
        session_date: data.session_date,
        industry: selected?.name ?? "All",
        largest_stocks: shown
          .flatMap((industry) =>
            industry.stocks.map((stock) => ({
              symbol: stock.symbol,
              industry: industry.name,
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
        <Select value={selected?.key ?? ALL} onValueChange={selectIndustry} disabled={!data}>
          <SelectTrigger
            aria-label={c("Industry", "行业")}
            className="h-11 w-52 max-md:h-10 max-md:min-w-0 max-md:flex-1"
          >
            <SelectValue />
          </SelectTrigger>
          {/* Opaque: the tiles behind would show through the glass menu. */}
          <SelectContent className="!bg-card !bg-none !backdrop-blur-none">
            <SelectItem value={ALL}>{c("All industries", "全部行业")}</SelectItem>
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
          <MarketInfoButton label={c("About the heatmap", "热力图说明")}>
            <p>
              {c(
                "US-listed stocks worth at least $10 billion, grouped by Yahoo Finance industry.",
                "美国三大交易所市值不低于 100 亿美元的股票，按 Yahoo Finance 行业分组。",
              )}
            </p>
            <p>
              {c(
                "Tile size follows the square root of market cap. Colour shows the regular-session change from the previous close, deepest at ±3% or more.",
                "方块大小按市值的平方根计算；颜色表示常规时段相对昨收的涨跌幅，±3% 及以上颜色最深。",
              )}
            </p>
            <p>
              {c(
                "A grey tile is unchanged or has no quote for this session.",
                "灰色表示平盘，或该交易日没有报价。",
              )}
            </p>
          </MarketInfoButton>
          <MarketRefreshButton
            refreshing={refreshing}
            disabled={loading || refreshing}
            onClick={refresh}
          />
        </div>
      </MarketToolbarControls>
      {data && (Boolean(error) || data.stale || data.partial) && (
        <p role="status" className="mb-3 text-sm text-muted-foreground">
          {error || data.stale
            ? c("Refresh failed. Showing the previous quotes.", "刷新失败，正在显示上次的行情。")
            : c("Some industries could not be loaded.", "部分行业暂时无法加载。")}
        </p>
      )}
      {selected && (
        <div className="mb-3 flex min-w-0 items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            className="shrink-0"
            aria-label={c("Back to all industries", "返回全部行业")}
            onClick={() => selectIndustry(ALL)}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
          </Button>
          <h3 className="truncate text-lg font-semibold">{c(selected.name, selected.name_zh)}</h3>
        </div>
      )}
      {error && !data ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 p-2">
          <p className="text-sm">{c("Heatmap unavailable.", "暂时无法加载热力图。")}</p>
          <Button variant="outline" size="sm" onClick={refresh}>
            {c("Retry", "重试")}
          </Button>
        </div>
      ) : !data ? (
        <ContentLoading label={c("Loading heatmap", "正在加载热力图")}>
          <Skeleton className="h-[40rem] w-full rounded-2xl" />
        </ContentLoading>
      ) : (
        <>
          <div
            ref={setMap}
            // Opaque backing: the page glow behind translucent tiles would change their shade.
            className="relative w-full bg-background"
            style={{ height: height || undefined }}
            onPointerLeave={() => setActive(null)}
          >
            <HeatmapTiles
              boxes={boxes}
              focused={Boolean(selected)}
              returnTo={`${pathname}?${searchParams}`}
              tapOpensIndustry={phone && !selected}
              onIndustry={selectIndustry}
              onActive={setActive}
            />
            {active && <StockCard active={active} width={width} height={height} />}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-muted-foreground">
            <p className="tabular-nums">
              {c("Session", "交易日")} <time>{data.session_date}</time> · Yahoo Finance
            </p>
            <div
              role="img"
              aria-label={c(
                `Colour scale from −${HEAT_FULL_PERCENT}% to +${HEAT_FULL_PERCENT}%`,
                `颜色刻度：−${HEAT_FULL_PERCENT}% 到 +${HEAT_FULL_PERCENT}%`,
              )}
              className="flex overflow-hidden rounded-md text-foreground"
            >
              {LEGEND.map((value) => (
                <span
                  key={value}
                  className="flex h-6 w-10 items-center justify-center tabular-nums"
                  style={{ backgroundColor: heatColor(value) }}
                >
                  {signedPercent(value, 0)}
                </span>
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
