/** How a stock relates to the signed-in user. Held wins when it is also on the Watchlist. */
export type StockMark = "held" | "watched";
export type StockMarks = ReadonlyMap<string, StockMark>;

/** Brokers write share classes as BRK.B, Yahoo as BRK-B. */
export const yahooSymbol = (symbol: string) => symbol.trim().toUpperCase().replace(/\./g, "-");

export function stockMarks(held: readonly string[], watched: readonly string[]): StockMarks {
  return new Map<string, StockMark>([
    ...watched.map((symbol) => [yahooSymbol(symbol), "watched"] as const),
    ...held.map((symbol) => [yahooSymbol(symbol), "held"] as const),
  ]);
}

/** The marked symbols among `stocks`, once each, in their order. */
export function markedStocks(stocks: readonly { symbol: string }[], marks: StockMarks) {
  const having = (mark: StockMark) => [
    ...new Set(
      stocks.filter(({ symbol }) => marks.get(symbol) === mark).map(({ symbol }) => symbol),
    ),
  ];
  return { held: having("held"), watched: having("watched") };
}
