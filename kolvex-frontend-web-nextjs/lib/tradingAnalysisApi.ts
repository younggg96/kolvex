import { invalidateClientCache } from "./clientCache";

/**
 * Trading Analysis API Client
 * Multi-agent trading analysis (TradingAgents integration)
 */

// ==================== Types ====================

export interface AnalysisAuthor {
  id: string;
  username?: string | null;
  full_name?: string | null;
  avatar_url?: string | null;
}

export interface TradingAnalysis {
  id: string;
  user_id?: string;
  ticker: string;
  excerpt?: string;
  excerpt_zh?: string;
  selection?: {
    day: string;
    youtube?: number;
    reddit?: number;
    x?: number;
    earnings?: number;
    event?: boolean;
    growth?: number;
    score: number;
    sources: string[];
  } | null;
  trade_date: string;
  status: "pending" | "running" | "completed" | "failed";
  selected_analysts: string[];
  llm_provider: string | null;
  deep_think_model?: string | null;
  quick_think_model?: string | null;
  market_report?: string | null;
  sentiment_report?: string | null;
  news_report?: string | null;
  fundamentals_report?: string | null;
  investment_debate?: InvestmentDebate | null;
  investment_plan?: string | null;
  trader_plan?: string | null;
  risk_debate?: RiskDebate | null;
  final_decision?: string | null;
  full_signal?: string | null;
  error_message?: string | null;
  progress_stage?: string | null;
  progress_message?: string | null;
  progress_events?: ProgressEvent[] | null;
  duration_seconds?: number | null;
  is_published?: boolean;
  published_at?: string | null;
  created_at: string;
  completed_at?: string | null;
  author?: AnalysisAuthor | null;
  /** Reader-facing text translated after the (English) research run, keyed by language. */
  translations?: Record<string, ResearchTranslation> | null;
}

/** Same shape as the translatable parts of a record; any field may be missing. */
export interface ResearchTranslation {
  full_signal?: string;
  investment_plan?: string;
  trader_plan?: string;
  market_report?: string;
  fundamentals_report?: string;
  news_report?: string;
  sentiment_report?: string;
  investment_debate?: Partial<InvestmentDebate>;
  risk_debate?: Partial<RiskDebate>;
  translated_at?: string;
}

export type ResearchTranslationStatus =
  { status: "completed"; translation: ResearchTranslation } | { status: "translating" | "missing" };

export interface InvestmentDebate {
  bull_history: string;
  bear_history: string;
  history: string;
  current_response: string;
  judge_decision: string;
}

export interface RiskDebate {
  aggressive_history: string;
  conservative_history: string;
  neutral_history: string;
  history: string;
  judge_decision: string;
}

export interface TradingAnalysisListResponse {
  items: TradingAnalysis[];
  total: number;
  limit: number;
  offset: number;
}

export interface StartAnalysisParams {
  ticker: string;
  trade_date: string;
  provider?: string;
  deep_think_model?: string;
  quick_think_model?: string;
  selected_analysts?: string[];
  max_debate_rounds?: number;
  max_risk_discuss_rounds?: number;
}

export interface ProgressEvent {
  stage: string;
  message?: string;
  node?: string;
  elapsed?: number;
  status?: string;
  decision?: string;
  final_decision?: string;
  error_message?: string;
  detail?: string;
  detail_type?: "tool_call" | "tool_result" | "thinking" | "report_preview";
}

// ==================== Helpers ====================

const API_PREFIX = "/api/trading-analysis";

async function apiRequest<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_PREFIX}${endpoint}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw Object.assign(
      new Error(errorData.error || errorData.detail || `API error: ${response.status}`),
      { status: response.status },
    );
  }

  if (options.method && options.method.toUpperCase() !== "GET") {
    invalidateClientCache(API_PREFIX);
    invalidateClientCache("/api/market/analysis-history/");
  }
  return response.json();
}

// ==================== API Functions ====================

export async function startAnalysis(params: StartAnalysisParams): Promise<TradingAnalysis> {
  return apiRequest<TradingAnalysis>("/start", {
    method: "POST",
    body: JSON.stringify(params),
  });
}

export async function getAnalysis(id: string): Promise<TradingAnalysis> {
  return apiRequest<TradingAnalysis>(`/${id}`);
}
export async function requestResearchTranslation(
  id: string,
  language: string,
): Promise<ResearchTranslationStatus> {
  return apiRequest<ResearchTranslationStatus>(`/${id}/translations/${language}`, {
    method: "POST",
  });
}

export async function getResearchTranslation(
  id: string,
  language: string,
): Promise<ResearchTranslationStatus> {
  return apiRequest<ResearchTranslationStatus>(`/${id}/translations/${language}`);
}

export async function startStockAnalysis(
  ticker: string,
  tradeDate: string,
): Promise<TradingAnalysis> {
  return apiRequest<TradingAnalysis>("/start-stock", {
    method: "POST",
    body: JSON.stringify({ ticker, trade_date: tradeDate }),
  });
}

export async function getAnalysisHistory(params?: {
  limit?: number;
  offset?: number;
  ticker?: string;
}): Promise<TradingAnalysisListResponse> {
  const searchParams = new URLSearchParams();
  if (params?.limit) searchParams.append("limit", String(params.limit));
  if (params?.offset) searchParams.append("offset", String(params.offset));
  if (params?.ticker) searchParams.append("ticker", params.ticker);

  const qs = searchParams.toString();
  return apiRequest<TradingAnalysisListResponse>(`/history${qs ? `?${qs}` : ""}`);
}

