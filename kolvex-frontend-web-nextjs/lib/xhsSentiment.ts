/**
 * Daily Xiaohongshu sentiment digest (one per Pacific date). The X digest (lib/xSentiment.ts)
 * is adapted to these same types so both share the page and the day view.
 */

export const XHS_DAYS_PATH = "/api/xhs-sentiment";
export const xhsDayPath = (date: string) => `/api/xhs-sentiment/${date}`;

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
  sentiment: { all: XhsCounts; latest: XhsCounts | null; comments: XhsCounts | null };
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
  const shares = Object.fromEntries(XHS_STANCES.map(({ key }) => [key, 0])) as XhsCounts;
  if (total === 0) return shares;
  const raw = XHS_STANCES.map(({ key }) => ({ key, value: (counts[key] / total) * 100 }));
  raw.forEach(({ key, value }) => (shares[key] = Math.floor(value)));
  let left = 100 - raw.reduce((sum, { key }) => sum + shares[key], 0);
  [...raw]
    .sort((a, b) => b.value - Math.floor(b.value) - (a.value - Math.floor(a.value)))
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

async function readJson<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal, cache: "no-store" });
  if (response.status === 404) throw new XhsNotFound();
  if (!response.ok) throw new Error("Xiaohongshu sentiment unavailable");
  return response.json();
}

export class XhsNotFound extends Error {
  constructor() {
    super("No digest for this date");
  }
}

export async function readXhsDays(signal: AbortSignal): Promise<XhsDaySummary[]> {
  const data = await readJson<{ days: XhsDaySummary[] }>(XHS_DAYS_PATH, signal);
  return data.days;
}

export function readXhsDay(date: string) {
  return (signal: AbortSignal) => readJson<XhsDay>(xhsDayPath(date), signal);
}

