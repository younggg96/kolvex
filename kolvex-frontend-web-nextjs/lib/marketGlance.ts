/** Pure picks for the Markets overview's glance cards; each tab keeps the full content. */
import { eventOrder, type MarketEvent } from "./marketEvents";
import type { HeatmapStock, MarketHeatmapData } from "./marketHeatmap";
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

/** The move the market prices as most likely at the next Fed meeting. */
export function likeliestMove(fed: { cut: number; unchanged: number; hike: number | null }) {
  const moves = [
    { key: "cut" as const, odds: fed.cut },
    { key: "unchanged" as const, odds: fed.unchanged },
    { key: "hike" as const, odds: fed.hike ?? 0 },
  ];
  return moves.reduce((best, move) => (move.odds > best.odds ? move : best));
}

/** The largest companies, biggest first; a second share class (GOOG) does not repeat its company. */
export function largestStocks(
  data: Pick<MarketHeatmapData, "industries">,
  count: number,
): HeatmapStock[] {
  const names = new Set<string>();
  return data.industries
    .flatMap(({ stocks }) => stocks)
    .sort((a, b) => b.market_cap - a.market_cap)
    .filter(({ name }) => !names.has(name) && names.add(name))
    .slice(0, count);
}

/** The list from strongest to weakest, or null unless every one has a move to compare. */
export function rankedMoves<T extends { symbol: string }>(
  items: readonly T[],
  quotes: Record<string, { changePercent: number } | undefined>,
): { item: T; change: number }[] | null {
  const moves = items.map((item) => ({ item, change: quotes[item.symbol]?.changePercent }));
  if (!moves.length || !moves.every((move) => Number.isFinite(move.change))) return null;
  return (moves as { item: T; change: number }[]).sort((a, b) => b.change - a.change);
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

const DATED_NOTE =
  /\s*[（(][^（()）]*(?:\d+月\d+日|\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d)[^（()）]*[)）].*$/;

/** The event's name alone: titles carry their date in brackets, then forecasts and side notes. */
export const eventName = (title: string) => title.replace(DATED_NOTE, "") || title;

/** The first markets, one per event: an event's other dates ask the same question again. */
export function topMarkets(markets: readonly TechPredictionMarket[], count: number) {
  const events = new Set<string>();
  return markets
    .filter(({ event_title: event }) => !events.has(event) && events.add(event))
    .slice(0, count);
}

/** The outcome priced highest, or null when none has a price. */
export function leadingOutcome({ outcomes }: Pick<TechPredictionMarket, "outcomes">) {
  let best: { label: string; probability: number } | null = null;
  for (const { label, probability } of outcomes)
    if (probability !== null && (!best || probability > best.probability))
      best = { label, probability };
  return best;
}
