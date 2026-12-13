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

export interface PositionPlanSuggestionTarget {
  symbol: string;
  /** Share of net value now, computed by the server from the holdings. */
  current_pct: number;
  /** Suggested share of net value; null when the model gave none for this holding. */
  target_pct: number | null;
  action: "add" | "trim" | "hold" | "exit" | null;
  reason: string | null;
}

export interface PositionPlanSuggestion {
  summary: string;
  target_exposure_pct: number;
  max_position_pct: number;
  current_exposure_pct: number;
  targets: PositionPlanSuggestionTarget[];
  risks: string[];
  steps: string[];
  model: string;
  analyzed_at: string;
}
