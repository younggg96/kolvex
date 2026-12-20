/**
 * Valuation table for held stocks: one batch read, sorting and formatting.
 * A copy of the Web's lib/holdingValuation.ts (tests/holding-valuation.test.ts keeps it so);
 * only `loadValuations` differs, because the app calls FastAPI directly.
 */
import { apiRequest } from "./http";

export type ValuationStatus =
  "low" | "fair" | "high" | "loss" | "negative_equity" | "net_cash";
export type MultipleKey =
  | "forward_pe"
  | "price_to_sales"
  | "price_to_book"
  | "ev_to_revenue"
  | "ev_to_ebitda";
export type CompanySize = "small" | "mid" | "large" | "mega";

export interface Multiple {
  /** null when missing or not meaningful; `status` then says why, if known. */
  value: number | null;
  status: ValuationStatus | null;
}

export interface ValuationRow extends Record<
  MultipleKey | "trailing_pe",
  Multiple
> {
  symbol: string;
  name: string | null;
  quote_type: string | null;
  currency: string | null;
  price: number | null;
  change_percent: number | null;
  fifty_day_average: number | null;
  two_hundred_day_average: number | null;
  market_cap: number | null;
  size: CompanySize | null;
  profit_margin: number | null;
}

export interface ValuationResponse {
  as_of: string;
  source: string;
  /** Upper bound of "low" and of "fair" per multiple. */
  thresholds: Record<MultipleKey, [number, number]>;
  stocks: Record<string, ValuationRow>;
  unavailable: string[];
}

export type ValuationSortKey =
  | MultipleKey
  | "symbol"
  | "price"
  | "change"
  | "market_cap"
  | "profit_margin"
  | "trailing_pe"
  | "fifty_day"
  | "two_hundred_day";

/** What a row shows: the live quote where there is one, else the price in the valuation read. */
export interface ValuationLine {
  symbol: string;
  name: string;
  price: number | null;
  changePercent: number | null;
  valuation?: ValuationRow;
}

export const VALUATION_BATCH = 30;
export const VALUATION_SYMBOL = /^[A-Z0-9][A-Z0-9.\-]{0,11}$/;

const record = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

export function isValuationResponse(
  value: unknown,
): value is ValuationResponse {
  return (
    record(value) &&
    typeof value.as_of === "string" &&
    record(value.thresholds) &&
    record(value.stocks) &&
    Object.values(value.stocks).every(
      (row) => record(row) && record(row.forward_pe),
    ) &&
    Array.isArray(value.unavailable)
  );
}

interface HeldAccount {
  portfolio_positions?: {
    symbol: string;
    security_name?: string | null;
    position_type?: string | null;
    units?: number | null;
    price?: number | null;
  }[];
}

/** Held stocks merged across accounts, largest position first. Options are left out. */
export function heldStocks(
  accounts: HeldAccount[],
): { symbol: string; name: string }[] {
  const held = new Map<
    string,
    { symbol: string; name: string; value: number }
  >();
  for (const position of accounts.flatMap(
    (account) => account.portfolio_positions ?? [],
  )) {
    const symbol = position.symbol?.trim().toUpperCase();
    if (!symbol || position.position_type === "option") continue;
    const entry = held.get(symbol) ?? { symbol, name: "", value: 0 };
    entry.name ||= position.security_name ?? "";
    entry.value += Math.abs(
      (Number(position.units) || 0) * (Number(position.price) || 0),
    );
    held.set(symbol, entry);
  }
  return [...held.values()]
    .sort((a, b) => b.value - a.value)
    .map(({ symbol, name }) => ({ symbol, name }));
}

/** Batched so a long list stays inside one request's time limit. Failed symbols are reported. */
export async function loadValuations(
  symbols: readonly string[],
  signal: AbortSignal,
): Promise<ValuationResponse> {
  const valid = symbols.filter((symbol) => VALUATION_SYMBOL.test(symbol));
  const batches: string[][] = [];
  for (let index = 0; index < valid.length; index += VALUATION_BATCH)
    batches.push(valid.slice(index, index + VALUATION_BATCH));
  const results = await Promise.allSettled(
    batches.map(async (batch) => {
      const query = encodeURIComponent(batch.join(","));
      const data: unknown = await apiRequest(
        `/market/valuations?symbols=${query}`,
        {
          signal,
          timeout: 30_000,
        },
      );
      if (!isValuationResponse(data)) throw new Error("Valuations unavailable");
      return data;
    }),
  );
  const loaded = results.flatMap((result) =>
    result.status === "fulfilled" ? [result.value] : [],
  );
  if (!loaded.length) throw new Error("Valuations unavailable");
  const stocks = Object.assign(
    {},
    ...loaded.map((data) => data.stocks),
  ) as Record<string, ValuationRow>;
  return {
    ...loaded[0],
    stocks,
    unavailable: symbols.filter((symbol) => !stocks[symbol]),
  };
}

/** Percent distance of the price from a moving average. */
export function averageGap(
  price: number | null,
  average: number | null | undefined,
) {
  return finite(price) && finite(average) && average > 0
    ? (price / average - 1) * 100
    : null;
}

function sortValue(line: ValuationLine, key: ValuationSortKey): number | null {
  const row = line.valuation;
  switch (key) {
    case "symbol":
      return null;
    case "price":
      return line.price;
    case "change":
      return line.changePercent;
    case "market_cap":
    case "profit_margin":
      return row?.[key] ?? null;
    case "fifty_day":
      return averageGap(line.price, row?.fifty_day_average);
    case "two_hundred_day":
      return averageGap(line.price, row?.two_hundred_day_average);
    default:
      return row?.[key].value ?? null;
  }
}

/** Missing and not-meaningful values stay at the bottom in both directions. */
export function sortValuations(
  lines: ValuationLine[],
  key: ValuationSortKey | null,
  direction: "asc" | "desc",
): ValuationLine[] {
  if (!key) return lines;
  const sign = direction === "asc" ? 1 : -1;
  return [...lines].sort((a, b) => {
    if (key === "symbol") return sign * a.symbol.localeCompare(b.symbol);
    const left = sortValue(a, key);
    const right = sortValue(b, key);
    if (left === null || right === null)
      return Number(left === null) - Number(right === null);
    return sign * (left - right);
  });
}

/** $1.05B, $973.97M: US market notation in both languages. */
export function compactDollars(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: "compact",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}
