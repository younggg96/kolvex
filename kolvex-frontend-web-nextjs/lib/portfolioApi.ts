import { invalidateClientCache } from "./clientCache";

/**
 * Portfolio API Module
 * Client-side API calls for portfolio sharing functionality
 */

import type {
  PortfolioConnectionStatus,
  PortfolioHoldings,
  PortfolioPosition,
  PortfolioPublicHoldings,
  PublicUserSummary,
  PublicUsersResponse,
  PrivacySettings,
} from "@/lib/supabase/database.types";
import { signedPercent } from "@/lib/format";

const API_PREFIX = "/api/portfolio";

/**
 * API request wrapper
 */
async function apiRequest<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_PREFIX}${endpoint}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw Object.assign(new Error(error.error || `Request failed: ${response.status}`), {
      status: response.status,
    });
  }

  if (options.method && options.method.toUpperCase() !== "GET") invalidateClientCache(API_PREFIX);
  return response.json();
}

// ========== Portfolio status ==========

export async function getConnectionStatus(): Promise<PortfolioConnectionStatus> {
  return apiRequest<PortfolioConnectionStatus>("/status");
}

// ========== Holdings Data ==========

/**
 * Get current user's holdings data
 */
export async function getMyHoldings(signal?: AbortSignal): Promise<PortfolioHoldings> {
  return apiRequest<PortfolioHoldings>("/holdings", { signal });
}

/**
 * Get user's public holdings data
 * @param userId User ID to fetch public holdings for
 */
export async function getPublicHoldings(userId: string): Promise<PortfolioPublicHoldings | null> {
  try {
    return await apiRequest<PortfolioPublicHoldings>(`/holdings/${userId}`);
  } catch (error) {
    // Return null for 404 errors
    if (error instanceof Error && error.message.includes("404")) {
      return null;
    }
    throw error;
  }
}

/**
 * Get list of users with public portfolios
 * @param limit Number of users to fetch
 * @param offset Pagination offset
 */
export type PublicUsersSortBy = "updated" | "pnl_percent";
export type SortOrder = "asc" | "desc";

// ========== Settings ==========

/**
 * Toggle portfolio public sharing status
 * @param isPublic Whether to make portfolio public
 */
export async function togglePublicSharing(
  isPublic: boolean,
): Promise<{ message: string; success: boolean }> {
  return apiRequest<{ message: string; success: boolean }>("/toggle-public", {
    method: "POST",
    body: JSON.stringify({ is_public: isPublic }),
  });
}

// ========== Manual import ==========

export interface ManualImportResult {
  success: boolean;
  accounts_count: number;
  positions_count: number;
  unpriced_symbols: string[];
  imported_at: string;
}

