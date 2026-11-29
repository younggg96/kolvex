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

export async function getPolymarketTech(signal: AbortSignal): Promise<PolymarketTechSnapshot> {
  const response = await fetch("/api/market/polymarket-tech", { signal, cache: "no-store" });
  if (!response.ok)
    throw Object.assign(new Error("Polymarket unavailable"), { status: response.status });
  const data = await response.json();
  if (!Array.isArray(data?.markets)) throw new Error("Invalid Polymarket snapshot");
  return data;
}
