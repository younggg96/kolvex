/** Admin log of paid model calls: types, labels and formats. */

type Totals = {
  calls: number;
  failed: number;
  own_key_calls: number;
  /** Calls on the site's key whose cost is not known, so not in cost_micro_yuan. */
  unpriced_calls: number;
  cache_hit_tokens: number;
  cache_miss_tokens: number;
  output_tokens: number;
  cost_micro_yuan: number;
  last_at: string | null;
};

export type UsageUser = Totals & {
  user_id: string | null;
  email: string | null;
  username: string | null;
};

export type UsageSummary = {
  total: Totals;
  users: UsageUser[];
  features: (Totals & { feature: string })[];
  models: (Totals & { model: string })[];
};

export type UsageEvent = {
  id: number;
  user_id: string | null;
  feature: string;
  model: string;
  own_key: boolean;
  cache_hit_tokens: number | null;
  cache_miss_tokens: number | null;
  output_tokens: number | null;
  cost_micro_yuan: number | null;
  error: string | null;
  created_at: string;
};

export type UsageEvents = { events: UsageEvent[]; page: number; has_more: boolean };

type Label = readonly [en: string, zh: string];

const FEATURES: Record<string, Label> = {
  chat: ["AI chat", "AI 聊天"],
  team_research: ["Team research", "团队研究"],
  trading_analysis: ["Research report", "研究报告"],
  daily_research: ["Daily public research", "每日公开研究"],
  technical_analysis: ["Technical analysis", "技术分析"],
  fundamentals: ["Fundamentals", "基本面分析"],
  move_reason: ["Why it moved", "涨跌原因"],
  valuation: ["Valuation", "估值假设"],
  portfolio_insights: ["Portfolio insights", "持仓分析"],
  position_plan: ["Position plan", "仓位计划"],
  options_activity: ["Options activity", "期权异动"],
  youtube_import: ["YouTube import", "YouTube 导入"],
  creator_distill: ["Creator distillation", "博主蒸馏"],
  x_posts: ["X post analysis", "X 帖子分析"],
  x_sentiment: ["X daily sentiment", "X 每日情绪"],
  xhs_sentiment: ["RedNote daily sentiment", "小红书每日情绪"],
  free_allowance: ["Free allowance (before this log)", "免费额度（旧记录，未分功能）"],
  other: ["Other", "其他"],
};

export const featureLabel = (feature: string): Label =>
  Object.prototype.hasOwnProperty.call(FEATURES, feature) ? FEATURES[feature] : [feature, feature];

export function errorLabel(error: string): Label {
  if (error === "http_402") return ["Insufficient balance", "余额不足"];
  if (error === "http_401") return ["Key rejected", "Key 无效"];
  if (error === "http_429") return ["Rate limited", "请求过多"];
  const status = /^http_(\d{3})$/.exec(error)?.[1];
  if (status) return [`Failed (HTTP ${status})`, `失败（HTTP ${status}）`];
  return [`Failed (${error})`, `失败（${error}）`];
}

/** Who made the calls. null user_id is a job; a user without a profile was deleted. */
export function userLabel(user: Pick<UsageUser, "user_id" | "email" | "username">): Label {
  if (!user.user_id) return ["Background jobs", "后台任务"];
  const name = user.email || user.username;
  if (name) return [name, name];
  const id = user.user_id.slice(0, 8);
  return [`Deleted user ${id}`, `已删除用户 ${id}`];
}

/** Yuan with enough decimals that a small call never reads as free. */
export function formatYuan(micro: number): string {
  const yuan = micro / 1_000_000;
  if (micro > 0 && yuan < 0.0001) return "<¥0.0001";
  return `¥${yuan.toFixed(yuan === 0 || yuan >= 1 ? 2 : 4)}`;
}

export const inputTokens = (row: {
  cache_hit_tokens: number | null;
  cache_miss_tokens: number | null;
}): number | null =>
  row.cache_miss_tokens === null ? null : (row.cache_hit_tokens ?? 0) + row.cache_miss_tokens;
