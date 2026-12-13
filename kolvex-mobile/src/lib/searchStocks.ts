/** Stock results on the search page: covered stocks merged with the market-wide lookup. */

export type StockResult = { ticker: string; name: string };
export type MarketStock = { symbol: string; name: string };

/** Lower scores list first; null means the stock doesn't match. `query` is lower case. */
export function stockMatchScore({ ticker, name }: StockResult, query: string) {
  const symbol = ticker.toLowerCase();
  const company = name.toLowerCase();
  if (symbol === query) return 0;
  if (symbol.startsWith(query)) return 1;
  if (company.startsWith(query)) return 2;
  if (company.includes(` ${query}`)) return 3;
  return company.includes(query) ? 4 : null;
}

/**
 * Covered stocks (`catalogue`) rank ahead of other listed companies at the same match
 * strength. `typedTicker` is the query when it is shaped like a ticker: it opens directly
 * until the market lookup has answered without it, so a word like "APPLE" doesn't stay on top.
 */
export function rankStockResults({
  catalogue,
  market,
  query,
  typedTicker,
  marketSettled,
  limit,
}: {
  catalogue: StockResult[];
  market: MarketStock[];
  query: string;
  typedTicker: string | null;
  marketSettled: boolean;
  limit: number;
}): StockResult[] {
  if (!query) return [];
  const scored = new Map<string, { stock: StockResult; score: number }>();
  for (const stock of catalogue) {
    const score = stockMatchScore(stock, query);
    if (score !== null) scored.set(stock.ticker, { stock, score });
  }
  for (const { symbol, name } of market) {
    const known = scored.get(symbol);
    if (known) {
      if (known.stock.name === symbol && name)
        known.stock = { ticker: symbol, name };
      continue;
    }
    const stock = { ticker: symbol, name: name || symbol };
    // The lookup also matches names it doesn't spell out (aliases, former names).
    scored.set(symbol, {
      stock,
      score: (stockMatchScore(stock, query) ?? 4) + 0.5,
    });
  }
  const matches = [...scored.values()]
    .sort((a, b) => a.score - b.score)
    .map((match) => match.stock);
  if (typedTicker && !scored.has(typedTicker) && !marketSettled)
    matches.unshift({ ticker: typedTicker, name: typedTicker });
  return matches.slice(0, limit);
}
