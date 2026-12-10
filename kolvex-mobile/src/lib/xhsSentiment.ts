// Daily Xiaohongshu sentiment digest (one per Pacific date). The types and every function
// except the requests are verbatim copies of the Web's lib/xhsSentiment.ts (checked by
// tests/web-source-parity.test.ts). The App calls FastAPI directly, so a missing day is
// read as `null` rather than a thrown XhsNotFound (useResource only keeps error text).
import { ApiError, apiRequest } from "./http";

/** Bearish to bullish, the order bars and legends always use. */
export const XHS_STANCES = [
  { key: "fear_panic", en: "Fear", zh: "恐慌" },
  { key: "bearish", en: "Bearish", zh: "看空" },
  { key: "neutral", en: "Neutral", zh: "中性" },
  { key: "mixed_cautious_buy", en: "Mixed", zh: "分歧" },
  { key: "bullish", en: "Bullish", zh: "看多" },
] as const;

export type XhsStance = (typeof XHS_STANCES)[number]["key"];
export type XhsCounts = Record<XhsStance, number>;

export interface XhsSource {
  note_id: string;
  url: string;
  title: string;
  author_nickname: string | null;
  published_at: string | null;
  published_raw: string | null;
  comments: number | null;
  /** X sources only: like count at collection time. */
  likes?: number | null;
}

export interface XhsTopic {
  id: string;
  title: string;
  summary: string;
  stance: XhsStance;
  tickers: string[];
  /** likes is X only: summed like counts, null when any was not shown. */
  heat: { posts: number; comments: number | null; likes?: number | null };
  excerpts: { text: string; likes: number | null }[];
  sources: XhsSource[];
}

export interface XhsRumor {
  text: string;
  status: "unverified" | "debunked";
  tickers: string[];
  sources: XhsSource[];
}

export interface XhsSample {
  keywords: string[];
  posts_scanned: number;
  posts_by_keyword: Record<string, number> | null;
  deep_read_posts: number | null;
  comments_read: number | null;
  classified_by: "title" | "body" | "text";
  latest_window_hours: number | null;
}

export interface XhsDay {
  date_pt: string;
  captured_at: string;
  sample: XhsSample;
  sentiment: {
    all: XhsCounts;
    latest: XhsCounts | null;
    comments: XhsCounts | null;
  };
  topics: XhsTopic[];
  rumors: XhsRumor[];
  limitations: string[];
}

export interface XhsDaySummary {
  date_pt: string;
  captured_at: string;
  posts_scanned: number;
  classified_by: "title" | "body" | "text";
  latest_window_hours: number | null;
  sentiment: { all: XhsCounts; latest: XhsCounts | null };
}

export function stanceLabel(key: XhsStance, locale: "en" | "zh") {
  const stance = XHS_STANCES.find((item) => item.key === key);
  return stance ? stance[locale] : key;
}

export function countsTotal(counts: XhsCounts) {
  return XHS_STANCES.reduce((sum, { key }) => sum + (counts[key] ?? 0), 0);
}

/** Whole-percent shares that always add up to 100 (largest remainder). */
export function stanceShares(counts: XhsCounts): XhsCounts {
  const total = countsTotal(counts);
  const shares = Object.fromEntries(
    XHS_STANCES.map(({ key }) => [key, 0]),
  ) as XhsCounts;
  if (total === 0) return shares;
  const raw = XHS_STANCES.map(({ key }) => ({
    key,
    value: (counts[key] / total) * 100,
  }));
  raw.forEach(({ key, value }) => (shares[key] = Math.floor(value)));
  let left = 100 - raw.reduce((sum, { key }) => sum + shares[key], 0);
  [...raw]
    .sort(
      (a, b) => b.value - Math.floor(b.value) - (a.value - Math.floor(a.value)),
    )
    .forEach(({ key }) => {
      if (left > 0) {
        shares[key] += 1;
        left -= 1;
      }
    });
  return shares;
}

/**
 * The largest band, stated as a fact ("most posts: bearish"). Ties are reported
 * as no single dominant band instead of picking one.
 */
export function dominantStance(counts: XhsCounts): XhsStance | null {
  const total = countsTotal(counts);
  if (total === 0) return null;
  const top = Math.max(...XHS_STANCES.map(({ key }) => counts[key]));
  const leaders = XHS_STANCES.filter(({ key }) => counts[key] === top);
  return leaders.length === 1 ? leaders[0].key : null;
}

/** Fear and bearish together, the share the page reads as "negative". */
export function negativeCount(counts: XhsCounts) {
  return counts.fear_panic + counts.bearish;
}

/** Previous and next imported dates around `date`, from a newest-first list. */
export function neighbours(days: { date_pt: string }[], date: string) {
  const index = days.findIndex((day) => day.date_pt === date);
  if (index < 0) return { older: null, newer: null };
  return {
    older: days[index + 1]?.date_pt ?? null,
    newer: index > 0 ? days[index - 1].date_pt : null,
  };
}

export function isIsoDate(value: string | null): value is string {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
}

/** The day's digest, or `null` when nothing was imported for that date (404). */
export async function readDigest<T>(
  path: string,
  signal: AbortSignal,
): Promise<T | null> {
  try {
    return await apiRequest<T>(path, { signal });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export async function readXhsDays(
  signal: AbortSignal,
): Promise<XhsDaySummary[]> {
  const data = await apiRequest<{ days: XhsDaySummary[] }>(
    "/xhs-sentiment/days?limit=30",
    { signal },
  );
  return Array.isArray(data?.days) ? data.days : [];
}

export function readXhsDay(date: string) {
  return (signal: AbortSignal) =>
    readDigest<XhsDay>(`/xhs-sentiment/days/${date}`, signal);
}

/**
 * Whether a reader can open this source. Xiaohongshu refuses note pages opened
 * without xsec_token (error 300031), so older imports without one are shown
 * without a link rather than as a dead one. xhslink.com short links carry it.
 */
export function canOpenXhsSource(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  if (parsed.hostname === "xhslink.com") return true;
  return Boolean(parsed.searchParams.get("xsec_token")?.trim());
}

/** Daily-bar window that covers every digest date plus the close before the first one. */
export function marketWindow(
  dates: string[],
): { start: string; end: string } | null {
  const valid = dates.filter(isIsoDate).sort();
  if (!valid.length) return null;
  const shift = (iso: string, days: number) => {
    const time = Date.parse(`${iso}T12:00:00Z`) + days * 86_400_000;
    return new Date(time).toISOString().slice(0, 10);
  };
  // Ten calendar days back always reaches the previous trading close, even across long holidays.
  return {
    start: shift(valid[0], -10),
    end: shift(valid[valid.length - 1], 1),
  };
}

/**
 * Close-to-close % change for each trading date (YYYY-MM-DD, the bar's own exchange date).
 * The first bar has no previous close, so it gets no change; non-trading dates are simply absent.
 */
export function dailyChanges(
  bars: { date: string; close: number }[],
): Record<string, number> {
  const ordered = bars
    .map((bar) => ({ date: bar.date.slice(0, 10), close: bar.close }))
    .filter(
      (bar) =>
        isIsoDate(bar.date) && Number.isFinite(bar.close) && bar.close > 0,
    )
    .sort((a, b) => a.date.localeCompare(b.date));
  const changes: Record<string, number> = {};
  for (let i = 1; i < ordered.length; i++) {
    if (ordered[i].date === ordered[i - 1].date) continue;
    changes[ordered[i].date] =
      (ordered[i].close / ordered[i - 1].close - 1) * 100;
  }
  return changes;
}
