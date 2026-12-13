/**
 * 仓位管理：把持仓和券商现金换算成「仓位」，并对照用户自己设的目标给出差额。
 * 纯函数，不读接口、不碰存储；只做算术。规则模板和「按比例生成目标」都是用户自己的选择，
 * AI 建议由后端 `/portfolio/analysis/position-plan` 给出，这里只负责把它写进计划。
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
  const n =
    typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > max)
    return null;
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
    for (const [symbol, pct] of Object.entries(
      value.targets as Record<string, unknown>,
    )) {
      const clean = clampPct(pct, 100);
      if (symbol.trim() && clean !== null)
        targets[normalizeSymbol(symbol)] = clean;
    }
  }
  return {
    targetExposurePct: clampPct(value.targetExposurePct, 300),
    maxPositionPct: clampPct(value.maxPositionPct, 100),
    targets,
  };
}

/** 把输入框里的文字转成百分比；空串表示清除，非法返回 undefined。 */
export function parsePctInput(
  text: string,
  max: number,
): number | null | undefined {
  if (text.trim() === "") return null;
  const clean = clampPct(text, max);
  return clean === null ? undefined : clean;
}

// OCC 期权代码：标的（1–6 位）+ YYMMDD + C/P + 8 位行权价，标的后可能有空格。
const OCC_SYMBOL = /^([A-Z][A-Z0-9.]{0,5})\s*\d{6}[CP]\d{8}$/;

/** 期权归到标的；接口没给标的时从 OCC 代码里读。 */
export function groupSymbol(position: PlanPosition): string {
  const symbol = normalizeSymbol(position.symbol || "");
  if (position.position_type !== "option") return symbol;
  const underlying = normalizeSymbol(position.underlying_symbol || "");
  if (underlying) return underlying;
  return OCC_SYMBOL.exec(symbol)?.[1] ?? symbol;
}

function visiblePositions(account: PlanAccount): PlanPosition[] {
  return (account.portfolio_positions ?? []).filter(
    (position) => !position.is_hidden,
  );
}

function positionValue(position: PlanPosition): number | null {
  const units = num(position.units);
  const price = num(position.price);
  if (units === null || price === null) return null;
  return (
    units *
    price *
    (position.position_type === "option" ? OPTION_MULTIPLIER : 1)
  );
}

