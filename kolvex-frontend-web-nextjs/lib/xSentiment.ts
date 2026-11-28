/**
 * Daily X sentiment digest (x-daily.v1), built by the local X collector from the posts of
 * the tracked accounts. It reuses the Xiaohongshu page: the day is adapted to the same
 * view model, and the trend rows already come back in the same shape.
 */
import type { XhsCounts, XhsDay, XhsDaySummary, XhsStance } from "./xhsSentiment";

export const X_DAYS_PATH = "/api/x-sentiment";
export const xDayPath = (date: string) => `/api/x-sentiment/${date}`;

export interface XSource {
  post_id: string;
  url: string;
  text: string;
  author_username: string;
  published_at: string;
  likes: number | null;
  replies: number | null;
}

export interface XTopic {
  id: string;
  title: string;
  summary: string;
  stance: XhsStance;
  tickers: string[];
  heat: { posts: number; likes: number | null };
  sources: XSource[];
}

export interface XDay {
  date_pt: string;
  captured_at: string;
  sample: {
    accounts: string[];
    posts_scanned: number;
    posts_by_account: Record<string, number>;
    posts_unrelated: number;
    classified_by: "text";
  };
  sentiment: { all: XhsCounts };
  topics: XTopic[];
  rumors: {
    text: string;
    status: "unverified" | "debunked";
    tickers: string[];
    sources: XSource[];
  }[];
  limitations: string[];
}

function toSource(source: XSource) {
  return {
    note_id: source.post_id,
    url: source.url,
    title: source.text,
    author_nickname: `@${source.author_username}`,
    published_at: source.published_at,
    published_raw: null,
    comments: source.replies,
    likes: source.likes,
  };
}

/** The X day in the shape the shared day view reads. Nothing is filled in that X did not report. */
export function toDayView(day: XDay): XhsDay {
  return {
    date_pt: day.date_pt,
    captured_at: day.captured_at,
    sample: {
      keywords: day.sample.accounts,
      posts_scanned: day.sample.posts_scanned,
      posts_by_keyword: day.sample.posts_by_account,
      deep_read_posts: null,
      comments_read: null,
      classified_by: day.sample.classified_by,
      latest_window_hours: null,
    },
    sentiment: { all: day.sentiment.all, latest: null, comments: null },
    topics: day.topics.map((topic) => ({
      id: topic.id,
      title: topic.title,
      summary: topic.summary,
      stance: topic.stance,
      tickers: topic.tickers,
      heat: { posts: topic.heat.posts, comments: null, likes: topic.heat.likes },
      excerpts: [],
      sources: topic.sources.map(toSource),
    })),
    rumors: day.rumors.map((rumor) => ({ ...rumor, sources: rumor.sources.map(toSource) })),
    limitations: day.limitations,
  };
}

export class XSentimentNotFound extends Error {
  constructor() {
    super("No digest for this date");
  }
}

async function readJson<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal, cache: "no-store" });
  if (response.status === 404) throw new XSentimentNotFound();
  if (!response.ok) throw new Error("X sentiment unavailable");
  return response.json();
}

export async function readXDays(signal: AbortSignal): Promise<XhsDaySummary[]> {
  const data = await readJson<{ days: XhsDaySummary[] }>(X_DAYS_PATH, signal);
  return data.days;
}

export function readXDay(date: string) {
  return async (signal: AbortSignal) => toDayView(await readJson<XDay>(xDayPath(date), signal));
}
