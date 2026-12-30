import type { OpinionSentiment } from "./youtubeOpinionsApi";

/** One creator's newest view on a stock in the window. */
export interface ThemeOpinionView {
  id: string;
  channel_id: string;
  channel_title: string | null;
  channel_avatar_url: string | null;
  video_id: string | null;
  video_published_at: string;
  sentiment: OpinionSentiment | null;
  summary: string | null;
}

export interface ThemeOpinionStock {
  ticker: string;
  creators: number;
  opinions: number;
  /** One vote per creator; mixed counts as neutral. */
  distribution: { bullish: number; bearish: number; neutral: number };
  /** Newest first, one per creator. */
  views: ThemeOpinionView[];
}

export interface ThemeOpinions {
  theme: string;
  range: { from: string; to: string };
  creators: number;
  stocks: ThemeOpinionStock[];
}
