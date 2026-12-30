import { invalidateClientCache, subscribeClientCache } from "./clientCache";
import type { CreatorDistillation } from "./creatorDistillation";
import type { OpinionOutcomes } from "./opinionOutcome";
import type {
  CreatorOpinions,
  CreatorReview,
  OpinionReview,
  ReviewBinOpinions,
  ReviewCreators,
} from "@/lib/opinionReview";
import type { VideoOpinionGroup } from "./youtubeVideoHistory";
import type { OpinionDigest } from "./briefCreatorViews";
import type { ThemeOpinions } from "./themeOpinions";
import type { TopicViews, TopicWindow, TrendingTopics } from "./topicTrending";

export type OpinionSentiment = "bullish" | "bearish" | "neutral" | "mixed";

export interface YouTubeOpinionSummary {
  total_opinions: number;
  total_stocks: number;
  total_creators: number;
  bullish_count: number;
  bearish_count: number;
  neutral_count: number;
  avg_score: number;
  latest_opinion_at?: string | null;
}

export interface YouTubeStockSummary {
  ticker: string;
  company_name?: string | null;
  total_opinions: number;
  creator_count: number;
  bullish_count: number;
  bearish_count: number;
  neutral_count: number;
  avg_score: number;
  avg_confidence?: number | null;
  latest_opinion_at?: string | null;
  creator_distribution?: {
    bullish: number;
    neutral: number;
    bearish: number;
    total: number;
    from: string;
    to: string;
  };
  discussion_heat?: { recent: number; previous: number; from: string; to: string };
  latest_evidence?: {
    id: string;
    channel_id?: string | null;
    channel_title?: string | null;
    video_id?: string | null;
    video_url?: string | null;
    video_published_at?: string | null;
    opinion_date?: string | null;
    summary?: string | null;
    thesis?: string | null;
    sentiment?: OpinionSentiment | null;
  };
}

export interface YouTubeCreatorSummary {
  channel_id: string;
  channel_title?: string | null;
  channel_handle?: string | null;
  channel_avatar_url?: string | null;
  channel_url?: string | null;
  description?: string | null;
  country?: string | null;
  channel_published_at?: string | null;
  subscriber_count?: number | null;
  hidden_subscriber_count?: boolean;
  video_count?: number | null;
  view_count?: number | null;
  profile_source?: "youtube" | "imported";
  profile_status?:
    "available" | "imported" | "not_configured" | "unavailable" | "not_found" | "invalid_identity";
  profile_updated_at?: string | null;
  total_opinions: number;
  bullish_count: number;
  bearish_count: number;
  neutral_count: number;
  avg_score: number;
  top_tickers: Array<{ ticker: string; count: number }>;
  latest_opinion_at?: string | null;
}

export interface YouTubeDailySummary {
  date: string;
  total: number;
  bullish_count: number;
  bearish_count: number;
  neutral_count: number;
  avg_score: number;
}

export interface YouTubeDailyChange {
  ticker: string;
  current_date: string;
  current_score: number;
  previous_date?: string | null;
  previous_score?: number | null;
  change?: number | null;
  opinion_count: number;
}

export interface YouTubeOpinion {
  id: string;
  video_id: string;
  video_title?: string | null;
  video_summary?: string | null;
  video_url?: string | null;
  thumbnail_url?: string | null;
  video_published_at?: string | null;
  channel_id: string;
  channel_title?: string | null;
  channel_handle?: string | null;
  channel_url?: string | null;
  channel_avatar_url?: string | null;
  ticker: string;
  company_name?: string | null;
  sentiment: OpinionSentiment;
  direction_score: number;
  confidence?: number | null;
  time_horizon?: string | null;
  thesis?: string | null;
  summary?: string | null;
  key_points?: string[];
  risks?: string[];
  price_targets?: unknown[];
  opinion_date: string;
  analyzed_at?: string | null;
  source_model?: string | null;
  created_at: string;
}

export interface YouTubeOpinionFilters {
  tickers: string[];
  creators: Array<{
    channel_id: string;
    channel_title?: string | null;
    channel_handle?: string | null;
    channel_avatar_url?: string | null;
  }>;
}

