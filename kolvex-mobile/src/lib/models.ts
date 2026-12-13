import type { ChartQuote } from "./chartQuote";
import { withSign } from "./format";
export type Quote = ChartQuote & {
  symbol: string;
  name?: string;
  currency?: string | null;
  change: number | null;
  open?: number | null;
  day_high?: number | null;
  day_low?: number | null;
  volume?: number | null;
  market_cap?: number | null;
};
export type Bar = { date: string; close: number | null };
export type Opinion = {
  id: string;
  ticker: string;
  channel_title?: string;
  channel_id?: string;
  key_points?: string[];
  risks?: string[];
  summary?: string;
  thesis?: string;
  sentiment: "bullish" | "bearish" | "neutral" | "mixed";
  opinion_date: string;
  video_id?: string;
  video_summary?: string | null;
  video_title?: string;
  video_published_at?: string;
  video_url?: string;
};
export type Dashboard = {
  latest: Opinion[];
  pagination?: {
    total: number;
    has_more: boolean;
    offset: number;
    limit: number;
  };
};
export const symbols = ["NVDA", "AAPL", "MSFT", "TSLA", "GOOGL", "AMZN"];
export const companyNames: Record<string, string> = {
  NVDA: "英伟达 Nvidia",
  AAPL: "苹果 Apple",
  MSFT: "微软 Microsoft",
  TSLA: "特斯拉 Tesla",
  GOOGL: "谷歌 Alphabet",
  AMZN: "亚马逊 Amazon",
};
export const benchmarks = ["SPY", "QQQ", "DIA"];
export function isSymbol(value: string) {
  return /^[A-Z^][A-Z0-9.^=\-]{0,19}$/.test(value);
}
export function number(value: number | null | undefined, digits = 2) {
  return value == null || !Number.isFinite(value)
    ? "—"
    : value.toLocaleString("zh-CN", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      });
}
export function percent(value: number | null | undefined) {
  return value == null || !Number.isFinite(value)
    ? "—"
    : withSign(value, (magnitude) => `${number(magnitude)}%`, { digits: 2 });
}
