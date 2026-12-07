// The Web's hooks/useStockOutcomes.ts: how the stock moved after each stored opinion on one
// ticker. One request per page, separate from the opinions, so slow or failed prices never
// hold the opinions back. A null ticker (a list that mixes stocks) shows no outcome.
import { apiRequest } from "./http";
import type { OpinionOutcome, OpinionOutcomes } from "./opinionOutcome";
import { useResource } from "./useResource";

export type OutcomeProps = {
  outcome?: OpinionOutcome | "unavailable";
  outcomeHorizons?: number[];
  outcomeBenchmark?: string;
};

export function useStockOutcomes(ticker: string | null | undefined) {
  const symbol = ticker?.trim().toUpperCase() || "";
  const resource = useResource(
    `stock-outcomes:${symbol}`,
    (signal) =>
      symbol
        ? apiRequest<OpinionOutcomes>(
            `/youtube-opinions/stocks/${encodeURIComponent(symbol)}/outcomes`,
            { signal, timeout: 30_000 },
          )
        : Promise.resolve(null),
    30_000,
    { cache: true },
  );
  const failed = Boolean(resource.error) && !resource.data;
  // Not matched on `ticker`: the API spells it the Yahoo way (BRK.B -> BRK-B). Opinion ids are
  // unique, so a previous stock's response can never label this stock's cards.
  const data = symbol ? resource.data : undefined;
  /** Props for `OpinionCard`; empty when the list is not about one stock. */
  return (opinionId: string): OutcomeProps => {
    if (!symbol) return {};
    return {
      outcome: failed ? "unavailable" : data?.outcomes[opinionId],
      outcomeHorizons: data?.horizons,
      outcomeBenchmark: data?.benchmark,
    };
  };
}