export interface YouTubeOpinionDashboard {
  summary: YouTubeOpinionSummary;
  stocks: YouTubeStockSummary[];
  creators: YouTubeCreatorSummary[];
  daily: YouTubeDailySummary[];
  changes: YouTubeDailyChange[];
  latest: YouTubeOpinion[];
  latest_videos?: VideoOpinionGroup[];
  filters: YouTubeOpinionFilters;
  pagination?: { offset: number; limit: number; total: number; has_more: boolean };
}

export interface YouTubeOpinionDashboardParams {
  ticker?: string;
  channel_id?: string;
  sentiment?: string;
  date_from?: string;
  date_to?: string;
  limit?: number;
  offset?: number;
}

const API_PREFIX = "/api/youtube-opinions";

export interface YouTubeVideoFeed {
  videos: VideoOpinionGroup[];
  pagination: { offset: number; limit: number; total: number; has_more: boolean };
}

export function getYouTubeVideoFeed(limit = 20, offset = 0, signal?: AbortSignal) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(abort, 20_000);
  return apiRequest<YouTubeVideoFeed>(`/videos?limit=${limit}&offset=${offset}`, {
    signal: controller.signal,
  }).finally(() => {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  });
}
const dashboardCache = new Map<
  string,
  { expires: number; data?: YouTubeOpinionDashboard; request: Promise<YouTubeOpinionDashboard> }
>();
const dashboardCacheMs = 60_000;
const dashboardSnapshotMs = 15 * 60_000;
const dashboardStorageKey = "kolvex:public-youtube-dashboard:v1";
type DashboardSnapshot = { expires: number; data: YouTubeOpinionDashboard };

// Only this public, account-independent endpoint is persisted. Private API reads
// continue to use memory only. Storage failures must never break navigation.
function readDashboardSnapshots(): Record<string, DashboardSnapshot> {
  if (typeof window === "undefined") return {};
  try {
    const stored = JSON.parse(window.sessionStorage.getItem(dashboardStorageKey) || "{}");
    if (!stored || typeof stored !== "object" || Array.isArray(stored)) return {};
    return Object.fromEntries(
      Object.entries(stored).filter(([key, value]) => {
        const entry = value as DashboardSnapshot | null;
        return (
          key.startsWith("/dashboard") &&
          entry &&
          Number.isFinite(entry.expires) &&
          entry.expires + dashboardSnapshotMs - dashboardCacheMs > Date.now() &&
          entry.data &&
          typeof entry.data === "object"
        );
      }),
    ) as Record<string, DashboardSnapshot>;
  } catch {
    return {};
  }
}

function saveDashboardSnapshot(key: string, snapshot?: DashboardSnapshot) {
  if (typeof window === "undefined") return;
  try {
    const snapshots = readDashboardSnapshots();
    delete snapshots[key];
    if (snapshot) snapshots[key] = snapshot;
    window.sessionStorage.setItem(
      dashboardStorageKey,
      JSON.stringify(Object.fromEntries(Object.entries(snapshots).slice(-40))),
    );
  } catch {
    /* Disabled storage or quota exceeded: retain the in-memory cache. */
  }
}
subscribeClientCache((prefix) => {
  if (!prefix) dashboardCache.clear();
});

export function clearYouTubeDashboardCache() {
  dashboardCache.clear();
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.removeItem(dashboardStorageKey);
    } catch {
      /* Storage may be disabled. */
    }
  }
  invalidateClientCache(API_PREFIX);
}

async function apiRequest<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_PREFIX}${endpoint}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw Object.assign(new Error(data.error || data.detail || `API error: ${response.status}`), {
      status: response.status,
    });
  }

  if (options.method && options.method.toUpperCase() !== "GET") clearYouTubeDashboardCache();
  return data as T;
}

function dashboardEndpoint(params: YouTubeOpinionDashboardParams) {
  const searchParams = new URLSearchParams();
  if (params.ticker) searchParams.set("ticker", params.ticker);
  if (params.channel_id) searchParams.set("channel_id", params.channel_id);
  if (params.sentiment) searchParams.set("sentiment", params.sentiment);
  if (params.date_from) searchParams.set("date_from", params.date_from);
  if (params.date_to) searchParams.set("date_to", params.date_to);
  if (params.limit) searchParams.set("limit", String(params.limit));
  if (params.offset) searchParams.set("offset", String(params.offset));

  const qs = searchParams.toString();
  return `/dashboard${qs ? `?${qs}` : ""}`;
}

