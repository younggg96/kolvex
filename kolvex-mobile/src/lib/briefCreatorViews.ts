// Copied from the Web's lib/briefCreatorViews.ts (docs/brief-creator-views.md); the parity
// test compares each declaration. Not copied: youtubeStockHref, a Web-only route.
import type { BriefType } from "./contentTypes";
import type { TrendingTopic } from "./topicTrending";

/**
 * Each edition's reference time (America/New_York) on the brief's own date. The window of
 * creator opinions ends here, so an old issue shows what creators said before it was published.
 * Weekend briefs are stored as evening issues and use 17:00. See docs/brief-creator-views.md.
 */
export const EDITION_TIME_ET: Record<BriefType, string> = {
  morning: "08:30",
  intraday: "12:30",
  evening: "17:00",
};

export interface DigestStock {
  ticker: string;
  company_name: string | null;
  creators: number;
  opinions: number;
  distribution: { bullish: number; bearish: number; neutral: number };
  latest: {
    channel_id: string;
    channel_title: string | null;
    channel_avatar_url?: string | null;
    video_id: string | null;
    video_published_at: string;
    sentiment: string | null;
    summary: string | null;
  };
}

export interface OpinionDigest {
  range: { from: string; to: string };
  coverage: { creators: number; videos: number; topics_since: string | null };
  /** Null when topic views are not available yet; the stocks still show. */
  topics: TrendingTopic[] | null;
  stocks: DigestStock[];
}

const NEW_YORK = "America/New_York";

/** Minutes New York is ahead of UTC at this instant (negative: −240 in summer, −300 in winter). */
function newYorkOffset(instant: number): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: NEW_YORK,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    })
      .formatToParts(new Date(instant))
      .map((part) => [part.type, part.value]),
  );
  const local = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
  );
  return Math.round((local - instant) / 60_000);
}

/** The UTC instant of a New York wall-clock time, across daylight-saving changes. */
export function newYorkTimeToUtc(date: string, time: string): Date | null {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const clock = /^(\d{2}):(\d{2})$/.exec(time);
  if (!day || !clock) return null;
  const wall = Date.UTC(
    Number(day[1]),
    Number(day[2]) - 1,
    Number(day[3]),
    Number(clock[1]),
    Number(clock[2]),
  );
  let instant = wall - newYorkOffset(wall) * 60_000;
  // The first guess can land across a DST change; one correction settles it.
  instant = wall - newYorkOffset(instant) * 60_000;
  return Number.isNaN(instant) ? null : new Date(instant);
}

/** The window end for a brief, as the `until` the digest endpoint takes (UTC, Z). */
export function briefDigestUntil(brief: {
  type: BriefType;
  date: string;
}): string | null {
  const instant = newYorkTimeToUtc(brief.date, EDITION_TIME_ET[brief.type]);
  return instant ? instant.toISOString().replace(".000Z", "Z") : null;
}

/** Topic views had not started collecting before this window ended. */
export function topicsNotCollectedYet(digest: OpinionDigest): boolean {
  const since = digest.coverage.topics_since;
  if (!since) return true;
  // topics_since is a New York calendar date; compare it with the window end's New York date.
  const end = new Intl.DateTimeFormat("en-CA", { timeZone: NEW_YORK }).format(
    new Date(digest.range.to),
  );
  return since > end;
}
