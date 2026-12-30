/** Pure picks for the Markets overview's glance cards; each tab keeps the full content. */
import { eventOrder, type MarketEvent } from "./marketEvents";
import type { MarketHeatmapData } from "./marketHeatmap";
import type { TechPredictionMarket } from "./polymarketTech";

/** Stocks up, down and unchanged today; ones without a move are not counted. */
export function heatmapCounts(data: Pick<MarketHeatmapData, "industries">) {
  const counts = { up: 0, down: 0, flat: 0 };
  for (const { stocks } of data.industries)
    for (const { change_percent: change } of stocks) {
      if (change === null) continue;
      if (Math.abs(change) < 0.005) counts.flat += 1;
      else if (change > 0) counts.up += 1;
      else counts.down += 1;
    }
  return counts;
}

/** Strongest and weakest of the list, or null unless every one has a move to compare. */
export function extremes<T extends { symbol: string }>(
  items: readonly T[],
  quotes: Record<string, { changePercent: number } | undefined>,
) {
  const moves = items.map((item) => ({ item, change: quotes[item.symbol]?.changePercent }));
  if (!moves.length || !moves.every((move) => Number.isFinite(move.change))) return null;
  const sorted = (moves as { item: T; change: number }[]).sort((a, b) => b.change - a.change);
  return { strongest: sorted[0], weakest: sorted[sorted.length - 1] };
}

/** The next published events, soonest first: the important ones, or any when none is. */
export function upcomingEvents(
  events: readonly MarketEvent[],
  today: string,
  count: number,
  now = Date.now(),
): MarketEvent[] {
  const ahead = events
    .filter(
      (event) =>
        event.status === "published" &&
        event.event_date >= today &&
        (!event.starts_at || Date.parse(event.starts_at) >= now),
    )
    .sort((a, b) => a.event_date.localeCompare(b.event_date) || eventOrder(a) - eventOrder(b));
  const important = ahead.filter((event) => event.importance === "high" || event.is_hot);
  return (important.length ? important : ahead).slice(0, count);
}

/** The outcome priced highest, or null when none has a price. */
export function leadingOutcome({ outcomes }: Pick<TechPredictionMarket, "outcomes">) {
  let best: { label: string; probability: number } | null = null;
  for (const { label, probability } of outcomes)
    if (probability !== null && (!best || probability > best.probability))
      best = { label, probability };
  return best;
}
