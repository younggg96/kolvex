// Response contracts mirror the Web lib/tradeOsApi.ts. Decimal values may arrive as strings.
export interface TradingAccount {
  id: string;
  user_id: string;
  broker: string;
  account_name: string;
  account_type: string;
  initial_equity: number | null;
  connection_status: string;
  execution_capability: string;
  last_synced_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface EquitySnapshot {
  id: string;
  account_id: string;
  snapshot_at: string;
  net_liquidation_value: number;
  cash_balance: number | null;
  securities_value: number | null;
  buying_power: number | null;
  source: string;
  quality_status: string;
}

export interface TradePlan {
  id: string;
  user_id: string;
  account_id: string;
  strategy_version_id: string | null;
  symbol: string;
  side: "long" | "short";
  planned_entry: number;
  planned_stop: number;
  planned_target: number;
  planned_quantity: number;
  planned_risk_per_share: number;
  planned_risk_amount: number;
  planned_notional: number;
  reward_risk_ratio: number | null;
  setup_reason: string;
  invalidation_reason: string;
  status:
    | "draft"
    | "validating"
    | "approved"
    | "executed"
    | "open"
    | "closed"
    | "blocked"
    | "expired"
    | "cancelled"
    | "review_required";
  approved_at: string | null;
  expires_at: string | null;
  created_at: string;
  latest_assessment?: RiskAssessment | null;
}

export interface RiskCheckItem {
  rule: string;
  passed: boolean;
  current_value: string;
  threshold: string;
  message: string;
  severity: "error" | "warning";
  /** Standard reject code (PRD §12.8), e.g. MARKET_RISK_OFF. */
  code?: string | null;
}

export interface RiskAssessment {
  id: string;
  trade_plan_id: string;
  rule_version: string;
  account_snapshot: unknown;
  market_snapshot: unknown;
  decision: "approved" | "blocked" | "needs_review";
  checks: RiskCheckItem[];
  violations: RiskCheckItem[];
  warnings?: RiskCheckItem[];
  calculated_limits: {
    max_allowed_quantity: number;
    planned_quantity: number;
    risk_per_share: string;
    planned_risk_amount: string;
    planned_notional: string;
    allowed_risk_budget: string;
    current_portfolio_risk: string;
    total_portfolio_risk: string;
    portfolio_risk_budget?: string;
    binding_limit?: string | null;
    effective_risk_pct?: string;
    max_positions?: number;
    drawdown_level?: number;
  };
  reject_codes?: string[];
  input_hash: string;
  created_at: string;
}

export interface PortfolioRiskSummary {
  account_equity: string;
  total_open_risk: string;
  portfolio_risk_pct: string;
  total_exposure: string;
  portfolio_exposure_pct: string;
  position_count: number;
  theme_exposure: Record<string, string>;
}

export interface BenchmarkMetrics {
  symbol: string;
  valid: boolean;
  status: "bullish" | "neutral" | "bearish" | "stale_data";
  price?: string;
  sma50?: string;
  sma200?: string;
  sma200_slope_20d_pct?: string;
  distance_to_sma200_pct?: string;
  is_above_sma200?: boolean;
  is_above_sma50?: boolean;
  is_golden_cross?: boolean;
  last_bar_date?: string;
  message?: string;
}

/** Swing V3.0 market states (PRD §6.3). */
export type MarketRegime = "risk_on" | "cautious" | "risk_off" | "unknown";

export interface MarketRegimeResponse {
  regime: MarketRegime;
  allow_new_entries: boolean;
  effective_risk_pct: string;
  max_positions: number;
  max_open_risk_pct: string;
  conditions: { code: string; passed: boolean }[];
  rule_version: string;
  /** Date of the daily close the state was computed from. */
  data_as_of: string | null;
  summary: string;
  spy: BenchmarkMetrics;
  qqq: BenchmarkMetrics;
  evaluated_at: string;
}

/** PRD §7.7 scanner statuses. */
export type ScannerStatus =
  | "INELIGIBLE"
  | "TREND_VALID"
  | "PULLBACK_ACTIVE"
  | "SIGNAL_CONFIRMED"
  | "ENTRY_PENDING"
  | "TRIGGERED"
  | "EXPIRED"
  | "INVALIDATED"
  | "BLOCKED";

export interface ScannerCandidate {
  symbol: string;
  strategy_code: string;
  strategy_version?: string;
  status: ScannerStatus;
  status_reason: string | null;
  checks: { code: string; passed: boolean }[];
  current_price?: string;
  data_as_of?: string;
  avg_dollar_volume_20d?: string;
  ema20?: string;
  sma50?: string;
  sma200?: string;
  atr14?: string | null;
  rs20_pct?: string | null;
  pivot_high?: string | null;
  pivot_date?: string | null;
  pullback_low?: string | null;
  pullback_days?: number | null;
  pullback_depth_pct?: string | null;
  signal_date?: string;
  suggested_entry?: string;
  suggested_stop?: string;
  suggested_target?: string;
  risk_per_share?: string;
  stop_distance_pct?: string;
  reward_risk?: string;
  earnings_date?: string | null;
  earnings_status?: "clear" | "blackout" | "unavailable" | "not_applicable";
  /** Which lists named this stock: core, sector, etf, youtube, reddit or manual. */
  sources?: string[];
  sector?: string;
}

export interface ScannerRunResponse {
  strategy_code: string;
  strategy_version?: string;
  /** Which logic produced this run. */
  logic?: {
    key: string;
    name?: string | null;
    version?: string;
    builtin: boolean;
  };
  run_at: string;
  /** NYSE session of the after-close job; null for a manual run. */
  trading_date?: string | null;
  universe_type: string;
  market_regime: MarketRegime | null;
  total_scanned: number;
  /** Symbols with a live signal (SIGNAL_CONFIRMED / ENTRY_PENDING). */
  candidates_count: number;
  failed_symbols?: string[];
  /** Per-list counts, and any trending list that could not be fetched this run. */
  universe?: { counts: Record<string, number>; errors: Record<string, string> };
  /** Every scanned symbol with its status, best first. */
  candidates: ScannerCandidate[];
}
export interface BacktestSummary {
  symbol: string;
  total_trades: number;
  winning_trades: number;
  losing_trades: number;
  win_rate_pct: number;
  /** Null when there were no losing trades. */
  profit_factor: number | null;
  expectancy_r: number;
  avg_win_pnl: string;
  avg_loss_pnl: string;
  gross_profit: string;
  gross_loss: string;
  net_pnl: string;
  total_return_pct: number;
  max_drawdown_pct: number;
  max_consecutive_losses: number;
  avg_holding_days: number;
  gap_loss_count: number;
  market_exposure_pct: number;
  sharpe_ratio: number;
  initial_capital: string;
  ending_capital: string;
}

export interface BacktestTrade {
  symbol: string;
  signal_date: string;
  entry_date: string;
  exit_date: string;
  entry_price: string;
  stop_price: string;
  target_price: string;
  exit_price: string;
  shares: number;
  planned_risk: string;
  pnl: string;
  r_multiple: number;
  mfe_r: number;
  mae_r: number;
  exit_reason:
    | "TARGET"
    | "STOP"
    | "GAP_STOP"
    | "TIME_EXIT"
    | "EARNINGS_EXIT"
    | "END_OF_DATA";
  holding_days: number;
  gap_loss: boolean;
  path_uncertain: boolean;
}

export interface BacktestResult {
  symbol: string;
  config?: Record<string, unknown>;
  config_hash?: string;
  assumptions?: Record<string, string>;
  summary: BacktestSummary;
  trades: BacktestTrade[];
  skipped_signals: { signal_date: string; reason: string }[];
  equity_curve: {
    date: string;
    equity: string;
    drawdown_pct: string;
    in_position: boolean;
  }[];
  error?: string;
}

export interface JournalReview {
  execution_rating: "excellent" | "good" | "fair" | "poor" | "unreviewed";
  discipline_score: number;
  mistake_tags: string[];
  notes: string;
  ai_review: string;
}

export interface JournalEntry {
  trade_group_id: string;
  account_id: string;
  symbol: string;
  status: "open" | "closed";
  total_quantity: string;
  remaining_quantity: string;
  average_cost: string;
  average_exit_price: string;
  realized_pnl: string;
  planned: boolean;
  plan_id: string | null;
  planned_entry: string | null;
  planned_stop: string | null;
  planned_target: string | null;
  planned_risk: string | null;
  realized_r: number | null;
  compliance_status: "compliant" | "outside_plan";
  opened_at: string;
  closed_at: string | null;
  review: JournalReview | null;
}

export interface AccountAnalytics {
  total_closed_trades: number;
  win_rate_pct: number;
  profit_factor: number;
  expectancy_r: number;
  plan_coverage_pct: number;
  outside_plan_count: number;
  gross_profit: string;
  gross_loss: string;
  net_realized_pnl: string;
  average_win_pnl: string;
  average_loss_pnl: string;
  r_distribution: {
    loss_gt_2r: number;
    loss_1_to_2r: number;
    loss_0_to_1r: number;
    win_0_to_1r: number;
    win_1_to_2r: number;
    win_2_to_3r: number;
    win_gt_3r: number;
  };
  mistake_tag_counts: Record<string, number>;
}
export interface AccountRiskState {
  account_id: string;
  state:
    | "normal"
    | "reduced_risk"
    | "new_entries_frozen"
    | "critical_review"
    | "data_lock";
  reason: string;
  is_active: boolean;
}
export type Signal = {
  symbol?: string;
  entry?: string;
  stop?: string;
  target?: string;
};
export type Strategy = {
  id: string;
  display_name: string;
  version: string;
  description: string | null;
};
export type Sizing = {
  max_allowed_quantity: string;
  risk_budget: string;
  risk_per_share: string;
  planned_notional: string;
};

export function amount(value: unknown, unit = "", factor = 1) {
  if (
    (typeof value !== "string" && typeof value !== "number") ||
    !String(value).trim() ||
    !Number.isFinite(Number(value))
  )
    return "—";
  return (
    (Number(value) * factor).toLocaleString("en-US", {
      maximumFractionDigits: 2,
      minimumFractionDigits: 2,
    }) + unit
  );
}
export function entryStatus(
  market: MarketRegimeResponse | undefined,
  state: AccountRiskState | undefined,
) {
  if (!market) return "市场状态未知";
  if (!market.allow_new_entries) return "今天不开新多仓";
  if (!state) return "账户风控状态未知";
  return ["normal", "reduced_risk"].includes(state.state)
    ? "今天可以开新多仓"
    : "账户风控锁定中，不开新仓";
}
export function validPrices(entry: string, stop: string) {
  return (
    Number.isFinite(Number(entry)) &&
    Number(entry) > Number(stop) &&
    Number(stop) > 0
  );
}
export function planPayload(
  account_id: string,
  strategy_version_id: string,
  fields: Required<Signal> & {
    quantity: string;
    reason: string;
    invalid: string;
  },
) {
  const { symbol, entry, stop, target, quantity, reason, invalid } = fields;
  if (
    !account_id ||
    !/^[A-Z0-9][A-Z0-9.-]{0,19}$/i.test(symbol.trim()) ||
    !validPrices(entry, stop) ||
    !Number.isFinite(Number(target)) ||
    Number(target) <= 0 ||
    !Number.isSafeInteger(Number(quantity)) ||
    Number(quantity) <= 0 ||
    reason.trim().length < 3 ||
    invalid.trim().length < 3
  )
    return null;
  return {
    account_id,
    strategy_version_id: strategy_version_id || null,
    symbol: symbol.trim().toUpperCase(),
    side: "long",
    planned_entry: Number(entry),
    planned_stop: Number(stop),
    planned_target: Number(target),
    planned_quantity: Number(quantity),
    setup_reason: reason.trim(),
    invalidation_reason: invalid.trim(),
  };
}
