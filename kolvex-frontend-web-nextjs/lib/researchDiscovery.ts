import type { TradingAnalysis } from "./tradingAnalysisApi";
import { chineseName } from "./publicDiscovery";

export const comparisonPairs = [
  "NVDA-vs-AMD",
  "GOOGL-vs-MSFT",
  "TSLA-vs-RIVN",
  "VOO-vs-QQQ",
  "AAPL-vs-MSFT",
  "NVDA-vs-AVGO",
];
export function excerpt(text?: string) {
  return (text ?? "")
    .replace(/^#{1,6} .*$/gm, "")
    .replace(/[*_`#]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
export function matchesReport(r: TradingAnalysis, query: string, direction: string) {
  const term = query.trim().toUpperCase();
  return (
    (!term || r.ticker.includes(term) || !!chineseName(r.ticker)?.toUpperCase().includes(term)) &&
    (!direction || r.final_decision?.toUpperCase() === direction)
  );
}
type Metric = number | null;
export type ReportWindow = {
  end: string;
  change: Metric;
  spy: Metric;
  excess: Metric;
  drawdown: Metric;
  hit: boolean | null;
};
export type PerformanceData = {
  as_of: string;
  items: Array<
    Pick<TradingAnalysis, "id" | "ticker" | "published_at" | "final_decision"> & {
      reference: Metric;
      entry: Metric;
      entry_day?: string;
      windows: Record<number, ReportWindow | undefined>;
    }
  >;
};
export type ComparisonData = {
  as_of: string;
  items: Array<{
    ticker: string;
    returns: Metric[];
    pe: Metric;
    peg: Metric;
    ps: Metric;
    revenue: Metric;
    margin: Metric;
    posts: Metric;
  }>;
};