/** Today's date in Pacific time (`YYYY-MM-DD`), the day a digest is filed under. */
export function todayPt(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

const SKELETON = (date: string) => `{
  "schema_version": "xhs-daily.v2",
  "date_pt": "${date}",
  "captured_at": "<采集结束时间，带时区，如 ${date}T19:50:00-08:00>",
  "sample": {
    "keywords": ["美股", "英伟达", "特斯拉", "纳斯达克"],
    "posts_scanned": <整数，等于 sentiment.all 五项之和>,
    "posts_by_keyword": { "美股": <整数> },
    "deep_read_posts": <整数或 null>,
    "comments_read": <整数或 null>,
    "classified_by": "title",
    "latest_window_hours": 24
  },
  "sentiment": {
    "all": { "fear_panic": 0, "bearish": 0, "neutral": 0, "mixed_cautious_buy": 0, "bullish": 0 },
    "latest": { "fear_panic": 0, "bearish": 0, "neutral": 0, "mixed_cautious_buy": 0, "bullish": 0 }
  },
  "topics": [
    {
      "id": "<小写字母数字连字符，如 nvda-selloff>",
      "title": "<话题名，≤40 字>",
      "summary": "<一两句概括，≤200 字>",
      "stance": "<五档之一>",
      "tickers": ["NVDA"],
      "heat": { "posts": <整数>, "comments": <整数或 null> },
      "excerpts": [{ "text": "<评论原话，完整照抄>", "likes": <整数或 null> }],
      "sources": [
        {
          "note_id": "<地址栏里的笔记 ID>",
          "url": "<帖子链接，路径含 note_id>",
          "title": "<帖子标题原文>",
          "author_nickname": "<发帖人昵称或 null>",
          "published_at": "<带时区的 ISO 时间或 null>",
          "published_raw": "<页面上的时间原文，如 3小时前>",
          "comments": <整数或 null>
        }
      ]
    }
  ],
  "rumors": [{ "text": "<传言，≤100 字>", "status": "unverified", "tickers": [], "sources": [] }],
  "limitations": ["<给读者看的覆盖说明>"]
}`;

const PROMPT_ZH = (
  date: string,
) => `你在帮我整理小红书上美股讨论的每日情绪。请用已登录的浏览器在小红书采集，最后只输出一份 JSON（xhs-daily.v2 格式），不要输出其他文字。

## 采集
1. 依次搜索关键词：美股、英伟达、特斯拉、纳斯达克（可按当天热点增减，实际用过的写进 sample.keywords）。每个关键词按「最新」翻几屏，记录看到的帖子；同一帖子只算一次（按笔记 ID 去重，不按标题）。
2. 按标题判断每条帖子的情绪，归入五档：fear_panic 恐慌、bearish 看空、neutral 中性、mixed_cautious_buy 分歧或谨慎看多、bullish 看多。计数写进 sentiment.all；发布时间在 24 小时内的另计一份写进 sentiment.latest。和美股无关的帖子（买车、FSD 体验等）不计入。
3. 按「最多评论 + 一天内」筛出评论最多的 5 篇，点开读正文和热评，数量写进 sample.deep_read_posts、sample.comments_read。
4. 把当天的讨论归纳成 5–12 个话题（topics）。每个话题写话题名、一两句概括、整体情绪（stance）、涉及的股票代码、热度（涉及帖子数、评论数），附 1–5 条出处帖子和最多 5 条评论原话。
5. 看到未经证实的消息（合并、高管离职、断供等）放进 rumors，status 填 unverified；已被官方否认的填 debunked。已经证实的消息不算传言，写成话题。
6. 把会影响读者理解的局限写进 limitations，例如「特斯拉关键词下多为车型旧帖」「评论为热评抽样」。

## 规则
- 不编造：数字、链接、昵称、时间看不清就填 null，或者不写这一条。不要估算、不要补 0。
- 出处必须可追溯：note_id 从帖子详情页的浏览器地址栏取，不要猜。url 用 https://www.xiaohongshu.com/explore/<note_id> 即可；地址栏里带 xsec_token 的完整链接也可以，xsec_token 不是必需的，不用为了它反复点开帖子。也可以用 xhslink.com 短链。拿不到 note_id 的帖子只计入情绪统计，不能作为出处。
- 时间：published_raw 写页面上的原文（如「3小时前」「昨天 23:50」）；published_at 按采集时间换算成带时区的 ISO 8601，换算不了填 null。captured_at 写采集结束时间。
- 隐私：评论摘录只写原话和点赞数，不写评论人昵称、头像、IP 属地。
- 股票代码用大写美股代码（英伟达 → NVDA，特斯拉 → TSLA，纳指 ETF → QQQ）；拿不准就不写。
- 话题名、概括用简体中文；帖子标题、评论原话保持原文。
- 长度上限：话题名 ≤40 字，概括 ≤200 字，传言 ≤100 字，局限说明每条 ≤300 字。评论摘录不限长度，完整照抄原话，不要截断、改写或拼接。
- 不要输出 score、占比、情绪标签或任何下面结构里没有的字段，导入会拒绝。

## 输出结构
date_pt 填 ${date}（太平洋时间的采集日期）。尖括号是说明，输出时换成实际值；数组按实际条数填写，不要保留示例里的 0。

${SKELETON(date)}

## 输出前自检
- sample.posts_scanned 等于 sentiment.all 五项之和；sentiment.latest 总数不超过 sentiment.all。
- 每个话题至少 1 条出处，话题 id 不重复，每个出处 url 是 HTTPS，路径里包含它的 note_id（xhslink.com 短链除外）。
- 只输出 JSON，可以被 JSON.parse 直接解析。`;

const PROMPT_EN = (
  date: string,
) => `You are compiling a daily sentiment digest of US-stock discussion on Xiaohongshu (RedNote). Use a signed-in browser to collect from Xiaohongshu, then output one JSON document in the xhs-daily.v2 format and nothing else.

## Collect
1. Search these keywords in turn: 美股, 英伟达, 特斯拉, 纳斯达克 (adjust to the day's news; list the ones you used in sample.keywords). For each, sort by newest and scroll a few screens. Count each post once, deduplicated by note ID, not by title.
2. Classify each post by its title into five bands: fear_panic, bearish, neutral, mixed_cautious_buy (mixed or cautious buying), bullish. Put the counts in sentiment.all, and the counts for posts published within 24 hours in sentiment.latest. Leave out posts unrelated to US stocks (car purchases, FSD reviews and so on).
3. Filter by most comments within one day, open the top 5 and read the post and top comments. Record the counts in sample.deep_read_posts and sample.comments_read.
4. Group the day's discussion into 5–12 topics. Each topic has a title, a one- or two-sentence summary, an overall stance, the tickers involved, heat (posts and comments involved), 1–5 source posts and up to 5 verbatim comment excerpts.
5. Put unconfirmed claims (mergers, executive departures, supply cuts and so on) in rumors with status unverified, or debunked if officially denied. Confirmed news is not a rumour; make it a topic.
6. Put anything that limits what readers can conclude in limitations, for example "most Tesla results were old car posts" or "comments are a sample of top comments".

## Rules
- Do not invent anything. If a number, link, nickname or time is unclear, use null or leave the item out. Do not estimate or fill in 0.
- Sources must be traceable: take note_id from the post's address bar; do not guess it. For url, https://www.xiaohongshu.com/explore/<note_id> is enough. The full address-bar URL with xsec_token is also fine, but xsec_token is not required, so do not reopen posts just to get it. xhslink.com short links are also accepted. A post whose note_id you cannot get can count towards sentiment but cannot be a source.
- Times: published_raw is the text shown on the page (such as 3小时前). published_at is that time converted to ISO 8601 with a time zone, using the collection time; use null if you cannot convert it. captured_at is when collection finished.
- Privacy: comment excerpts carry only the text and like count, never the commenter's nickname, avatar or IP location.
- Tickers are upper-case US symbols (英伟达 → NVDA, 特斯拉 → TSLA, Nasdaq ETF → QQQ). Leave a ticker out if unsure.
- Write topic titles and summaries in Simplified Chinese; keep post titles and comment excerpts in their original wording.
- Length limits: topic title ≤40 characters, summary ≤200, rumour ≤100, each limitation ≤300. Comment excerpts have no length limit: copy the whole comment verbatim, without cutting, paraphrasing or splicing.
- Do not output score, percentages, sentiment labels or any field not in the structure below. The import rejects them.

## Output structure
Set date_pt to ${date} (the collection date in Pacific time). Angle brackets are instructions; replace them with real values. Fill arrays with the actual items and do not keep the example zeros.

${SKELETON(date)}

## Check before output
- sample.posts_scanned equals the sum of sentiment.all; sentiment.latest does not exceed sentiment.all.
- Every topic has at least one source, topic ids are unique, and each source url is HTTPS with its note_id in the path (except xhslink.com short links).
- Output only JSON that JSON.parse can read directly.`;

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

/** The prompt an administrator hands to a browsing assistant to produce one day's JSON. */
export function buildXhsCollectionPrompt(locale: string, date: string): string {
  return locale.toLowerCase().startsWith("zh") ? PROMPT_ZH(date) : PROMPT_EN(date);
}

/**
 * Combine picked JSON files into one import body. Each file may hold one day (an
 * object) or several (an array); the result is always an array, in file order.
 * Validation of the days themselves stays on the server.
 */
export function combineDigestFiles(
  files: { name: string; text: string }[],
): { json: string; days: number } | { error: "invalid_json"; file: string } {
  const days: unknown[] = [];
  for (const file of files) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(file.text.replace(/^﻿/, ""));
    } catch {
      return { error: "invalid_json", file: file.name };
    }
    if (Array.isArray(parsed)) days.push(...parsed);
    else days.push(parsed);
  }
  return { json: JSON.stringify(days.length === 1 ? days[0] : days, null, 2), days: days.length };
}

