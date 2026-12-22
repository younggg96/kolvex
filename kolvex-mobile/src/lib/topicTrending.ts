// A verbatim copy of the Web's lib/topicTrending.ts (docs/topic-trending.md); the whole file
// is compared with the Web's in tests/web-source-parity.test.ts.

export type TopicWindow = "1d" | "7d" | "30d";
export type MarketImpact = "positive" | "negative" | "neutral" | "mixed";

export const TOPIC_WINDOWS: readonly TopicWindow[] = ["1d", "7d", "30d"];
export const DEFAULT_TOPIC_WINDOW: TopicWindow = "7d";
export const IMPACT_ORDER: readonly MarketImpact[] = [
  "positive",
  "negative",
  "neutral",
  "mixed",
];

export interface TopicLabel {
  zh: string;
  en: string;
}

export interface TopicCreator {
  channel_id: string;
  channel_title: string | null;
  channel_avatar_url: string | null;
  subscriber_count: number | null;
}

export interface TrendingTopic {
  topic_key: string;
  label: TopicLabel;
  creators: number;
  previous_creators: number;
  impact: Record<MarketImpact, number>;
  latest: TopicCreator & {
    video_id: string;
    video_published_at: string;
    claim: string;
  };
}

export interface TrendingTopics {
  window: TopicWindow;
  range: { from: string; to: string };
  previous_range: { from: string; to: string };
  coverage: { creators: number; videos: number; since: string | null };
  topics: TrendingTopic[];
}

export interface TopicView extends TopicCreator {
  id: string;
  video_id: string;
  video_published_at: string;
  claim: string;
  stance: string;
  market_impact: MarketImpact;
  time_horizon: string | null;
  related_tickers: string[];
  evidence_quote: string;
}

export interface TopicViews {
  topic_key: string;
  label: TopicLabel;
  window: TopicWindow;
  views: TopicView[];
}

export function readTopicWindow(search: string): TopicWindow {
  const value = new URLSearchParams(search).get("window");
  return TOPIC_WINDOWS.includes(value as TopicWindow)
    ? (value as TopicWindow)
    : DEFAULT_TOPIC_WINDOW;
}

/** The query string for a window; the default leaves the URL clean. */
export function topicWindowSearch(window: TopicWindow): string {
  return window === DEFAULT_TOPIC_WINDOW ? "" : `?window=${window}`;
}

export type TopicChange =
  { kind: "new" } | { kind: "flat" } | { kind: "up" | "down"; count: number };

/** How the creator count moved against the period before; always shown as text, not colour. */
export function topicChange(creators: number, previous: number): TopicChange {
  if (previous === 0) return { kind: "new" };
  if (creators === previous) return { kind: "flat" };
  return creators > previous
    ? { kind: "up", count: creators - previous }
    : { kind: "down", count: previous - creators };
}

/** Bar segments for the stance split; empty impacts are left out, shares add up to 100. */
export function impactSegments(impact: Record<MarketImpact, number>) {
  const total = IMPACT_ORDER.reduce((sum, key) => sum + (impact[key] || 0), 0);
  if (!total) return [];
  return IMPACT_ORDER.filter((key) => impact[key] > 0).map((key) => ({
    key,
    count: impact[key],
    share: (impact[key] / total) * 100,
  }));
}

export function topicLabel(label: TopicLabel, locale: string): string {
  return locale.startsWith("zh") ? label.zh : label.en;
}

export function youtubeVideoHref(videoId: string): string {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
}
