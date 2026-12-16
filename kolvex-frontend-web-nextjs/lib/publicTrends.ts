import type { YouTubeStockSummary } from "./youtubeOpinionsApi";
import { validTicker } from "./publicRoutes";

export function stockLabel(ticker: string, name?: string | null) {
  const company = name?.trim();
  return company && company.toUpperCase() !== ticker ? `${company} (${ticker})` : ticker;
}

export function publicTrends(stocks: YouTubeStockSummary[]) {
  const valid = stocks.filter((s) => validTicker(s.ticker) && s.total_opinions > 0);
  const heat = valid
    .flatMap(({ ticker, discussion_heat: h }) =>
      h &&
      Number.isSafeInteger(h.recent) &&
      h.recent > 0 &&
      Number.isSafeInteger(h.previous) &&
      h.previous >= 0
        ? [{ ticker, ...h }]
        : [],
    )
    .sort((a, b) => b.recent - a.recent || a.ticker.localeCompare(b.ticker))
    .slice(0, 5);
  const views = valid.flatMap(({ ticker, creator_distribution: d }) => {
    if (
      !d ||
      d.total < 3 ||
      ![d.bullish, d.bearish, d.neutral].every((n) => Number.isSafeInteger(n) && n >= 0) ||
      d.total !== d.bullish + d.bearish + d.neutral
    )
      return [];
    return [
      {
        ticker,
        ...d,
        majority: Math.max(d.bullish, d.bearish) / d.total,
        minority: Math.min(d.bullish, d.bearish) / d.total,
      },
    ];
  });
  const consensus = views
    .filter((v) => v.majority > 0.5)
    .sort(
      (a, b) => b.majority - a.majority || b.total - a.total || a.ticker.localeCompare(b.ticker),
    )
    .slice(0, 5);
  const split = views
    .filter((v) => v.minority > 0)
    .sort(
      (a, b) => b.minority - a.minority || b.total - a.total || a.ticker.localeCompare(b.ticker),
    )
    .slice(0, 5);
  return { heat, consensus, split };
}
