// YouTube opinion activity for 我的关注动态. `recentOpinionUpdates` and `opinionVideoUrl` are
// verbatim copies of the Web's lib/opinionActivity.ts (checked by tests/web-source-parity.test.ts);
// the request calls FastAPI directly.
import { apiRequest } from "./http";

export interface ActivityOpinion {
  id: string;
  ticker: string;
  channel_id: string;
  channel_title: string | null;
  video_title: string | null;
  video_url: string | null;
  video_published_at: string | null;
  opinion_date: string;
  sentiment: "bullish" | "bearish" | "neutral" | "mixed";
  summary: string | null;
  thesis: string | null;
}

/** Opinions published from `from` to `to` (New York days); the endpoint is public. */
export async function loadOpinionActivity(
  from: string,
  to: string,
  signal: AbortSignal,
  ticker?: string,
) {
  const query = new URLSearchParams({ date_from: from, date_to: to });
  if (ticker) query.set("ticker", ticker);
  const { opinions } = await apiRequest<{ opinions: ActivityOpinion[] }>(
    `/youtube-opinions/activity?${query}`,
    { signal },
  );
  if (!Array.isArray(opinions)) throw new Error("观点数据格式无效。");
  return opinions;
}

/** Use only a known, earlier publication by the same creator to mark a direction reversal. */
export function recentOpinionUpdates(
  rows: ActivityOpinion[],
  from: string,
  to: string,
) {
  const previous = new Map<string, ActivityOpinion>();
  const updates = [];
  const ordered = [...rows].sort(
    (left, right) =>
      left.opinion_date.localeCompare(right.opinion_date) ||
      (Date.parse(left.video_published_at ?? "") || 0) -
        (Date.parse(right.video_published_at ?? "") || 0),
  );
  for (const opinion of ordered) {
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
        Date.parse(prior.video_published_at ?? "") <
          Date.parse(opinion.video_published_at ?? ""));
    if (opinion.opinion_date >= from) {
      updates.push({
        opinion,
        reversalFrom: opposite && earlier ? prior : null,
      });
    }
  }
  return updates.reverse();
}

export function opinionVideoUrl(opinion: ActivityOpinion) {
  return opinion.video_url?.startsWith("https://") ? opinion.video_url : null;
}