export function getCachedYouTubeOpinionDashboard(params: YouTubeOpinionDashboardParams = {}) {
  if (typeof window === "undefined") return undefined;
  const key = dashboardEndpoint(params);
  const entry = dashboardCache.get(key);
  if (entry?.data && entry.expires + dashboardSnapshotMs - dashboardCacheMs > Date.now())
    return entry.data;
  return readDashboardSnapshots()[key]?.data;
}

export function getYouTubeOpinionDashboard(
  params: YouTubeOpinionDashboardParams = {},
): Promise<YouTubeOpinionDashboard> {
  const key = dashboardEndpoint(params);
  const inBrowser = typeof window !== "undefined";
  const cached = inBrowser ? dashboardCache.get(key) : undefined;
  if (cached && cached.expires > Date.now()) return cached.request;
  const snapshot = inBrowser ? readDashboardSnapshots()[key] : undefined;
  if (snapshot && snapshot.expires > Date.now()) return Promise.resolve(snapshot.data);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  const request = apiRequest<YouTubeOpinionDashboard>(key, { signal: controller.signal })
    .then((data) => {
      const entry = dashboardCache.get(key);
      if (entry?.request === request) {
        entry.data = data;
        entry.expires = Date.now() + dashboardCacheMs;
        saveDashboardSnapshot(key, { expires: entry.expires, data });
      }
      return data;
    })
    .catch((error) => {
      if (dashboardCache.get(key)?.request === request) {
        if ([401, 403, 404].includes(error?.status)) {
          dashboardCache.delete(key);
          saveDashboardSnapshot(key);
        } else if (cached?.data || snapshot?.data) {
          // Keep a readable stale snapshot, but allow the next attempt to retry.
          dashboardCache.set(key, {
            expires: cached?.expires ?? snapshot!.expires,
            data: cached?.data ?? snapshot?.data,
            request,
          });
        } else dashboardCache.delete(key);
      }
      throw error;
    })
    .finally(() => clearTimeout(timeout));
  if (inBrowser) {
    if (dashboardCache.size >= 40 && !dashboardCache.has(key))
      dashboardCache.delete(dashboardCache.keys().next().value!);
    dashboardCache.set(key, {
      expires: Date.now() + dashboardCacheMs,
      data: cached?.data ?? snapshot?.data,
      request,
    });
  }
  return request;
}

export interface YouTubeStockDetail {
  ticker: string;
  opinions: YouTubeOpinion[];
}

/** Every opinion on one ticker (unpaginated), for plotting calls on the price chart. */
export async function getYouTubeStockDetail(
  ticker: string,
  params: Pick<YouTubeOpinionDashboardParams, "date_from" | "date_to"> = {},
  signal?: AbortSignal,
): Promise<YouTubeStockDetail> {
  const searchParams = new URLSearchParams();
  if (params.date_from) searchParams.set("date_from", params.date_from);
  if (params.date_to) searchParams.set("date_to", params.date_to);
  const qs = searchParams.toString();
  return apiRequest<YouTubeStockDetail>(
    `/stocks/${encodeURIComponent(ticker)}${qs ? `?${qs}` : ""}`,
    { signal },
  );
}

/** How the stock moved after each stored opinion on it; 503 when prices are unavailable. */
export async function getYouTubeStockOutcomes(
  ticker: string,
  signal?: AbortSignal,
): Promise<OpinionOutcomes> {
  return apiRequest<OpinionOutcomes>(`/stocks/${encodeURIComponent(ticker)}/outcomes`, { signal });
}

/** Topics the most creators discussed in the window; 503 before topic views are deployed. */
export async function getTrendingTopics(
  window: TopicWindow,
  signal?: AbortSignal,
): Promise<TrendingTopics> {
  return apiRequest<TrendingTopics>(`/topics/trending?window=${window}`, { signal });
}

/** Each creator's newest view on one topic in the window. */
export async function getTopicViews(
  topicKey: string,
  window: TopicWindow,
  signal?: AbortSignal,
): Promise<TopicViews> {
  return apiRequest<TopicViews>(`/topics/${encodeURIComponent(topicKey)}/views?window=${window}`, {
    signal,
  });
}

