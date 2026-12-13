import { apiRequest } from "./http";
import type { MarketStock } from "./searchStocks";

export async function searchMarket(
  query: string,
  signal: AbortSignal,
  delay = 250,
): Promise<MarketStock[]> {
  if (!query) return [];
  // A new query cancels both the debounce and any request in flight.
  await new Promise<void>((resolve, reject) => {
    const cancel = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", cancel);
      resolve();
    }, delay);
    if (signal.aborted) cancel();
    else signal.addEventListener("abort", cancel, { once: true });
  });
  const data = await apiRequest<{ results: MarketStock[] }>(
    `/market/search?q=${encodeURIComponent(query.slice(0, 50))}`,
    { signal, timeout: 8000 },
  );
  if (
    !Array.isArray(data?.results) ||
    !data.results.every(
      (stock) =>
        typeof stock?.symbol === "string" &&
        !!stock.symbol &&
        typeof stock.name === "string",
    )
  )
    throw new Error("服务返回了无效数据，请重试。");
  return data.results;
}
