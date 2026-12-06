import type { ReactNode } from "react";
import type {
  PortfolioConnectionStatus,
  PortfolioHoldings,
  PortfolioPosition,
  PrivacySettings,
} from "@/lib/supabase/database.types";

// Re-export PortfolioHeaderActionsProps from its source
export type { PortfolioHeaderActionsProps } from "./PortfolioHeaderActions";

// Sort key types
export type EquitySortKey =
  "symbol" | "price" | "cost" | "units" | "value" | "pnl" | "pnl_per_share" | "weight";

export type OptionSortKey =
  | "symbol"
  | "expiration_date"
  | "strike"
  | "price"
  | "cost"
  | "units"
  | "value"
  | "pnl"
  | "pnl_per_share"
  | "weight";

/** Optional table columns. Leave a key out to keep its default: every column but `return`. */
export type PositionColumn =
  "chart" | "price" | "cost" | "units" | "value" | "pnl" | "pnl_per_share" | "return" | "weight";
export type PositionColumns = Partial<Record<PositionColumn, boolean>>;

export function columnShown(columns: PositionColumns | undefined, column: PositionColumn) {
  return columns?.[column] ?? column !== "return";
}

// Props interfaces
export interface PortfolioHoldingsProps {
  userId?: string;
  isOwner?: boolean;
  /** Rendered between the summary and the holdings tabs; receives held equity tickers. */
  renderAfterSummary?: (tickers: string[]) => ReactNode;
}

export interface ConnectionStateProps {
  onConnectPlaid: () => Promise<void>;
  onManualImport: () => void;
  connecting: boolean;
}

export interface InitialSyncStateProps {
  onSync: () => Promise<void>;
  syncing: boolean;
}

export interface EquityPositionsTableProps {
  positions: PortfolioPosition[];
  /** Columns to leave out entirely (e.g. fields a shared portfolio keeps private). */
  columns?: PositionColumns;
  isOwner: boolean;
  isPublic: boolean;
  privacySettings?: PrivacySettings;
  sortKey: EquitySortKey | null;
  sortDir: "asc" | "desc";
  onSort: (key: EquitySortKey) => void;
  sparklineDataMap: Map<string, number[]>;
  onToggleVisibility: (e: React.MouseEvent, positionId: string, currentlyHidden: boolean) => void;
}

export interface OptionPositionsTableProps {
  positions: PortfolioPosition[];
  /** Columns to leave out entirely (e.g. fields a shared portfolio keeps private). */
  columns?: PositionColumns;
  isOwner: boolean;
  isPublic: boolean;
  privacySettings?: PrivacySettings;
  sortKey: OptionSortKey | null;
  sortDir: "asc" | "desc";
  onSort: (key: OptionSortKey) => void;
  sparklineDataMap: Map<string, number[]>;
  onToggleVisibility: (e: React.MouseEvent, positionId: string, currentlyHidden: boolean) => void;
}

export interface DisconnectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDisconnect: () => Promise<void>;
  disconnecting: boolean;
}

// Re-export database types for convenience
export type { PortfolioConnectionStatus, PortfolioHoldings, PortfolioPosition };
