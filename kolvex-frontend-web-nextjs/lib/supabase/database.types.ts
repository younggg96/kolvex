// Database types for Supabase

export type Theme = "LIGHT" | "DARK" | "SYSTEM";
export type Membership = "FREE" | "PRO" | "ENTERPRISE";
export type UserLocale = "en" | "zh";

export interface UserProfile {
  id: string;
  email: string;
  username?: string;
  full_name?: string;
  avatar_url?: string;
  phone_e164?: string;
  membership?: Membership;
  theme?: Theme;
  locale?: UserLocale;
  email_notifications_enabled?: boolean;
  brief_email_opt_in?: boolean;
  is_admin?: boolean;
  created_at: string;
  updated_at: string;
}

export interface StockTracking {
  id: string;
  user_id: string;
  symbol: string;
  created_at: string;
}

export interface ProfileUpdate {
  username?: string | null;
  avatar_url?: string;
  phone_e164?: string | null;
  is_subscribe_newsletter?: boolean;
}

// Portfolio 相关类型
export interface PortfolioConnection {
  id: string;
  user_id: string;
  provider: "plaid";
  is_connected: boolean;
  is_public: boolean;
  last_synced_at?: string;
  created_at: string;
  updated_at: string;
}

export interface PortfolioAccount {
  id: string;
  connection_id: string;
  account_id: string;
  brokerage_name?: string;
  account_name?: string;
  account_number?: string;
  account_type?: string;
  /** Which connection the account came from; "manual" for pasted imports. */
  source?: "plaid" | "manual" | string;
  created_at: string;
  updated_at: string;
  portfolio_positions?: PortfolioPosition[];
  /** Broker cash split off the positions (Plaid `CUR:USD`); negative is margin debt. "***" when masked. */
  cash_balance?: number | string;
  cash_positions?: PortfolioCashPosition[];
}

export interface PortfolioCashPosition {
  symbol: string;
  currency: string;
  amount: number;
}

export interface PortfolioPosition {
  id: string;
  account_id: string;
  position_type?: "equity" | "option";
  symbol: string;
  symbol_id?: string;
  security_name?: string;
  units: number;
  price?: number;
  open_pnl?: number;
  fractional_units?: number;
  average_purchase_price?: number;
  currency?: string;
  // Option-specific fields
  option_type?: "call" | "put";
  strike_price?: number;
  expiration_date?: string;
  underlying_symbol?: string;
  // Calculated fields from API
  weight_percent?: number; // Portfolio weight percentage (0-100)
  market_value?: number; // Current market value
  /** Unrealised return in percent; only the community view fills it in. */
  return_percent?: number | null;
  /** Short position; the community view sends it so an option's side shows with its size private. */
  is_short?: boolean | null;
  /** "market": price is the latest exchange quote; "broker": the price the broker last reported. */
  price_source?: "market" | "broker" | null;
  /** When the shown price was observed (quote time, or the last broker sync). */
  price_as_of?: string | null;
  /** Trading session of a market price: "regular", "pre" (pre-market) or "post" (after hours). */
  price_session?: "regular" | "pre" | "post" | null;
  /** The broker-reported price, kept when a market quote replaced it. */
  broker_price?: number | null;
  // Visibility control
  is_hidden?: boolean; // Whether position is hidden from public view
  created_at: string;
  updated_at: string;
}

export interface PortfolioConnectionStatus {
  is_registered: boolean;
  is_connected: boolean;
  is_public: boolean;
  last_synced_at?: string;
  accounts_count: number;
}

export interface PortfolioHoldings {
  is_connected: boolean;
  is_public: boolean;
  last_synced_at?: string;
  accounts: PortfolioAccount[];
  total_value?: number | string; // Net value: securities plus cash ("***" if hidden in public view)
  securities_value?: number | string; // Securities only, the base of position weights
  cash_value?: number | string; // Broker cash across accounts; negative is margin debt
  privacy_settings?: PrivacySettings; // Privacy settings for public view
  hidden_positions_count?: number; // Number of hidden positions (public view only)
  hidden_accounts_count?: number; // Number of hidden accounts (public view only)
}

export interface PortfolioPublicHoldings {
  user_id: string;
  is_connected: boolean; // Always true for public holdings
  is_public: boolean; // Always true for public holdings
  last_synced_at?: string;
  accounts: PortfolioAccount[];
  total_value?: number | string; // Total portfolio value ("***" if hidden)
  total_pnl?: number | string; // Total P&L ("***" if hidden)
  pnl_percent?: number | string; // P&L percentage ("***" if hidden)
  positions_count?: number | string; // Number of visible positions ("***" if hidden)
  accounts_count?: number; // Number of visible accounts
  hidden_positions_count?: number; // Number of hidden positions
  hidden_accounts_count?: number; // Number of hidden accounts
  privacy_settings?: PrivacySettings; // Privacy settings applied
}

export interface PrivacySettings {
  show_total_value: boolean;
  show_total_pnl: boolean;
  show_pnl_percent: boolean;
  show_positions_count: boolean;
  show_shares: boolean;
  show_position_value: boolean;
  show_position_pnl: boolean;
  show_position_pnl_per_share: boolean;
  show_position_weight: boolean;
  show_position_cost: boolean;
  hidden_accounts: string[]; // Account IDs to hide
}

export interface TopPosition {
  symbol: string;
  raw_symbol: string;
  position_type: "equity" | "option";
  value: number;
  pnl: number;
}

export interface PublicUserSummary {
  user_id: string;
  username?: string;
  full_name?: string;
  avatar_url?: string;
  last_synced_at?: string;
  total_value: number | null; // null if hidden by privacy settings
  total_pnl: number | null; // null if hidden by privacy settings
  pnl_percent: number | null; // null if hidden by privacy settings
  positions_count: number | null; // null if hidden by privacy settings
  top_positions: TopPosition[];
}

export interface PublicUsersResponse {
  users: PublicUserSummary[];
  total: number;
}