/** Top topics and stocks creators discussed in the 24 hours before `until` (a daily brief). */
export async function getOpinionDigest(
  until: string,
  signal?: AbortSignal,
): Promise<OpinionDigest> {
  return apiRequest<OpinionDigest>(`/digest?until=${encodeURIComponent(until)}`, { signal });
}

/** Creators' newest views on each stock of a heatmap theme over the last 30 days. */
export async function getThemeOpinions(
  theme: string,
  signal?: AbortSignal,
): Promise<ThemeOpinions> {
  return apiRequest<ThemeOpinions>(`/themes/${encodeURIComponent(theme)}`, { signal });
}

/** How stocks moved after bullish / bearish opinions across all opinions; 503 while first built. */
export async function getYouTubeOpinionReview(signal?: AbortSignal): Promise<OpinionReview> {
  return apiRequest<OpinionReview>("/review", { signal });
}

/** The opinions behind one bar of the review histogram (query from `binQuery`). */
export async function getYouTubeReviewBin(
  query: string,
  signal?: AbortSignal,
): Promise<ReviewBinOpinions> {
  return apiRequest<ReviewBinOpinions>(`/review/opinions?${query}`, { signal });
}

/** One creator's price-after-opinion card, behind the sample and time-span gates. */
export async function getYouTubeCreatorReview(
  channelId: string,
  signal?: AbortSignal,
): Promise<CreatorReview> {
  return apiRequest<CreatorReview>(`/creators/${encodeURIComponent(channelId)}/review`, { signal });
}

/** The creator's latest distilled profile and any newer generation run. */
export function getCreatorDistillation(channelId: string, signal?: AbortSignal) {
  return apiRequest<CreatorDistillation>(
    `/creators/${encodeURIComponent(channelId)}/distillation`,
    { signal },
  );
}

/** Admin only: starts one paid model run in the background; poll the GET for the result. */
export function startCreatorDistillation(channelId: string) {
  return apiRequest<{ status: "running"; started_at: string | null }>(
    `/creators/${encodeURIComponent(channelId)}/distillation`,
    { method: "POST", body: "{}" },
  );
}

/** Creators with scored opinions, for the review page's picker. */
export async function getYouTubeReviewCreators(signal?: AbortSignal): Promise<ReviewCreators> {
  return apiRequest<ReviewCreators>("/review/creators", { signal });
}

/** One creator's opinions, each with the stock and benchmark move after 5 and 20 sessions. */
export async function getYouTubeReviewCreatorOpinions(
  channelId: string,
  signal?: AbortSignal,
): Promise<CreatorOpinions> {
  return apiRequest<CreatorOpinions>(`/review/creators/${encodeURIComponent(channelId)}`, {
    signal,
  });
}

export type YouTubeImportBody = Record<string, unknown> | Record<string, unknown>[];

export interface YouTubeImportResult {
  success: boolean;
  inserted_count: number;
  video_count: number;
  videos: Array<{
    video_id: string;
    video_title: string;
    channel_title: string;
    tickers: string[];
  }>;
  corrected_channels?: Array<{ video_id: string; from: string; to: string }>;
}

