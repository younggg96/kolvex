// Requests for trending topics (docs/topic-trending.md) and the `t` the screen takes.
// TOPIC_TEXT is the Web's zh.json `youtubeOpinions.topics` block, flattened to dotted keys;
// English comes from the Web's en.json through the generated
// catalogue (src/lib/uiMessages.json), so both languages stay the Web's own wording.
import { ApiError, apiRequest } from "./http";
import type { TopicViews, TopicWindow, TrendingTopics } from "./topicTrending";
import { translate, type UILocale } from "./translation";

const TOPIC_TEXT: Record<string, string> = {
  tab: "话题",
  title: "话题热度",
  howLabel: "如何计算",
  how: "统计所选时间内谈到每个话题的不同博主人数，一位博主发多个视频也只算一次。只列出至少 2 位博主谈到的话题，最多 10 个。变化与紧挨着的上一个同样长的时段相比。立场按每位博主在该话题上最新的一条观点计一票，表示他认为对美股的影响。话题观点从视频字幕中提取，每条都附原文；此前导入的视频没有统计进来。",
  windowLabel: "时间范围",
  "window.1d": "1 天",
  "window.7d": "7 天",
  "window.30d": "30 天",
  creators: "{count} 位博主",
  changeLabel: "与上一时段相比",
  changeUp: "+{count} 位",
  changeDown: "−{count} 位",
  changeFlat: "持平",
  changeNew: "新上榜",
  impactLabel: "博主认为对美股的影响",
  "impact.positive": "利好 {count}",
  "impact.negative": "利空 {count}",
  "impact.neutral": "中性 {count}",
  "impact.mixed": "分歧 {count}",
  "impactShort.positive": "利好",
  "impactShort.negative": "利空",
  "impactShort.neutral": "中性",
  "impactShort.mixed": "分歧",
  latest: "最新：{creator} · {date}",
  chineseOriginal: "中文原文",
  showViews: "查看各博主对「{topic}」的观点",
  hideViews: "收起「{topic}」",
  viewsFailed: "博主观点加载失败",
  quote: "字幕原文",
  watchVideo: "看原视频",
  empty: "这段时间还没有 2 位以上博主讨论的话题",
  show30d: "看近 30 天",
  failed: "话题热度加载失败",
  unavailable: "话题数据暂不可用",
  coverage: "{creators} 位博主、{videos} 个视频谈到话题",
  since: "话题数据始于 {date}",
  asOf: "更新于 {time}",
  "market.label": "市场数据",
  "market.howLabel": "关于市场数据",
  "market.how":
    "与这个话题对应的最新官方数据或市场定价，只供对照，不代表博主观点对错。日期是数据的统计期，不是发布日期。来源：CME FedWatch；美联储、美国劳工统计局、美国经济分析局（经 FRED）。",
  "market.nextMeeting": "下次会议 {date}",
  "market.cut": "降息 {p}",
  "market.unchanged": "维持 {p}",
  "market.hike": "加息 {p}",
  "market.change": "较前值 {change}",
  "market.stale": "（可能过时）",
  "market.unavailable": "市场数据暂不可用",
  "market.open": "查看宏观指标",
};

export type TopicT = (key: string, params?: Record<string, string>) => string;

/** The Web's `t` for `youtubeOpinions.topics.*` keys, in the App's language. */
export function topicT(locale: UILocale): TopicT {
  return (key, params = {}) => {
    const name = key.replace(/^youtubeOpinions\.topics\./, "");
    const zh = TOPIC_TEXT[name] ?? name;
    const template = locale === "en" ? translate(zh, "en") : zh;
    return template.replace(/\{(\w+)\}/g, (match, param: string) =>
      param in params ? params[param] : match,
    );
  };
}

/** The Web shows "not available yet" for a 503 (table missing or an incomplete read). */
export type TrendingResult = TrendingTopics | { unavailable: true };

export async function loadTrendingTopics(
  window: TopicWindow,
  signal: AbortSignal,
): Promise<TrendingResult> {
  try {
    return await apiRequest<TrendingTopics>(
      `/youtube-opinions/topics/trending?window=${window}`,
      { signal },
    );
  } catch (error) {
    if (error instanceof ApiError && error.status === 503)
      return { unavailable: true };
    throw error;
  }
}

export function loadTopicViews(
  topicKey: string,
  window: TopicWindow,
  signal: AbortSignal,
): Promise<TopicViews> {
  return apiRequest<TopicViews>(
    `/youtube-opinions/topics/${encodeURIComponent(topicKey)}/views?window=${window}`,
    { signal },
  );
}
