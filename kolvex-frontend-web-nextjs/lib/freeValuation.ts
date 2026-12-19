/** Public valuation calculator: what a stock is worth at a range of earnings multiples. */
import type { ValuationRow } from "./holdingValuation";
import { perShare } from "./publicDiscovery";

/** Why a stock has no earnings per share to start from. */
export type BasisIssue = "loss" | "fund" | "currency" | "missing";
export interface ValuationBasis {
  price: number | null;
  /** Trailing 12-month earnings per share as field text; empty when there is an issue. */
  eps: string;
  issue: BasisIssue | null;
}

/** Reference points, not recommendations. */
export const PE_STEPS = [10, 15, 20, 25, 30, 40];
export const PEG_STEPS = [0.5, 1, 1.5, 2];

/** The read carries the trailing P/E, so earnings per share is the price divided by it. */
export function stockBasis(row: ValuationRow): ValuationBasis {
  if (row.currency !== "USD") return { price: null, eps: "", issue: "currency" };
  const { price } = row;
  if (row.quote_type !== "EQUITY") return { price, eps: "", issue: "fund" };
  if (row.trailing_pe.status === "loss") return { price, eps: "", issue: "loss" };
  const pe = row.trailing_pe.value;
  if (!price || !pe || pe <= 0) return { price, eps: "", issue: "missing" };
  const eps = price / pe;
  return { price, eps: String(Number(eps.toFixed(eps < 1 ? 4 : 2))), issue: null };
}

export interface PriceStep {
  /** P/E, or PEG when a growth rate is given. */
  multiple: number;
  pe: number;
  value: number;
  /** Percent above (+) or below (−) the current price; null without a price. */
  gap: number | null;
  /** The multiple the current price already implies. */
  current: boolean;
}

/** One multiple priced; null until every input is a positive number. */
export function priceAt(
  eps: string,
  multiple: string,
  price: number | null,
  growth?: string,
): PriceStep | null {
  const result = perShare(eps, multiple, growth);
  if (!result) return null;
  const gap = price ? (result.value / price - 1) * 100 : null;
  return { multiple: Number(multiple), ...result, gap, current: false };
}

/** Every reference multiple, with the current price slotted in by size. */
export function priceLadder(eps: string, price: number | null, growth?: string): PriceStep[] {
  const steps = (growth === undefined ? PE_STEPS : PEG_STEPS).flatMap(
    (multiple) => priceAt(eps, String(multiple), price, growth) ?? [],
  );
  if (!steps.length || !price) return steps;
  const pe = price / Number(eps);
  const multiple = growth === undefined ? pe : pe / Number(growth);
  return [...steps, { multiple, pe, value: price, gap: 0, current: true }].sort(
    (a, b) => a.multiple - b.multiple,
  );
}
