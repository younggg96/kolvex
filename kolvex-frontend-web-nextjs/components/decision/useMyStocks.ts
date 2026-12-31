"use client";

import { useCallback, useMemo, useState } from "react";
import { useWatchlist } from "@/hooks/useWatchlist";
import { stockMarks } from "@/lib/myStocks";
import { isProductFeatureEnabled } from "@/lib/productFeatures";
import { useHeldTickers } from "./shared";

/** Held and watched stocks of the signed-in user; no marks and no holdings request without one. */
export function useMyStocks() {
  const [attempt, setAttempt] = useState(0);
  const { watchlist, userId, error, refresh } = useWatchlist();
  const holdings = useHeldTickers(attempt, Boolean(userId) && isProductFeatureEnabled("portfolio"));
  // Both lists are rebuilt on every poll or render; the marks change only with their contents.
  const held = holdings.tickers.join();
  const watched = watchlist.join();
  const marks = useMemo(
    () => stockMarks(held ? held.split(",") : [], watched ? watched.split(",") : []),
    [held, watched],
  );
  const retry = useCallback(() => {
    setAttempt((value) => value + 1);
    void refresh();
  }, [refresh]);
  return {
    marks,
    /** A list that never loaded: its missing marks must not read as "none". */
    heldFailed: Boolean(userId) && holdings.error && !held,
    watchedFailed: Boolean(userId) && Boolean(error) && !watched,
    retry,
  };
}
