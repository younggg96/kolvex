// The brief's 「博主怎么看」 request (docs/brief-creator-views.md) and the `t` it takes.
// VIEWS_TEXT is the Web's zh.json `briefs.creatorViews` block; the block also uses a few
// `youtubeOpinions.topics.*` strings, which come from topicT. English comes from the Web's
// en.json through the generated catalogue (src/lib/uiMessages.json).
import type { OpinionDigest } from "./briefCreatorViews";
import { apiRequest } from "./http";
import { topicT, type TopicT } from "./topicTrendingApi";
import { translate, type UILocale } from "./translation";

const PREFIX = "briefs.creatorViews.";

const VIEWS_TEXT: Record<string, string> = {
  title: "博主怎么看",
  range: "美东 {from} – {to}",
  howLabel: "关于博主怎么看",
  how: "统计这一期发布前 24 小时内 YouTube 博主的观点（按视频发布时间）。同一位博主只按最新一条计入，至少 2 位博主谈到才列出。不做 AI 总结，只列博主原话。",
  topics: "话题",
  stocks: "股票",
  bullish: "看多 {count}",
  bearish: "看空 {count}",
  neutral: "中性 {count}",
  notEnough: "这段时间没有足够的博主观点",
  noTopicData: "这一期之前还没有话题数据",
  coverage: "{creators} 位博主 · {videos} 个视频",
  viewAll: "看全部博主观点",
  failed: "博主观点暂时无法加载",
};

/** The Web's `t` for `briefs.creatorViews.*` and `youtubeOpinions.topics.*` keys. */
export function briefViewsT(locale: UILocale): TopicT {
  const topics = topicT(locale);
  return (key, params = {}) => {
    if (!key.startsWith(PREFIX)) return topics(key, params);
    const zh = VIEWS_TEXT[key.slice(PREFIX.length)] ?? key;
    const template = locale === "en" ? translate(zh, "en") : zh;
    return template.replace(/\{(\w+)\}/g, (match, param: string) =>
      param in params ? params[param] : match,
    );
  };
}

/** Top topics and stocks creators discussed in the 24 hours before `until`. */
export function loadOpinionDigest(
  until: string,
  signal: AbortSignal,
): Promise<OpinionDigest> {
  return apiRequest<OpinionDigest>(
    `/youtube-opinions/digest?until=${encodeURIComponent(until)}`,
    { signal },
  );
}
