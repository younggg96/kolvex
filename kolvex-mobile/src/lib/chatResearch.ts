import { findSymbols } from "./stockMentions";
import type { Message, WebSource } from "./contentTypes";

export function researchTickers(
  content: string,
  messages: Message[],
  ticker: string,
) {
  const symbols = findSymbols(content);
  if (symbols.length) return symbols.slice(0, 10);
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role !== "user") continue;
    const previous = findSymbols(messages[i].content);
    if (previous.length) return previous.slice(0, 10);
  }
  return ticker ? [ticker] : [];
}
export const sourceGroups: Record<string, string> = {
  get_creator_opinions: "博主观点",
  get_creator_recent_opinions: "博主观点",
  get_macro_indicators: "宏观数据",
  get_fedwatch: "CME FedWatch",
  get_fear_greed: "恐慌与贪婪指数",
  get_social_sentiment: "社交媒体情绪",
  get_x_creator_posts: "X 博主推文",
  get_person_updates: "动态",
  get_polymarket_tech: "Polymarket",
  get_market_buzz: "X 帖子",
  get_market_events: "市场日历",
  other: "其他来源",
  search_creator_opinions: "博主观点",
  search_news_flashes: "快讯",
};
export function groupSources(sources: WebSource[]) {
  const groups = new Map<
    string,
    { tool: string; query: string; items: WebSource[] }
  >();
  for (const source of sources) {
    const tool = source.tool ?? "web_search";
    const query = source.query ?? "";
    const key = JSON.stringify([tool, query]);
    const group = groups.get(key) ?? { tool, query, items: [] };
    group.items.push(source);
    groups.set(key, group);
  }
  return [...groups.values()];
}

/** The backend's saved handoff is a relative Markdown link, never an external URL. */
export function savedWorkspaceLink(content: string) {
  const match =
    /^([^\n[]*)\[([^\]\n]+)\]\(\/dashboard\/workspaces\/([\w-]+)\)\s*$/u.exec(
      content,
    );
  return match
    ? { intro: match[1].trim(), label: match[2], id: match[3] }
    : null;
}
