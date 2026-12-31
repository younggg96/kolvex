import {
  fetchMarketHeatmap,
  heatmapLayout,
  isMarketHeatmap,
  type HeatmapBox,
  type HeatmapIndustry,
  type HeatmapPeriod,
  type HeatmapStock,
  type MarketHeatmapData,
} from "./marketHeatmap";
import { yahooSymbol } from "./myStocks";
import { treemap } from "./treemap";

/** How the heatmap groups its stocks. Themes are Web only, so they stay out of `marketHeatmap.ts`. */
export const HEATMAP_GROUPS = [
  { key: "industry", en: "Industry", zh: "行业" },
  { key: "theme", en: "Theme", zh: "主题" },
] as const;
export type HeatmapGroup = (typeof HEATMAP_GROUPS)[number]["key"];

/** The grouping in a link or query string; anything unknown is the industry map. */
export const heatmapGroup = (value: unknown): HeatmapGroup =>
  value === "theme" ? "theme" : "industry";

/** What the heatmap tab shows: a map of either grouping, or the themes ranked by move. */
export const HEATMAP_VIEWS = [
  ...HEATMAP_GROUPS,
  { key: "ranking", en: "Ranking", zh: "排行" },
] as const;
export type HeatmapView = (typeof HEATMAP_VIEWS)[number]["key"];

/** The view in a link; only themes have a ranking. */
export const heatmapView = (group: unknown, view: unknown): HeatmapView =>
  heatmapGroup(group) === "theme" && view === "ranking" ? "ranking" : heatmapGroup(group);

/** Query for one map; the industry map is the API's default. */
export const heatmapQuery = (group: HeatmapGroup, period: HeatmapPeriod) =>
  `period=${period}${group === "theme" ? "&group=theme" : ""}`;

/** A backend that ignores `group` answers with industries, which must not pass as themes. */
export function isHeatmapOf(
  value: unknown,
  group: HeatmapGroup,
  period: HeatmapPeriod,
): value is MarketHeatmapData {
  return (
    isMarketHeatmap(value, period) && ((value as { group?: unknown }).group ?? "industry") === group
  );
}

export async function fetchHeatmap(
  group: HeatmapGroup,
  period: HeatmapPeriod,
  signal: AbortSignal,
): Promise<MarketHeatmapData> {
  if (group === "industry") return fetchMarketHeatmap(period, signal);
  const response = await fetch(`/api/market/heatmap?${heatmapQuery(group, period)}`, {
    signal,
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Market heatmap unavailable");
  const data: unknown = await response.json();
  if (!isHeatmapOf(data, group, period)) throw new Error("Invalid market heatmap response");
  return data;
}

/** Equal-weighted mean move, so one giant does not stand for its theme; null without any move. */
export function averageChange(stocks: readonly HeatmapStock[]): number | null {
  const moves = stocks.flatMap(({ change_percent }) =>
    change_percent === null ? [] : [change_percent],
  );
  return moves.length ? moves.reduce((sum, move) => sum + move, 0) / moves.length : null;
}

export interface RankedTheme {
  theme: HeatmapIndustry;
  /** The theme's `averageChange`. */
  change: number | null;
  rising: number;
  /** Stocks that have a move; `rising` is out of these. */
  quoted: number;
  best: HeatmapStock | null;
  /** Null when a single stock has a move: it is already `best`. */
  worst: HeatmapStock | null;
}

/** Themes from the largest rise to the largest fall; those without any move come last. */
export function rankThemes(themes: readonly HeatmapIndustry[]): RankedTheme[] {
  return themes
    .map((theme) => {
      const stocks = theme.stocks
        .filter((stock) => stock.change_percent !== null)
        .sort((a, b) => b.change_percent! - a.change_percent!);
      return {
        theme,
        change: averageChange(stocks),
        rising: stocks.filter((stock) => stock.change_percent! > 0).length,
        quoted: stocks.length,
        best: stocks[0] ?? null,
        worst: stocks.length > 1 ? stocks[stocks.length - 1] : null,
      };
    })
    .sort((a, b) =>
      a.change === null || b.change === null
        ? Number(a.change === null) - Number(b.change === null)
        : b.change - a.change,
    );
}

/** The longer period a ranking is compared with, to tell a fresh move from a lasting one. */
export const LONGER_PERIOD: Record<HeatmapPeriod, HeatmapPeriod | null> = {
  "1d": "1w",
  "1w": "1m",
  "1m": "3m",
  "3m": "1y",
  ytd: "1y",
  "1y": null,
};

/** Each theme's place in the ranking, by key; a theme without any move has none. */
export const themeRanks = (ranked: readonly RankedTheme[]): ReadonlyMap<string, number> =>
  new Map(
    ranked.flatMap(({ theme, change }, index) =>
      change === null ? [] : [[theme.key, index + 1] as const],
    ),
  );

export interface StockTheme {
  theme: HeatmapIndustry;
  change: number | null;
  rank: number | null;
  /** Themes that have a rank. */
  of: number;
}

/** The themes a stock belongs to, best ranked first. */
export function stockThemes(themes: readonly HeatmapIndustry[], ticker: string): StockTheme[] {
  const symbol = yahooSymbol(ticker);
  const ranked = rankThemes(themes);
  const ranks = themeRanks(ranked);
  return ranked
    .filter(({ theme }) => theme.stocks.some((stock) => stock.symbol === symbol))
    .map(({ theme, change }) => ({
      theme,
      change,
      rank: ranks.get(theme.key) ?? null,
      of: ranks.size,
    }));
}

/** Bars from a shared zero line, as percentages of the track's width. */
export function changeBars(changes: readonly (number | null)[]) {
  const moves = changes.map((change) => change ?? 0);
  const low = Math.min(0, ...moves);
  const span = Math.max(0, ...moves) - low || 1;
  return {
    zero: ((0 - low) / span) * 100,
    bars: moves.map((move) => ({
      left: ((Math.min(0, move) - low) / span) * 100,
      width: (Math.abs(move) / span) * 100,
    })),
  };
}

/**
 * The full theme map. Themes are there to be compared, so their areas are damped: a small-cap
 * theme stays readable next to Big Tech. Inside a theme, tiles keep the usual market-cap sizes.
 */
export function themeLayout(
  themes: readonly HeatmapIndustry[],
  width: number,
  height: number,
): HeatmapBox[] {
  const sized = themes.map((theme) => ({
    theme,
    value: Math.sqrt(theme.stocks.reduce((sum, stock) => sum + Math.sqrt(stock.market_cap), 0)),
  }));
  return treemap(sized, { x: 0, y: 0, w: width, h: height }).flatMap(({ theme, x, y, w, h }) =>
    heatmapLayout([theme], w, h).map((box) => ({
      ...box,
      x: box.x + x,
      y: box.y + y,
      tiles: box.tiles.map((tile) => ({ ...tile, x: tile.x + x, y: tile.y + y })),
    })),
  );
}

/** Whether a theme's name row has room for its move; a wide row shortens the name instead. */
export function showsThemeChange(name: string, width: number): boolean {
  const text = [...name].reduce((sum, letter) => sum + (letter > "\u2e80" ? 12 : 6.8), 0);
  return width >= Math.min(text + 64, 150);
}