/** Replace the user's manually imported holdings with this snapshot. */
export async function importManualHoldings(
  payload: import("./portfolioManualImport").ManualImportPayload,
): Promise<ManualImportResult> {
  return apiRequest<ManualImportResult>("/manual-import", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Remove every manually imported account and position. */
export async function clearManualHoldings(): Promise<{ success: boolean; removed: boolean }> {
  return apiRequest<{ success: boolean; removed: boolean }>("/manual-import", {
    method: "DELETE",
  });
}

/** Remove one account and its positions. Plaid syncs skip it afterwards. */
export async function removePortfolioAccount(
  accountId: string,
): Promise<{ success: boolean; account_id: string }> {
  return apiRequest<{ success: boolean; account_id: string }>(
    `/accounts/${encodeURIComponent(accountId)}`,
    { method: "DELETE" },
  );
}

// ========== Position Visibility ==========

/**
 * Toggle visibility of a single position
 * @param positionId Position ID to toggle
 * @param isHidden Whether to hide the position from public view
 */
export async function togglePositionVisibility(
  positionId: string,
  isHidden: boolean,
): Promise<{ message: string; success: boolean }> {
  return apiRequest<{ message: string; success: boolean }>(`/positions/${positionId}/visibility`, {
    method: "POST",
    body: JSON.stringify({ is_hidden: isHidden }),
  });
}

/**
 * Batch toggle visibility of multiple positions
 * @param positionIds Array of position IDs to toggle
 * @param isHidden Whether to hide the positions from public view
 */
export async function batchTogglePositionVisibility(
  positionIds: string[],
  isHidden: boolean,
): Promise<{ message: string; success: boolean }> {
  return apiRequest<{ message: string; success: boolean }>("/positions/visibility/batch", {
    method: "POST",
    body: JSON.stringify({ position_ids: positionIds, is_hidden: isHidden }),
  });
}

// ========== Privacy Settings ==========

/**
 * Get current privacy settings
 */
export async function getPrivacySettings(): Promise<PrivacySettings> {
  const result = await apiRequest<{ settings: PrivacySettings }>("/privacy-settings");
  return result.settings;
}

/**
 * Update privacy settings
 * @param settings Partial settings to update
 */
export async function updatePrivacySettings(
  settings: Partial<PrivacySettings>,
): Promise<PrivacySettings> {
  const result = await apiRequest<{ settings: PrivacySettings }>("/privacy-settings", {
    method: "PUT",
    body: JSON.stringify(settings),
  });
  return result.settings;
}

// ========== Portfolio History ==========

export interface PortfolioHistoryDataPoint {
  date: string;
  value: number;
  pnl: number;
  pnl_percent: number;
  positions_count?: number;
}

export interface PortfolioHistoryResponse {
  period: string;
  data: PortfolioHistoryDataPoint[];
  first_snapshot_date: string | null;
  has_real_data: boolean;
  data_points: number;
}

export interface PortfolioHistoryStatus {
  has_data: boolean;
  first_snapshot_date: string | null;
  latest_snapshot_date: string | null;
  total_snapshots: number;
  latest_value: number | null;
}

/**
 * Get portfolio performance history
 * @param period Time period: 1D, 1W, 1M, 3M, YTD, ALL
 */
export async function getPortfolioHistory(
  period: string = "1M",
): Promise<PortfolioHistoryResponse> {
  return apiRequest<PortfolioHistoryResponse>(`/history?period=${period}`);
}

/**
 * Get portfolio history data status
 */
export async function getPortfolioHistoryStatus(): Promise<PortfolioHistoryStatus> {
  return apiRequest<PortfolioHistoryStatus>("/history/status");
}

// ========== AI Portfolio Analysis ==========

export interface KeyMetrics {
  concentration_risk?: string;
  sector_balance?: string;
  growth_potential?: string;
}

export interface OverallAnalysis {
  summary: string;
  risk_level: string;
  diversification_score: number;
  portfolio_style?: string;
  strengths: string[];
  weaknesses: string[];
  key_metrics?: KeyMetrics;
}

export interface StockAnalysis {
  symbol: string;
  name?: string;
  current_weight?: number;
  sentiment: string;
  analysis?: string;
  recommendation: string;
  confidence: number;
  key_points: string[];
}

export interface PortfolioSuggestions {
  rebalancing: string[];
  risk_management: string[];
  opportunities: string[];
  tax_considerations?: string[];
}

export interface PortfolioAnalysisResponse {
  overall_analysis: OverallAnalysis;
  stock_analyses: StockAnalysis[];
  portfolio_suggestions: PortfolioSuggestions;
  analyzed_at: string;
  model: string;
  positions_analyzed: number;
  /** Saved run id; null when the result could not be saved to history. */
  id?: string | null;
  saved?: boolean;
  created_at?: string | null;
  locale?: string | null;
}

/** One saved analysis in the history list (summary only). */
export interface PortfolioAnalysisRunItem {
  id: string;
  created_at: string;
  model_id: string;
  locale?: string | null;
  summary: string;
  risk_level?: string | null;
  positions_analyzed: number;
}

export interface SingleStockAnalysisResponse {
  symbol: string;
  sentiment: string;
  sentiment_confidence: number;
  short_term_outlook?: string;
  long_term_outlook?: string;
  analysis_summary: string;
  key_factors: string[];
  risk_factors: string[];
  recommendation: string;
  target_weight?: number;
  rationale: string;
  analyzed_at: string;
  model: string;
}

export interface AnalysisHealthResponse {
  status: string;
  ai_available: boolean;
  model?: string;
  error?: string;
}

/**
 * Analyze the portfolio with the chosen model (runs on the user's own API key).
 * Each successful run is saved to the user's analysis history.
 * Errors carry stable codes such as `ai_not_configured` or `ai_key_rejected`.
 */
export async function analyzePortfolio(options: {
  model: string;
  locale: "zh" | "en";
  userContext?: string;
}): Promise<PortfolioAnalysisResponse> {
  return apiRequest<PortfolioAnalysisResponse>("/analysis", {
    method: "POST",
    body: JSON.stringify({
      model: options.model,
      locale: options.locale,
      user_context: options.userContext,
    }),
  });
}

/** The user's saved analyses, newest first. */
export async function listPortfolioAnalyses(limit = 20): Promise<PortfolioAnalysisRunItem[]> {
  const data = await apiRequest<{ items: PortfolioAnalysisRunItem[] }>(
    `/analysis/runs?limit=${limit}`,
    { cache: "no-store" },
  );
  return data.items;
}

/** One saved analysis in full. */
export async function getPortfolioAnalysis(id: string): Promise<PortfolioAnalysisResponse> {
  return apiRequest<PortfolioAnalysisResponse>(`/analysis/runs/${encodeURIComponent(id)}`, {
    cache: "no-store",
  });
}

/**
 * Analyze a single stock position using AI
 * @param symbol Stock ticker symbol
 * @param positionData Position data
 * @param includePortfolioContext Whether to include portfolio context
 */
export async function analyzeStock(
  symbol: string,
  positionData: Record<string, unknown>,
  includePortfolioContext = true,
): Promise<SingleStockAnalysisResponse> {
  return apiRequest<SingleStockAnalysisResponse>("/analysis/stock", {
    method: "POST",
    body: JSON.stringify({
      symbol,
      position_data: positionData,
      include_portfolio_context: includePortfolioContext,
    }),
  });
}

/**
 * Check AI analysis service health
 */
export async function checkAnalysisHealth(): Promise<AnalysisHealthResponse> {
  return apiRequest<AnalysisHealthResponse>("/analysis/health");
}

// ========== Helper Functions ==========

const OPTION_CONTRACT_MULTIPLIER = 100;

function normalizeOptionCost(rawAveragePrice: number, currentPremium: number) {
  if (!Number.isFinite(rawAveragePrice) || rawAveragePrice <= 0) {
    return { costPerContract: 0 };
  }

  const looksLikeContractCost =
    rawAveragePrice > 50 || (currentPremium > 0 && rawAveragePrice > currentPremium * 10);
  const premiumPerShare = looksLikeContractCost
    ? rawAveragePrice / OPTION_CONTRACT_MULTIPLIER
    : rawAveragePrice;

  return { costPerContract: premiumPerShare * OPTION_CONTRACT_MULTIPLIER };
}

/**
 * Net portfolio value: securities plus broker cash (cash is negative when on margin)
 */
export function calculateTotalValue(holdings: PortfolioHoldings): number {
  return calculateSecuritiesValue(holdings) + calculateCashValue(holdings);
}

/** Broker cash across accounts (negative is margin debt); masked balances count as zero. */
export function calculateCashValue(holdings: PortfolioHoldings): number {
  let total = 0;
  for (const account of holdings.accounts || []) {
    if (typeof account.cash_balance === "number") total += account.cash_balance;
  }
  return total;
}

/** Market value of securities only (cash excluded); options count 100 shares a contract. */
export function calculateSecuritiesValue(holdings: PortfolioHoldings): number {
  let total = 0;
  for (const account of holdings.accounts || []) {
    for (const position of account.portfolio_positions || []) {
      if (position.price && position.units) {
        const multiplier = position.position_type === "option" ? 100 : 1;
        total += position.price * position.units * multiplier;
      }
    }
  }
  return total;
}

/**
 * Open P&L of an equity position: the stored value, or price minus average
 * cost when the broker did not report one. Null when masked or unknown.
 */
export function equityOpenPnl(position: PortfolioPosition): number | null {
  const pnl: unknown = position.open_pnl;
  if (typeof pnl === "number") return pnl;
  if (pnl === "***") return null;
  const price: unknown = position.price;
  const average: unknown = position.average_purchase_price;
  const units: unknown = position.units;
  if (
    typeof price === "number" &&
    typeof average === "number" &&
    typeof units === "number" &&
    average > 0
  ) {
    // Negative units make this correct for short positions too.
    return (price - average) * units;
  }
  return null;
}

/**
 * Calculate total P&L
 * For options: always calculate from current value - cost basis (API returns 0)
 * For equities: use open_pnl if available
 */
export function calculateTotalPnL(holdings: PortfolioHoldings): number {
  let total = 0;
  for (const account of holdings.accounts || []) {
    for (const position of account.portfolio_positions || []) {
      if (position.position_type === "option") {
        // For options: calculate P&L from current value - cost basis
        if (position.price && position.average_purchase_price) {
          const contracts = Math.abs(position.units || 0);
          const currentPremium = Math.abs(position.price || 0);
          const currentValue = currentPremium * contracts * OPTION_CONTRACT_MULTIPLIER;
          const { costPerContract } = normalizeOptionCost(
            Math.abs(position.average_purchase_price || 0),
            currentPremium,
          );
          const costBasis = costPerContract * contracts;
          const isShort = (position.units || 0) < 0;
          total += isShort ? costBasis - currentValue : currentValue - costBasis;
        }
      } else {
        total += equityOpenPnl(position) ?? 0;
      }
    }
  }
  return total;
}

/**
 * Format currency
 */
export function formatCurrency(
  value: number,
  currency = "USD",
  minimumFractionDigits = 2,
  maximumFractionDigits = 2,
): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits,
    maximumFractionDigits,
  }).format(value);
}

/**
 * Format percentage
 */
export function formatPercent(value: number): string {
  return signedPercent(value);
}

/**
 * Get share URL for a user's portfolio
 */
export function getShareUrl(userId: string): string {
  if (typeof window !== "undefined") {
    return `${window.location.origin}/portfolio/${userId}`;
  }
  return `/portfolio/${userId}`;
}