export async function uploadYouTubeOpinionPayload(
  payload: YouTubeImportBody,
): Promise<YouTubeImportResult> {
  return apiRequest("/upload", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getYouTubeCreatorProfile(channelId: string) {
  return apiRequest<YouTubeCreatorSummary>(`/creators/${encodeURIComponent(channelId)}/profile`);
}

export interface CreatorLatestVideo {
  creator: Pick<
    YouTubeCreatorSummary,
    "channel_id" | "channel_title" | "channel_handle" | "channel_avatar_url" | "channel_url"
  > | null;
  video:
    | (Pick<
        YouTubeOpinion,
        "video_id" | "video_title" | "video_url" | "video_published_at" | "opinion_date"
      > & {
        /** Whole-video summary; the share UI copies it from the opinion rows when included. */
        video_summary?: string | null;
      })
    | null;
  opinions: YouTubeOpinion[];
}

export function getCreatorLatestVideo(channelId: string, signal?: AbortSignal) {
  return apiRequest<CreatorLatestVideo>(`/creators/${encodeURIComponent(channelId)}/latest-video`, {
    signal,
  });
}

export function getCreatorVideo(channelId: string, videoId: string, signal?: AbortSignal) {
  return apiRequest<CreatorLatestVideo>(
    `/creators/${encodeURIComponent(channelId)}/videos/${encodeURIComponent(videoId)}`,
    { signal },
  );
}

export type YouTubeCreatorUpdate = Pick<
  YouTubeCreatorSummary,
  "channel_title" | "channel_handle" | "channel_url" | "channel_avatar_url"
>;

export function getAdminYouTubeCreators() {
  return apiRequest<{ creators: YouTubeCreatorSummary[] }>("/creators");
}

export function updateYouTubeCreator(channelId: string, values: YouTubeCreatorUpdate) {
  return apiRequest<{ success: boolean; creator: YouTubeCreatorSummary }>(
    `/creators/${encodeURIComponent(channelId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(values),
    },
  );
}

/** Permanently removes the creator with every stored video, opinion and distilled profile. */
export function deleteYouTubeCreator(channelId: string) {
  return apiRequest<{ success: boolean; channel_id: string; videos: number; opinions: number }>(
    `/creators/${encodeURIComponent(channelId)}`,
    {
      method: "DELETE",
    },
  );
}

export interface YouTubeOpinionWrite {
  ticker: string;
  company_name?: string | null;
  sentiment: OpinionSentiment;
  direction_score?: number | null;
  confidence?: number | null;
  time_horizon?: string | null;
  thesis?: string | null;
  summary: string;
  key_points: string[];
  risks: string[];
  price_targets: Array<{ label?: string | null; value: number }>;
  opinion_date?: string | null;
  video_title?: string | null;
  video_url?: string | null;
  video_published_at?: string | null;
}

export function getCreatorOpinions(channelId: string) {
  return apiRequest<{ opinions: YouTubeOpinion[] }>(
    `/creators/${encodeURIComponent(channelId)}/opinions`,
  );
}

export function createCreatorOpinion(channelId: string, values: YouTubeOpinionWrite) {
  return apiRequest<{ success: boolean; opinion: YouTubeOpinion }>(
    `/creators/${encodeURIComponent(channelId)}/opinions`,
    {
      method: "POST",
      body: JSON.stringify(values),
    },
  );
}

export function updateYouTubeOpinion(opinionId: string, values: YouTubeOpinionWrite) {
  return apiRequest<{ success: boolean; opinion: YouTubeOpinion }>(
    `/opinions/${encodeURIComponent(opinionId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(values),
    },
  );
}

export function deleteYouTubeOpinion(opinionId: string) {
  return apiRequest<{ success: boolean; id: string }>(
    `/opinions/${encodeURIComponent(opinionId)}`,
    {
      method: "DELETE",
    },
  );
}

export interface YouTubeUntrackedUpload {
  video_id: string;
  title?: string | null;
  published_at?: string | null;
}

export interface YouTubeUploadCoverage {
  channel_id: string;
  status: "available" | "not_configured" | "unavailable" | "not_found" | "invalid_identity";
  since?: string | null;
  checked_count: number;
  untracked_count: number;
  truncated: boolean;
  latest_video_id?: string | null;
  latest_published_at?: string | null;
  untracked: YouTubeUntrackedUpload[];
}

export interface YouTubeUploadCoverageReport {
  status: "available" | "not_configured" | "unavailable";
  creators: YouTubeUploadCoverage[];
}

export function getYouTubeUploadCoverage() {
  return apiRequest<YouTubeUploadCoverageReport>("/coverage");
}

export interface YouTubeImportVideoPreview {
  index: number;
  video_id: string;
  video_title: string;
  video_summary?: string | null;
  channel_title: string;
  count: number;
  opinions: Pick<
    YouTubeOpinion,
    "ticker" | "sentiment" | "direction_score" | "confidence" | "summary" | "opinion_date"
  >[];
}

export interface YouTubeImportPreview {
  video_count: number;
  count: number;
  videos: YouTubeImportVideoPreview[];
  superseded?: Array<{ index: number; by: number }>;
  errors: Array<{ index: number; message: string }>;
}

export function validateYouTubeOpinionPayload(payload: YouTubeImportBody) {
  return apiRequest<YouTubeImportPreview>("/validate", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