export async function deleteAnalysis(id: string): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(`/${id}`, {
    method: "DELETE",
  });
}

export async function publishAnalysis(id: string): Promise<TradingAnalysis> {
  return apiRequest<TradingAnalysis>(`/${id}/publish`, {
    method: "PATCH",
  });
}

export async function unpublishAnalysis(id: string): Promise<TradingAnalysis> {
  return apiRequest<TradingAnalysis>(`/${id}/unpublish`, {
    method: "PATCH",
  });
}

export function publishedAnalysesKey(params?: {
  limit?: number;
  offset?: number;
  ticker?: string;
}) {
  const query = new URLSearchParams();
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.offset) query.set("offset", String(params.offset));
  if (params?.ticker) query.set("ticker", params.ticker);
  return `${API_PREFIX}/published/list${query.size ? `?${query}` : ""}`;
}

export async function getPublishedAnalyses(
  params?: { limit?: number; offset?: number; ticker?: string },
  signal?: AbortSignal,
): Promise<TradingAnalysisListResponse> {
  return apiRequest<TradingAnalysisListResponse>(
    publishedAnalysesKey(params).slice(API_PREFIX.length),
    { signal },
  );
}

export async function getPublishedAnalysis(
  id: string,
  signal?: AbortSignal,
): Promise<TradingAnalysis> {
  return apiRequest<TradingAnalysis>(`/published/${id}`, { signal });
}

/**
 * Connect to SSE stream for real-time analysis progress.
 *
 * In production, EventSource connects directly to the backend (bypassing
 * the Vercel serverless proxy which buffers SSE responses). Auth is passed
 * via ?token= query param since EventSource cannot set custom headers.
 *
 * @param accessToken Supabase access_token for direct backend connection
 */
export function streamAnalysisProgress(
  id: string,
  onEvent: (event: ProgressEvent) => void,
  onError?: (error: Error) => void,
  onDone?: () => void,
  accessToken?: string,
  onConnectionChange?: (connected: boolean) => void,
): () => void {
  const backendUrl = process.env.NEXT_PUBLIC_BACKEND_API_URL;
  let url: string;

  if (accessToken && backendUrl) {
    url = `${backendUrl}/api/v1/trading-analysis/${id}/stream?token=${encodeURIComponent(accessToken)}`;
  } else {
    url = `${API_PREFIX}/${id}/stream`;
  }

  const isDirect = !!(accessToken && backendUrl);
  const proxyUrl = `${API_PREFIX}/${id}/stream`;

  console.log(
    `[SSE] connecting: direct=${isDirect}, url=${url.replace(/token=[^&]+/, "token=***")}`,
  );

  let currentSource: EventSource | null = null;
  let errorCount = 0;
  let receivedAnyData = false;
  let closed = false;
  let retriedWithProxy = false;

  const INITIAL_DATA_TIMEOUT_MS = 30_000;
  const IDLE_DATA_TIMEOUT_MS = 45_000;
  let dataTimer: ReturnType<typeof setTimeout> | null = null;

  const resetDataTimer = (timeoutMs: number) => {
    if (dataTimer) clearTimeout(dataTimer);
    if (closed) return;
    dataTimer = setTimeout(() => {
      if (!closed) {
        console.warn("[SSE] progress stream became idle, falling back to polling");
        cleanup();
        onError?.(new Error("SSE progress timeout"));
      }
    }, timeoutMs);
  };

  const cleanup = () => {
    if (closed) return;
    closed = true;
    if (dataTimer) clearTimeout(dataTimer);
    currentSource?.close();
    onConnectionChange?.(false);
  };

  const attachHandlers = (es: EventSource) => {
    es.onopen = () => {
      console.log("[SSE] connection opened");
      onConnectionChange?.(true);
    };

    es.onmessage = (event) => {
      errorCount = 0;
      receivedAnyData = true;
      resetDataTimer(IDLE_DATA_TIMEOUT_MS);
      try {
        const data: ProgressEvent = JSON.parse(event.data);
        onEvent(data);
        if (data.stage === "done") {
          cleanup();
          onDone?.();
        }
      } catch (e) {
        console.error("[SSE] parse error:", e);
      }
    };

    es.onerror = () => {
      errorCount++;
      console.warn(
        `[SSE] error #${errorCount}, readyState=${es.readyState}, ` +
          `receivedData=${receivedAnyData}, retriedProxy=${retriedWithProxy}`,
      );

      if (
        es.readyState === EventSource.CLOSED &&
        isDirect &&
        !retriedWithProxy &&
        !receivedAnyData
      ) {
        console.log("[SSE] direct failed, retrying via proxy...");
        retriedWithProxy = true;
        es.close();
        errorCount = 0;
        const proxySrc = new EventSource(proxyUrl);
        currentSource = proxySrc;
        attachHandlers(proxySrc);
        resetDataTimer(INITIAL_DATA_TIMEOUT_MS);
        return;
      }

      if (errorCount > 3 || (errorCount > 1 && !receivedAnyData)) {
        console.error(`[SSE] giving up after ${errorCount} errors`);
        cleanup();
        onError?.(new Error("SSE connection lost"));
      }
    };
  };

  currentSource = new EventSource(url);
  attachHandlers(currentSource);
  resetDataTimer(INITIAL_DATA_TIMEOUT_MS);

  return cleanup;
}
