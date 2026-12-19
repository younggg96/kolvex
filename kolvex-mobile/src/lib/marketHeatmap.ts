// The Web's lib/marketHeatmap.ts: contract, layout and labels are verbatim (AST-checked by
// tests/market-heatmap.test.ts). Only the fetch and the colour output are native.
import { signedPercent, signFor } from "./format";
import { apiRequest } from "./http";
import type { Theme } from "./palette";
import { treemap, type Rect } from "./treemap";

const validTicker = (ticker: string) => /^[A-Z][A-Z0-9.-]{0,9}$/.test(ticker);

/** Labels match the other market ranges (`MARKET_RANGES`). */
export const HEATMAP_PERIODS = [
  { key: "1d", en: "1D", zh: "1天" },
  { key: "1w", en: "1W", zh: "1周" },
  { key: "1m", en: "1M", zh: "1月" },
  { key: "3m", en: "3M", zh: "3月" },
  { key: "ytd", en: "YTD", zh: "YTD" },
  { key: "1y", en: "1Y", zh: "1年" },
] as const;
export type HeatmapPeriod = (typeof HEATMAP_PERIODS)[number]["key"];

/** The period in a link or query string; anything unknown is the one-day map. */
export const heatmapPeriod = (value: unknown): HeatmapPeriod =>
  HEATMAP_PERIODS.find(({ key }) => key === value)?.key ?? "1d";

export interface HeatmapStock {
  symbol: string;
  name: string;
  price: number;
  /** Over the map's period. Null without a quote this session or a close at the period's start. */
  change_percent: number | null;
  market_cap: number;
}
export interface HeatmapIndustry {
  key: string;
  sector: string;
  sector_zh: string;
  name: string;
  name_zh: string;
  stocks: HeatmapStock[];
}
export interface MarketHeatmapData {
  source: "Yahoo Finance";
  period: HeatmapPeriod;
  session_date: string;
  /** The close most stocks are measured from; null for 1d, which uses the previous close. */
  start_date: string | null;
  fetched_at: string;
  stale: boolean;
  partial: boolean;
  industries: HeatmapIndustry[];
}

const text = (value: unknown) => typeof value === "string" && value.length > 0;
const isDate = (value: unknown) =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
const positive = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

function isStock(stock: HeatmapStock) {
  return (
    Boolean(stock) &&
    validTicker(stock.symbol) &&
    text(stock.name) &&
    positive(stock.price) &&
    positive(stock.market_cap) &&
    (stock.change_percent === null || Number.isFinite(stock.change_percent))
  );
}

/** `period` must be the one asked for: one period's moves never stand in for another's. */
export function isMarketHeatmap(
  value: unknown,
  period: HeatmapPeriod,
): value is MarketHeatmapData {
  if (!value || typeof value !== "object") return false;
  const data = value as MarketHeatmapData;
  return (
    data.source === "Yahoo Finance" &&
    data.period === period &&
    isDate(data.session_date) &&
    (period === "1d" ? data.start_date === null : isDate(data.start_date)) &&
    Number.isFinite(Date.parse(data.fetched_at)) &&
    typeof data.stale === "boolean" &&
    typeof data.partial === "boolean" &&
    Array.isArray(data.industries) &&
    data.industries.length > 0 &&
    data.industries.every(
      (industry) =>
        Boolean(industry) &&
        [
          industry.key,
          industry.sector,
          industry.sector_zh,
          industry.name,
          industry.name_zh,
        ].every(text) &&
        Array.isArray(industry.stocks) &&
        industry.stocks.length > 0 &&
        industry.stocks.every(isStock),
    )
  );
}

/** The app calls FastAPI directly; the Web reads the same data through /api/market/heatmap. */
export async function fetchMarketHeatmap(
  period: HeatmapPeriod,
  signal: AbortSignal,
): Promise<MarketHeatmapData> {
  const data: unknown = await apiRequest(`/market/heatmap?period=${period}`, {
    signal,
    timeout: HEATMAP_TIMEOUT,
  });
  if (!isMarketHeatmap(data, period))
    throw new Error("Invalid market heatmap response");
  return data;
}

/** A cold backend reads every industry first, so the first answer can take a while. */
export const HEATMAP_TIMEOUT = 60_000;

/**
 * The move at which a tile reaches full colour. Longer spans move further, so each step keeps
 * roughly the strongest tenth of stocks at full colour. It follows the days covered, so YTD
 * reads like a month in January and like a year in December.
 */
