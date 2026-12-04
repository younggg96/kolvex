import type { OpinionSentiment } from "./youtubeOpinionsApi";

export interface ActivityOpinion {
  id: string;
  ticker: string;
  channel_id: string;
  channel_title: string | null;
  video_title: string | null;
  video_url: string | null;
  video_published_at: string | null;
  opinion_date: string;
  sentiment: OpinionSentiment;
  summary: string | null;
  thesis: string | null;
}

export function opinionActivityKey(from: string, to: string, ticker?: string) {
  const query = new URLSearchParams({ date_from: from, date_to: to });
  if (ticker) query.set("ticker", ticker);
  return `/api/youtube-opinions/activity?${query}`;
}

export async function loadOpinionActivity(key: string, signal: AbortSignal) {
  const response = await fetch(key, { signal, cache: "no-store" });
  if (!response.ok)
    throw Object.assign(new Error("Opinion activity unavailable"), { status: response.status });
  const { opinions }: { opinions: ActivityOpinion[] } = await response.json();
  return opinions;
}

/** Use only a known, earlier publication by the same creator to mark a direction reversal. */
export function recentOpinionUpdates(rows: ActivityOpinion[], from: string, to: string) {
  const previous = new Map<string, ActivityOpinion>();
  const updates = [];
  // The endpoint returns newest first. Walking backwards also preserves its stable publication order.
  for (const opinion of [...rows].reverse()) {
    if (!opinion.opinion_date || opinion.opinion_date > to) continue;
    const key = JSON.stringify([opinion.ticker, opinion.channel_id]);
    const prior = previous.get(key);
    previous.set(key, opinion);
    const opposite =
      prior &&
      ((prior.sentiment === "bullish" && opinion.sentiment === "bearish") ||
        (prior.sentiment === "bearish" && opinion.sentiment === "bullish"));
    const earlier =
      prior &&
      (prior.opinion_date < opinion.opinion_date ||
        Date.parse(prior.video_published_at ?? "") < Date.parse(opinion.video_published_at ?? ""));
    if (opinion.opinion_date >= from) {
      updates.push({ opinion, reversalFrom: opposite && earlier ? prior : null });
    }
  }
  return updates.reverse();
}

export function opinionVideoUrl(opinion: ActivityOpinion) {
  return opinion.video_url?.startsWith("https://") ? opinion.video_url : null;
}
