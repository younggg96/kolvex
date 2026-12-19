"use client";

import { useEffect, useState } from "react";
import type { MarketStock } from "@/lib/searchStocks";

/**
 * Every listed company matching the query by ticker or name (`/api/market/search`).
 * Shared by the search page and the public valuation calculator.
 */
export function useMarketStockSearch(
  query: string,
  { enabled, delay }: { enabled: boolean; delay: number },
) {
  const [state, setState] = useState<{
    key: string;
    results: MarketStock[];
    failed?: boolean;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const active = enabled && Boolean(query);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetch(`/api/market/search?${new URLSearchParams({ q: query })}`, {
        signal: controller.signal,
        cache: "no-store",
      })
        .then((response): Promise<{ results?: MarketStock[] }> => {
          if (!response.ok) throw new Error("Search unavailable");
          return response.json();
        })
        .then((data) => {
          if (!controller.signal.aborted)
            setState({ key: query, results: Array.isArray(data.results) ? data.results : [] });
        })
        .catch(() => {
          if (!controller.signal.aborted) setState({ key: query, results: [], failed: true });
        });
    }, delay);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [active, query, delay, attempt]);

  const current = active && state?.key === query ? state : null;
  return {
    results: current?.results ?? [],
    pending: active && !current,
    failed: Boolean(current?.failed),
    retry: () => {
      setState(null);
      setAttempt((value) => value + 1);
    },
  };
}
