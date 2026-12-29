/** Stocks most Xiaohongshu authors were bullish on, over the seven days up to a digest date. */

export interface XhsStockSource {
  note_id: string;
  title: string;
  url: string;
  author_nickname: string | null;
  published_on: string;
}

export interface XhsStock {
  rank: number;
  ticker: string;
  /** Distinct authors, each counted once by their latest view. */
  bullish: number;
  bearish: number;
  sources: XhsStockSource[];
}

export interface XhsStocks {
  from: string;
  to: string;
  posts: number;
  stocks: XhsStock[];
}

export const xhsStocksPath = (date: string) => `/api/xhs-sentiment/stocks/${date}`;

export function readXhsStocks(date: string) {
  return async (signal: AbortSignal): Promise<XhsStocks> => {
    const response = await fetch(xhsStocksPath(date), { signal, cache: "no-store" });
    if (!response.ok) throw new Error("Xiaohongshu stocks unavailable");
    return response.json();
  };
}
