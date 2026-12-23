// The applied / pending ranking from the Web's lib/stockDiscovery.ts: background data can
// propose a new order without moving the rows a reader is looking at. The parity test compares
// sameOrder and reconcileStockObservationRanking with the Web.
import type { DiscoveryBoard } from "./marketDiscovery";

export type RankingSnapshot = { symbols: string[]; board?: DiscoveryBoard };
export type StockObservationRanking = {
  key: string;
  applied: RankingSnapshot;
  pending: RankingSnapshot | null;
};

function sameOrder(left: string[], right: string[]) {
  return (
    left.length === right.length &&
    left.every((symbol, index) => symbol === right[index])
  );
}

/** Background data can propose a new order without replacing the applied rows. */
export function reconcileStockObservationRanking(
  current: StockObservationRanking | null,
  key: string,
  latest: RankingSnapshot,
): StockObservationRanking {
  if (current?.key !== key) return { key, applied: latest, pending: null };

  const { applied, pending } = current;
  if (sameOrder(applied.symbols, latest.symbols)) {
    return pending || applied.board !== latest.board
      ? {
          ...current,
          applied: { ...applied, board: latest.board },
          pending: null,
        }
      : current;
  }
  if (
    pending &&
    sameOrder(pending.symbols, latest.symbols) &&
    pending.board === latest.board
  )
    return current;
  return { ...current, pending: latest };
}
