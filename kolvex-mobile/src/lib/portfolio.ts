import type { Holdings, Position } from "./contentTypes";
import { withSign } from "./format";
import { OPTION_MULTIPLIER } from "./positionManagement";
export interface PlaidInvestmentTransaction {
  id: string;
  investment_transaction_id?: string;
  account_id?: string;
  account_name?: string | null;
  security_id?: string | null;
  symbol?: string | null;
  name?: string | null;
  type?: string | null;
  subtype?: string | null;
  date?: string | null;
  quantity?: number | null;
  price?: number | null;
  amount?: number | null;
  fees?: number | null;
  currency?: string | null;
}

export interface PlaidTransactionsResponse {
  transactions: PlaidInvestmentTransaction[];
  total: number;
  limit: number;
  offset: number;
  has_more: boolean;
}
export type Account = Holdings["accounts"][number];
export type Point = {
  date: string;
  value: number;
  pnl: number;
  pnl_percent: number;
};
export interface Estimate {
  data: Point[];
  unpriced_symbols: string[];
}

export function money(n: unknown, signed = false, currency = "USD") {
  if (typeof n !== "number" || !Number.isFinite(n)) return "—";
  return withSign(
    n,
    (v) =>
      (currency === "USD" ? "$" : currency + " ") +
      v.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
    { digits: 2, plus: signed },
  );
}
export function percent(n: number | null | undefined) {
  return typeof n === "number" && Number.isFinite(n)
    ? withSign(n, (v) => v.toFixed(2) + "%", { digits: 2, plus: false })
    : "—";
}
export function openPnl(p: Position) {
  const option = p.position_type === "option";
  if (!option && typeof p.open_pnl === "number") return p.open_pnl;
  const cost = p.average_purchase_price;
  if (
    typeof p.price !== "number" ||
    typeof cost !== "number" ||
    typeof p.units !== "number" ||
    !cost
  )
    return null;
  if (option)
    return (Math.abs(p.price) - Math.abs(cost)) * p.units * OPTION_MULTIPLIER;
  return cost > 0 ? (p.price - cost) * p.units : null;
}
/** What one table row shows. Option cost is per contract, and short positions show sizes unsigned. */
export function positionFigures(p: Position) {
  const option = p.position_type === "option";
  const price = typeof p.price === "number" ? p.price : null;
  const average = p.average_purchase_price || null;
  const units = typeof p.units === "number" ? Math.abs(p.units) : null;
  const short = typeof p.units === "number" && p.units < 0;
  const pnl = openPnl(p);
  const gain =
    price === null || average === null
      ? null
      : option
        ? Math.abs(price) - Math.abs(average)
        : price - average;
  return {
    price: price !== null && option ? Math.abs(price) : price,
    cost:
      average !== null && option
        ? Math.abs(average) * OPTION_MULTIPLIER
        : average,
    units,
    value:
      price === null
        ? null
        : option
          ? Math.abs(price) * (units ?? 0) * OPTION_MULTIPLIER
          : (p.market_value ?? null),
    pnl,
    perShare: gain === null ? null : short ? -gain : gain,
    weight:
      price !== null && typeof p.weight_percent === "number"
        ? Math.abs(p.weight_percent)
        : null,
    short,
  };
}
export function totalPnl(positions: Position[]) {
  const values = positions.map(openPnl);
  return !values.length || values.some((v) => v === null)
    ? null
    : values.reduce<number>((a, v) => a + v!, 0);
}
export function periodLabel(date: string, locale: "zh" | "en" = "en") {
  if (!date.includes("T")) return date;
  const d = new Date(date);
  if (!Number.isFinite(+d)) return date;
  return (
    d.toLocaleString(locale === "zh" ? "zh-CN" : "en-US", {
      timeZone: "America/New_York",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }) + " ET"
  );
}

export function exportRows(accounts: Account[]) {
  return accounts.flatMap((account) =>
    (account.portfolio_positions ?? []).map((p) => ({
      account_name: account.account_name,
      brokerage_name: account.brokerage_name,
      symbol: p.symbol,
      security_name: p.security_name,
      position_type: p.position_type,
      units: p.units,
      price: p.price,
      market_value: p.market_value,
      average_purchase_price: p.average_purchase_price,
      open_pnl: openPnl(p),
      weight_percent: p.weight_percent,
      currency: p.currency,
      option_type: p.option_type,
      strike_price: p.strike_price,
      expiration_date: p.expiration_date,
      underlying_symbol: p.underlying_symbol,
    })),
  );
}
export function portfolioCSV(rows: ReturnType<typeof exportRows>) {
  if (!rows.length) return "";
  function cell(value: unknown) {
    const text = String(value ?? "");
    const prefix =
      typeof value === "string" && /^\s*[=+@-]/.test(text) ? "'" : "";
    return '"' + prefix + text.replaceAll('"', '""') + '"';
  }
  return [
    Object.keys(rows[0]).join(","),
    ...rows.map((r) => Object.values(r).map(cell).join(",")),
  ].join("\r\n");
}
// FastAPI's HoldingsResponse exposes cash on each account, not at the top level.
export function totals(accounts: Account[]) {
  const positions = accounts.flatMap((a) => a.portfolio_positions ?? []);
  const complete = positions.every(
    (p) => Number.isFinite(p.units) && Number.isFinite(p.price),
  );
  const cash = accounts.every((a) => Number.isFinite(a.cash_balance))
    ? accounts.reduce((s, a) => s + a.cash_balance!, 0)
    : null;
  const securities = complete
    ? positions.reduce(
        (s, p) =>
          s +
          p.units *
            p.price! *
            (p.position_type === "option" ? OPTION_MULTIPLIER : 1),
        0,
      )
    : null;
  return {
    cash,
    securities,
    net: cash === null || securities === null ? null : cash + securities,
  };
}
