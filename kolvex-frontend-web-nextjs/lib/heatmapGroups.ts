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
