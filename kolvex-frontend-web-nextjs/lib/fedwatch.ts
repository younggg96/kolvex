export interface FedWatchSnapshot {
  status: "ready" | "stale" | "unavailable" | "pending";
  as_of: string | null;
  fetched_at: string | null;
  meeting_date?: string;
  decision_at?: string;
  current_target?: { lower_bp: number; upper_bp: number };
  probabilities: {
    cut: number;
    cut_25: number;
    cut_50_plus: number;
    unchanged: number;
    hike: number;
  } | null;
  outcomes: { lower_bp: number; upper_bp: number; probability: number }[];
}

export async function getFedWatch(signal: AbortSignal): Promise<FedWatchSnapshot> {
  const response = await fetch("/api/market/fedwatch", { signal, cache: "no-store" });
  if (!response.ok)
    throw Object.assign(new Error("FedWatch unavailable"), { status: response.status });
  return response.json();
}
