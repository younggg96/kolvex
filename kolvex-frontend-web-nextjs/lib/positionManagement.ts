/**
 * 仓位管理：把持仓和券商现金换算成「仓位」，并对照用户自己设的目标给出差额。
 * 纯函数，不读接口、不碰存储；只做算术，不给买卖建议。
 */

export const OPTION_MULTIPLIER = 100;
export const PLAN_STORAGE_PREFIX = "kolvex:position-plan:";

export interface PlanPosition {
  symbol: string;
  underlying_symbol?: string | null;
  position_type?: string | null;
  units?: unknown;
  price?: unknown;
  is_hidden?: boolean;
}

export interface PlanAccount {
  portfolio_positions?: PlanPosition[];
  cash_balance?: unknown;
}

export interface PositionPlan {
  /** 目标股票仓位：证券市值占净资产的百分比（可以超过 100 表示融资）。 */
  targetExposurePct: number | null;
  /** 单只股票占净资产的上限百分比。 */
  maxPositionPct: number | null;
  /** 每只股票的目标占比（占净资产的百分比）。 */
  targets: Record<string, number>;
}

export const EMPTY_PLAN: PositionPlan = {
  targetExposurePct: null,
  maxPositionPct: null,
  targets: {},
};

export interface ExposureSummary {
  /** 净资产 = 证券市值 + 现金（现金为负即融资欠款）。 */
  netValue: number;
  longValue: number;
  /** 空头市值，按正数记。 */
  shortValue: number;
  /** 证券净市值 = 多头 − 空头。 */
  securitiesValue: number;
  cash: number;
  /** 证券净市值 / 净资产；净资产不为正时为 null。 */
  exposurePct: number | null;
  /** 现金 / 净资产；净资产不为正时为 null。 */
  cashPct: number | null;
  /** 证券净市值 / 净资产 > 100 时为融资。 */
  usesMargin: boolean;
}

export interface PositionRow {
  symbol: string;
  value: number;
  /** 正股价格，用于把差额换算成股数；只有期权时为 null。 */
  price: number | null;
  shares: number;
  hasOptions: boolean;
  weightPct: number | null;
  targetPct: number | null;
  /** 达到目标还差的金额：正数加仓、负数减仓。没有目标时为 null。 */
  deltaValue: number | null;
  /** deltaValue 按正股价格折算的股数（向零取整）。 */
  deltaShares: number | null;
  overCap: boolean;
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function clampPct(value: unknown, max: number): number | null {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > max) return null;
  return Math.round(n * 100) / 100;
}

export function normalizeSymbol(symbol: string): string {
  return symbol.trim().toUpperCase();
}

/** 从存储里读到的任意值里取出合法的计划；不合法的字段丢弃。 */
export function parsePlan(raw: unknown): PositionPlan {
  if (!raw || typeof raw !== "object") return { ...EMPTY_PLAN, targets: {} };
  const value = raw as Record<string, unknown>;
  const targets: Record<string, number> = {};
  if (value.targets && typeof value.targets === "object") {
    for (const [symbol, pct] of Object.entries(value.targets as Record<string, unknown>)) {
      const clean = clampPct(pct, 100);
      if (symbol.trim() && clean !== null) targets[normalizeSymbol(symbol)] = clean;
    }
  }
  return {
    targetExposurePct: clampPct(value.targetExposurePct, 300),
    maxPositionPct: clampPct(value.maxPositionPct, 100),
    targets,
  };
}

/** 把输入框里的文字转成百分比；空串表示清除，非法返回 undefined。 */
export function parsePctInput(text: string, max: number): number | null | undefined {
  if (text.trim() === "") return null;
  const clean = clampPct(text, max);
  return clean === null ? undefined : clean;
}

function positionValue(position: PlanPosition): number | null {
  const units = num(position.units);
  const price = num(position.price);
  if (units === null || price === null) return null;
  return units * price * (position.position_type === "option" ? OPTION_MULTIPLIER : 1);
}

export function summarizeExposure(accounts: PlanAccount[]): ExposureSummary {
  let longValue = 0;
  let shortValue = 0;
  let cash = 0;
  for (const account of accounts) {
    cash += num(account.cash_balance) ?? 0;
    for (const position of account.portfolio_positions ?? []) {
      const value = positionValue(position);
      if (value === null) continue;
      if (value >= 0) longValue += value;
      else shortValue += -value;
    }
  }
  const securitiesValue = longValue - shortValue;
  const netValue = securitiesValue + cash;
  const pct = (part: number) => (netValue > 0 ? (part / netValue) * 100 : null);
  const exposurePct = pct(securitiesValue);
  return {
    netValue,
    longValue,
    shortValue,
    securitiesValue,
    cash,
    exposurePct,
    cashPct: pct(cash),
    usesMargin: exposurePct !== null && exposurePct > 100.005,
  };
}

/** 把同一标的在各账户的正股和期权合并成一行，按市值从大到小排。 */
export function buildPositionRows(
  accounts: PlanAccount[],
  netValue: number,
  plan: PositionPlan,
): PositionRow[] {
  const groups = new Map<
    string,
    { value: number; shares: number; price: number | null; hasOptions: boolean }
  >();
  for (const account of accounts) {
    for (const position of account.portfolio_positions ?? []) {
      const value = positionValue(position);
      if (value === null) continue;
      const isOption = position.position_type === "option";
      const symbol = normalizeSymbol(
        (isOption && position.underlying_symbol) || position.symbol || "",
      );
      if (!symbol) continue;
      const group = groups.get(symbol) ?? { value: 0, shares: 0, price: null, hasOptions: false };
      group.value += value;
      if (isOption) group.hasOptions = true;
      else {
        group.shares += num(position.units) ?? 0;
        group.price = num(position.price) ?? group.price;
      }
      groups.set(symbol, group);
    }
  }

  const base = netValue > 0 ? netValue : null;
  const rows: PositionRow[] = [];
  groups.forEach((group, symbol) => {
    const weightPct = base ? (group.value / base) * 100 : null;
    const targetPct = plan.targets[symbol] ?? null;
    const deltaValue =
      base !== null && targetPct !== null ? (targetPct / 100) * base - group.value : null;
    const deltaShares =
      deltaValue !== null && group.price && group.price > 0
        ? Math.trunc(deltaValue / group.price)
        : null;
    rows.push({
      symbol,
      value: group.value,
      price: group.price,
      shares: group.shares,
      hasOptions: group.hasOptions,
      weightPct,
      targetPct,
      deltaValue,
      deltaShares,
      overCap:
        weightPct !== null &&
        plan.maxPositionPct !== null &&
        Math.abs(weightPct) > plan.maxPositionPct + 0.005,
    });
  });
  return rows.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
}

/** 达到目标股票仓位需要调整的证券市值：正数加仓、负数减仓；没有目标或净资产不为正时为 null。 */
export function exposureAdjustment(summary: ExposureSummary, plan: PositionPlan): number | null {
  if (plan.targetExposurePct === null || summary.netValue <= 0) return null;
  return (plan.targetExposurePct / 100) * summary.netValue - summary.securitiesValue;
}

/** 各股票目标占比之和，用来提醒目标加起来超过了股票仓位目标。 */
export function targetsTotal(plan: PositionPlan, symbols?: string[]): number {
  const keep = symbols ? new Set(symbols.map(normalizeSymbol)) : null;
  return Object.entries(plan.targets)
    .filter(([symbol]) => !keep || keep.has(symbol))
    .reduce((sum, [, pct]) => sum + pct, 0);
}