/** Daily-bar window that covers every digest date plus the close before the first one. */
export function marketWindow(dates: string[]): { start: string; end: string } | null {
  const valid = dates.filter(isIsoDate).sort();
  if (!valid.length) return null;
  const shift = (iso: string, days: number) => {
    const time = Date.parse(`${iso}T12:00:00Z`) + days * 86_400_000;
    return new Date(time).toISOString().slice(0, 10);
  };
  // Ten calendar days back always reaches the previous trading close, even across long holidays.
  return { start: shift(valid[0], -10), end: shift(valid[valid.length - 1], 1) };
}

/**
 * Close-to-close % change for each trading date (YYYY-MM-DD, the bar's own exchange date).
 * The first bar has no previous close, so it gets no change; non-trading dates are simply absent.
 */
export function dailyChanges(bars: { date: string; close: number }[]): Record<string, number> {
  const ordered = bars
    .map((bar) => ({ date: bar.date.slice(0, 10), close: bar.close }))
    .filter((bar) => isIsoDate(bar.date) && Number.isFinite(bar.close) && bar.close > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  const changes: Record<string, number> = {};
  for (let i = 1; i < ordered.length; i++) {
    if (ordered[i].date === ordered[i - 1].date) continue;
    changes[ordered[i].date] = (ordered[i].close / ordered[i - 1].close - 1) * 100;
  }
  return changes;
}
