// Polymarket technology-stock events. The types are the Web's lib/polymarketTech.ts; the App
// reads FastAPI directly instead of the Next.js proxy.
import { apiRequest } from "./http";

export interface TechPredictionMarket {
  id: string;
  question: string;
  event_title: string;
  symbols: string[];
  source_url: string;
  outcomes: { label: string; probability: number | null }[];
  volume_24h_usd: number | null;
  ends_at: string | null;
  source_updated_at: string | null;
  fetched_at: string;
  status: "ready" | "stale";
}

export interface PolymarketTechSnapshot {
  status: "ready" | "partial" | "stale" | "unavailable" | "pending";
  markets: TechPredictionMarket[];
  fetched_at: string | null;
  failed_symbols: string[];
  limited_symbols: string[];
  tracked_symbols: string[];
  refresh_minutes: number;
}

/** The backend's ranked snapshot (collected every 15 minutes); signed-in users only. */
export async function readPolymarketTech(user: string, signal: AbortSignal) {
  const data = await apiRequest<PolymarketTechSnapshot>(
    "/market/polymarket-tech",
    { authenticated: true, expectedUser: user, signal, timeout: 60_000 },
  );
  if (!Array.isArray(data?.markets))
    throw new Error("预测事件数据格式异常，请重试。");
  return data;
}
