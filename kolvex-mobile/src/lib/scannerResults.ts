import { signedPercent } from "./format";
import type { ScannerCandidate } from "./tradeOs";
export type SortKey = "rs" | "symbol" | "status" | "pullback";
type Sort = { key: SortKey; dir: "asc" | "desc" };

/** Default: strongest vs SPY first, the order the scan ranks by. */
export const DEFAULT_SORT: Sort = { key: "rs", dir: "desc" };
/** Most actionable first when sorting by status. */
const STATUS_RANK: Record<string, number> = {
  SIGNAL_CONFIRMED: 0,
  ENTRY_PENDING: 1,
  TRIGGERED: 2,
  PULLBACK_ACTIVE: 3,
  TREND_VALID: 4,
  BLOCKED: 5,
};
const number = (value?: string | null) => {
  const parsed = value == null ? NaN : parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
};

export const SIGNALS = new Set(["SIGNAL_CONFIRMED", "ENTRY_PENDING"]);
const WATCH = new Set([
  "SIGNAL_CONFIRMED",
  "ENTRY_PENDING",
  "BLOCKED",
  "PULLBACK_ACTIVE",
  "TREND_VALID",
  "TRIGGERED",
]);

export function nextSort(current: Sort, key: SortKey): Sort {
  return current.key === key
    ? { key, dir: current.dir === "asc" ? "desc" : "asc" }
    : { key, dir: key === "symbol" || key === "status" ? "asc" : "desc" };
}
export function pullbackLabel(row: ScannerCandidate, dayUnit: string) {
  const depth = number(row.pullback_depth_pct);
  if (depth === null) return "—";
  return (
    depth.toFixed(1) +
    "%" +
    (row.pullback_days ? " · " + row.pullback_days + dayUnit : "")
  );
}
export function relativeStrength(row: ScannerCandidate) {
  return signedPercent(number(row.rs20_pct));
}
export function scannerResults(
  all: ScannerCandidate[],
  source: string,
  filter: string,
  query: string,
  sort: Sort,
) {
  const sourced = all.filter(
    (r) =>
      source === "all" ||
      (source === "stocks"
        ? !r.sources?.includes("etf")
        : r.sources?.includes(source)),
  );
  const counts = {
    signals: sourced.filter((r) => SIGNALS.has(r.status)).length,
    watch: sourced.filter((r) => WATCH.has(r.status)).length,
    all: sourced.length,
  };
  const term = query.trim().toUpperCase();
  const filtered = sourced.filter(
    (r) =>
      (filter === "signals"
        ? SIGNALS.has(r.status)
        : filter === "watch"
          ? WATCH.has(r.status)
          : true) &&
      (!term || r.symbol.toUpperCase().includes(term)),
  );
  const sign = sort.dir === "asc" ? 1 : -1;
  const value = (r: ScannerCandidate): number | string | null =>
    sort.key === "symbol"
      ? r.symbol
      : sort.key === "status"
        ? (STATUS_RANK[r.status] ?? 9)
        : sort.key === "rs"
          ? number(r.rs20_pct)
          : number(r.pullback_depth_pct);
  const rows = filtered.sort((a, b) => {
    const left = value(a);
    const right = value(b);
    // Missing values always sink, whichever way the column is sorted.
    if (left === null || right === null)
      return left === null ? (right === null ? 0 : 1) : -1;
    if (typeof left === "string" || typeof right === "string")
      return String(left).localeCompare(String(right)) * sign;
    return (left - right) * sign;
  });
  return { counts, rows };
}

// Keep the full Web explanations visible on touch screens without hover.
const reasons = new Map<string, string>([
  ["MARKET_RISK_OFF", "市场处于防守状态，禁止新开多仓。"],
  ["STALE_MARKET_DATA", "行情数据缺失或过期，暂停新开仓。"],
  ["DRAWDOWN_LIMIT", "账户回撤超过限制。"],
  ["WEEKLY_LOSS_LIMIT", "本周已亏损 2% 以上，下周前不再开新仓。"],
  ["MONTHLY_LOSS_LIMIT", "本月已亏损 5% 以上，下月前不再开新仓。"],
  ["CONSECUTIVE_LOSSES", "已连续亏损 3 笔，复盘后才能继续开仓。"],
  ["SINGLE_POSITION_LIMIT", "股数超过单笔风险或 10% 单股仓位上限。"],
  ["SECTOR_EXPOSURE_LIMIT", "该行业合计仓位会超过账户 20%。"],
  ["TOTAL_OPEN_RISK_LIMIT", "合计止损风险或持仓数量已达当前市场状态的上限。"],
  ["INSUFFICIENT_CASH", "可用现金不足以买入该数量。"],
  ["INVALID_STOP", "止损必须在入场价下方 2.5%–10% 之间。"],
  ["EARNINGS_BLACKOUT", "未来 5 个交易日内有财报。"],
  ["EVENT_DATA_UNAVAILABLE", "无法确认下一次财报日期，不按无风险处理。"],
  ["DUPLICATE_POSITION", "该股票已有持仓或待执行计划。"],
  ["LEVERAGED_PRODUCT", "杠杆或反向产品，不交易。"],
  ["DAILY_LOSS_LIMIT", "已触及单日亏损上限。"],
  ["INSUFFICIENT_DATA", "历史行情不足 200 个交易日。"],
  ["LIQUIDITY_FILTER", "股价低于 $10 或日均成交额低于 2000 万美元。"],
  ["TREND_FILTER", "趋势不合格（需 EMA20 > SMA50 > SMA200 且收盘 > SMA50）。"],
  ["RS_DATA_UNAVAILABLE", "缺少 SPY 数据，无法计算相对强度。"],
  ["RS20_NOT_POSITIVE", "近 20 日弱于 SPY。"],
  ["DATA_FETCH_FAILED", "行情数据加载失败。"],
  ["CLOSE_BELOW_SMA50", "回调期间收盘跌破 SMA50。"],
  ["PULLBACK_TOO_DEEP", "回调深度超过 10%。"],
  ["PULLBACK_WINDOW_PASSED", "高点后 10 天内未出现确认 K 线。"],
  ["ENTRY_WINDOW_PASSED", "信号后 2 个交易日内未触发入场。"],
  ["GAP_ABOVE_ENTRY", "开盘跳空超过入场价 0.5R，放弃。"],
  ["STOP_TOUCHED_BEFORE_ENTRY", "触发前先触及止损。"],
  ["STOP_AND_ENTRY_SAME_BAR", "同一天触及入场和止损，按不利情况处理。"],
  ["INSUFFICIENT_INDICATOR_HISTORY", "指标所需历史不足。"],
  ["MAX_POSITIONS", "持仓数已满。"],
  ["INVALID_STOP_AFTER_GAP", "跳空后止损距离不在 2.5%–10% 之间。"],
  ["SIZE_BELOW_ONE_SHARE", "各项上限下连 1 股都买不了。"],
  ["NOT_TRIGGERED", "未触发入场。"],
  ["ENTRY_TRIGGERED", "价格已触及入场价。"],
]);
export function scannerReason(code?: string | null) {
  return code ? (reasons.get(code) ?? code) : null;
}

export function stopDistance(row: ScannerCandidate) {
  const distance = number(row.stop_distance_pct);
  if (distance === null || number(row.suggested_stop) === null) return "";
  return " (" + signedPercent(-Math.abs(distance), 1) + ")";
}