export function heatFullPercent({
  start_date,
  session_date,
}: Pick<MarketHeatmapData, "start_date" | "session_date">): number {
  if (start_date === null) return 3;
  const days = (Date.parse(session_date) - Date.parse(start_date)) / 86_400_000;
  return days <= 14 ? 9 : days <= 40 ? 15 : days <= 100 ? 30 : 45;
}

const withAlpha = (hex: string, alpha: number) =>
  `${hex}${Math.round(alpha * 255)
    .toString(16)
    .padStart(2, "0")}`;

/** Tile fill: neutral without a move, then a stronger direction colour up to ±`full`%. */
export function heatColor(
  change: number | null,
  full: number,
  theme: Pick<Theme, "secondary" | "chartUp" | "chartDown" | "heatStrength">,
): string {
  const sign = change === null ? "" : signFor(change, 2);
  if (change === null || !sign) return withAlpha(theme.secondary, 0.25);
  const strength = 0.2 + 0.8 * Math.min(Math.abs(change) / full, 1);
  return withAlpha(
    sign === "+" ? theme.chartUp : theme.chartDown,
    theme.heatStrength * strength,
  );
}

export interface HeatmapTile extends Rect {
  stock: HeatmapStock;
  /** Font sizes in px; null when the text would not fit. */
  symbolSize: number | null;
  changeSize: number | null;
}
export interface HeatmapBox extends Rect {
  industry: HeatmapIndustry;
  /** Height of the name row; 0 when the box is too small or the map is not `named`. */
  header: number;
  tiles: HeatmapTile[];
}

const GAP = 2;
const HEADER = 20;
/** Width of a change in ems of tabular figures; at least "+11.75%", so sizes stay even. */
const changeEms = (stock: HeatmapStock) =>
  Math.max(7, signedPercent(stock.change_percent).length) * 0.64;
const MIN_CHANGE_SIZE = 10;

/** Width of a semibold ticker in ems; W and M are far wider than the other capitals. */
const tickerEms = (symbol: string) =>
  [...symbol].reduce(
    (sum, letter) =>
      sum + (/[MW]/.test(letter) ? 0.95 : /[GOQ]/.test(letter) ? 0.8 : 0.7),
    0,
  );

const inset = (rect: Rect, by: number): Rect => ({
  x: rect.x + by,
  y: rect.y + by,
  w: Math.max(0, rect.w - by * 2),
  h: Math.max(0, rect.h - by * 2),
});

function labels(rect: Rect, stock: HeatmapStock) {
  const width = rect.w - 4;
  const size = Math.floor(
    Math.min(24, width / tickerEms(stock.symbol), (rect.h - 2) * 0.6),
  );
  if (size < 9) return { symbolSize: null, changeSize: null };
  const change = Math.floor(
    Math.min(
      15,
      Math.max(MIN_CHANGE_SIZE, size * 0.75),
      width / changeEms(stock),
    ),
  );
  const symbolSize = Math.min(size, Math.floor((rect.h - 6) / 1.2 - change));
  return change >= MIN_CHANGE_SIZE && symbolSize >= MIN_CHANGE_SIZE
    ? { symbolSize, changeSize: change }
    : { symbolSize: Math.min(size, 16), changeSize: null };
}

/** Square root of market cap, so the mega caps leave room for everyone else. */
const weight = (stock: HeatmapStock) => Math.sqrt(stock.market_cap);

export function heatmapLayout(
  industries: readonly HeatmapIndustry[],
  width: number,
  height: number,
  named = true,
): HeatmapBox[] {
  const groups = industries.map((industry) => ({
    industry,
    value: industry.stocks.reduce((sum, stock) => sum + weight(stock), 0),
  }));
  return treemap(groups, { x: 0, y: 0, w: width, h: height }).map(
    ({ industry, ...rect }) => {
      const box = inset(rect, GAP);
      const header = named && box.h >= 48 && box.w >= 44 ? HEADER : 0;
      const body = { x: box.x, y: box.y + header, w: box.w, h: box.h - header };
      const stocks = industry.stocks.map((stock) => ({
        stock,
        value: weight(stock),
      }));
      return {
        industry,
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
        header,
        tiles: treemap(stocks, body).map(({ stock, x, y, w, h }) => {
          const tile = inset({ x, y, w, h }, 0.5);
          return { stock, ...tile, ...labels(tile, stock) };
        }),
      };
    },
  );
}

/** Tall enough for an average stock to keep a readable tile; phones scroll instead. */
export function heatmapHeight(
  width: number,
  stocks: number,
  focused: boolean,
): number {
  if (focused)
    return Math.round(width < 640 ? width * 1.25 : Math.min(width * 0.55, 640));
  return Math.round(
    Math.min(Math.max((stocks * 900) / width, width * 0.55), width * 4),
  );
}
