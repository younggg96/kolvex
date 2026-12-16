// The Web's "search this list" rule (lib/stockDiscovery.ts selectObservationSymbols):
// a ticker, with or without "$", or any part of one of the stock's known names.
export const searchTerm = (value: string) =>
  value.trim().replace(/^\$/, "").toLocaleLowerCase();

export function matchesStock(
  value: string,
  symbol: string,
  ...names: (string | null | undefined)[]
) {
  const term = searchTerm(value);
  return (
    !term ||
    [symbol, ...names].some((name) => name?.toLocaleLowerCase().includes(term))
  );
}