export function summarizeExposure(accounts: PlanAccount[]): ExposureSummary {
  let longValue = 0;
  let shortValue = 0;
  let cash = 0;
  for (const account of accounts) {
    cash += num(account.cash_balance) ?? 0;
    for (const position of visiblePositions(account)) {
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
    for (const position of visiblePositions(account)) {
      const value = positionValue(position);
      if (value === null) continue;
      const isOption = position.position_type === "option";
      const symbol = groupSymbol(position);
      if (!symbol) continue;
      const group = groups.get(symbol) ?? {
        value: 0,
        shares: 0,
        price: null,
        hasOptions: false,
      };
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
      base !== null && targetPct !== null
        ? (targetPct / 100) * base - group.value
        : null;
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
export function exposureAdjustment(
  summary: ExposureSummary,
  plan: PositionPlan,
): number | null {
  if (plan.targetExposurePct === null || summary.netValue <= 0) return null;
  return (
    (plan.targetExposurePct / 100) * summary.netValue - summary.securitiesValue
  );
}

/** 各股票目标占比之和，用来提醒目标加起来超过了股票仓位目标。 */
export function targetsTotal(plan: PositionPlan, symbols?: string[]): number {
  const keep = symbols ? new Set(symbols.map(normalizeSymbol)) : null;
  return Object.entries(plan.targets)
    .filter(([symbol]) => !keep || keep.has(symbol))
    .reduce((sum, [, pct]) => sum + pct, 0);
}

// ---------- 帮用户起步：规则模板、按比例生成目标、体检 ----------

export type PlanPresetId = "conservative" | "balanced" | "aggressive";

/** 常见的仓位纪律模板，只是起点，用户可以再改。 */
export const PLAN_PRESETS: Record<
  PlanPresetId,
  { targetExposurePct: number; maxPositionPct: number }
> = {
  conservative: { targetExposurePct: 60, maxPositionPct: 10 },
  balanced: { targetExposurePct: 90, maxPositionPct: 15 },
  aggressive: { targetExposurePct: 100, maxPositionPct: 25 },
};

export function applyPreset(
  plan: PositionPlan,
  preset: PlanPresetId,
): PositionPlan {
  return { ...plan, ...PLAN_PRESETS[preset] };
}

/** 当前计划正好等于哪个模板；都不是时为 null。 */
export function matchingPreset(plan: PositionPlan): PlanPresetId | null {
  for (const [id, preset] of Object.entries(PLAN_PRESETS) as [
    PlanPresetId,
    typeof PLAN_PRESETS.balanced,
  ][]) {
    if (
      plan.targetExposurePct === preset.targetExposurePct &&
      plan.maxPositionPct === preset.maxPositionPct
    ) {
      return id;
    }
  }
  return null;
}

/**
 * 按当前多头市值的比例，把各股票目标缩放到「目标股票仓位」，再套用单只上限：
 * 超过上限的部分按比例分给没超的股票，直到都不超（全都封顶时总和会低于目标仓位）。
 * 空头和市值不为正的标的不生成目标。结果保留一位小数，合计不超过目标仓位。
 */
export function proportionalTargets(
  rows: Pick<PositionRow, "symbol" | "value">[],
  targetExposurePct: number,
  maxPositionPct: number | null,
): Record<string, number> {
  const longs = rows.filter((row) => row.value > 0);
  const total = longs.reduce((sum, row) => sum + row.value, 0);
  if (total <= 0 || targetExposurePct <= 0) return {};
  const cap = maxPositionPct ?? Infinity;
  const result: Record<string, number> = {};
  let free = longs;
  let budget = targetExposurePct;
  // 每轮把会超上限的封顶，剩下的预算再按比例分给其余股票。
  for (let round = 0; round < longs.length && free.length > 0; round += 1) {
    const freeTotal = free.reduce((sum, row) => sum + row.value, 0);
    const capped = free.filter((row) => (row.value / freeTotal) * budget > cap);
    if (capped.length === 0) {
      for (const row of free)
        result[row.symbol] = (row.value / freeTotal) * budget;
      free = [];
      break;
    }
    for (const row of capped) {
      result[row.symbol] = cap;
      budget -= cap;
    }
    free = free.filter((row) => !capped.includes(row));
    if (budget <= 0) break;
  }
  for (const row of free) result[row.symbol] ??= 0;
  // 向下取到一位小数，保证合计不会因四舍五入超过目标。
  for (const symbol of Object.keys(result)) {
    result[symbol] = Math.floor(result[symbol] * 10 + 1e-9) / 10;
  }
  return result;
}

export interface PlanCheck {
  /** 融资欠款占净资产的百分比；没用融资时为 0。 */
  marginPct: number | null;
  /** 最大的一只及其占净资产比例。 */
  largest: { symbol: string; weightPct: number } | null;
  /** 前五大占多头市值的比例。 */
  top5Pct: number | null;
  /** 持有的标的数（合并账户与期权后）。 */
  holdings: number;
}

/** 只列事实：融资多大、最大一只多重、前五大多集中。 */
export function checkPlan(
  summary: ExposureSummary,
  rows: PositionRow[],
): PlanCheck {
  const longs = rows
    .filter((row) => row.value > 0)
    .sort((a, b) => b.value - a.value);
  const longTotal = longs.reduce((sum, row) => sum + row.value, 0);
  const first = longs[0];
  return {
    marginPct:
      summary.netValue > 0
        ? (Math.max(0, -summary.cash) / summary.netValue) * 100
        : null,
    largest:
      first && first.weightPct !== null
        ? { symbol: first.symbol, weightPct: first.weightPct }
        : null,
    top5Pct:
      longTotal > 0
        ? (longs.slice(0, 5).reduce((sum, row) => sum + row.value, 0) /
            longTotal) *
          100
        : null,
    holdings: rows.length,
  };
}
