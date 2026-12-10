// Requests for the opinion review (MIGRATION item 8) and the `t` the copied Web helpers take.
// REVIEW_TEXT is the Web's zh.json `youtubeOpinions.review` block; English comes from the
// Web's en.json through the generated catalogue (src/lib/uiMessages.json), so both
// languages stay the Web's own wording.
import { ApiError, apiRequest } from "./http";
import { translate, type UILocale } from "./translation";
import type {
  CreatorOpinions,
  OpinionReview,
  ReviewBinOpinions,
  ReviewCreators,
} from "./opinionReview";

const REVIEW_TEXT: Record<string, string> = {
  tab: "回看",
  title: "观点发布后的股价",
  howLabel: "如何计算",
  how: "把所有博主的看多、看空观点分开统计。每条观点从视频发布后的第一个开盘价起算，到第 5 或第 20 个交易日收盘，减去同期 {benchmark} 的涨跌，得到相对 {benchmark} 的涨跌。同一博主 7 天内对同一只股票的重复观点只算一次；使用复权价，不含交易成本；拿不到行情的股票不计入。一组少于 {min} 条时只显示条数。这只是事后的价格变化，不代表观点对错，也不预示未来走势。",
  horizonLabel: "持有期",
  horizon: "{days} 个交易日",
  refreshing: "正在更新到最新收盘…",
  sample: "{count} 条观点",
  notEnough: "样本还少，满 {min} 条后显示统计。",
  beatShare: "跑赢 {benchmark} 占比",
  distribution: "超额收益分布",
  marketTitle: "同期 {benchmark} 走势",
  weekCount: "{week} 这周：看多 {bullish} 条，看空 {bearish} 条",
  segmentsTitle: "按条件拆分（{days}）",
  sentimentLabel: "观点方向",
  bullish: "看多",
  bearish: "看空",
  byConfidence: "按置信度",
  byStrength: "按观点强度",
  group: "分组",
  count: "条数",
  meanShort: "平均超额",
  beatShort: "跑赢占比",
  tooFew: "样本不足",
  segmentUnknown: "未标注",
  segmentBelow: "低于 {value}",
  segmentAbove: "{value} 及以上",
  segmentRange: "{low}–{high}",
  coverage:
    "共 {opinions} 条观点，去重后 {kept} 条。计入统计的看多 {bullish} 条、看空 {bearish} 条；中性或分歧 {neutral} 条不计入；{onBenchmark} 条观点的标的就是 {benchmark}，只列明细、不计入统计；{noPrice} 条没有行情数据（港股、日韩股、加密货币等）。",
  asOf: "数据截至 {date} 收盘",
  disclaimer: "历史表现不代表未来，不构成投资建议。",
  building: "正在汇总全部观点和行情，通常需要不到一分钟。",
  failed: "暂时无法加载观点回看。",
  seeAll: "看全部观点之后的整体表现",
  binOpen: "查看 {range} 的 {count} 条观点",
  binEmpty: "这个区间没有观点。",
  binFailed: "这些观点暂时无法加载。",
  binCapped: "只列出最新的 {shown} 条。",
  showMore: "显示更多",
  watchVideo: "看原视频",
  creatorTitle: "观点发布后的股价",
  creatorHowLabel: "如何计算",
  creatorHow:
    "只算这位博主的看多、看空观点，算法和「回看」页相同：从视频发布后的第一个开盘价起算，减去同期 {benchmark} 的涨跌。满 20 个交易日的观点至少 {min} 条、并且跨 {minDays} 天以上才显示。前一半时间和后一半时间分开列出：如果只有其中一半好看，多半是运气或当时的大盘环境。这只是事后的价格变化，不代表观点对错，也不预示未来走势。",
  creatorNotEnough:
    "满 20 个交易日的观点目前 {count} 条、跨 {days} 天；满 {min} 条且跨 {minDays} 天后显示。",
  halvesLabel: "前后对比（以 {date} 为界）",
  early: "前一半时间",
  late: "后一半时间",
  halfTooFew: "不足 {min} 条",
  creatorFailed: "这位博主的统计暂时无法加载。",
  horizonWeek: "5 日",
  horizonMonth: "20 日",
  bullishCard: "看多观点 · {count} 条",
  bearishCard: "看空观点 · {count} 条",
  bullishTitle: "看多观点之后 {days} 个交易日",
  bearishTitle: "看空观点之后 {days} 个交易日",
  stockAverage: "个股平均收益",
  marketAverage: "{benchmark} 同期收益",
  beatLine: "跑赢 {benchmark} 占比 {share}%（{beat}/{n}）",
  axisWorse: "跑输基准",
  axisSame: "0%",
  axisBetter: "跑赢基准",
  binCount: "{count} 条",
  relBelow: "< {value}",
  relAbove: "≥ {value}",
  closeList: "收起",
  cellStock: "{ticker} 收益",
  cellMarket: "{benchmark} 同期",
  viewLabel: "查看方式",
  viewAll: "全部观点",
  viewCreator: "单个博主",
  viewRanking: "博主排行",
  rankingRate: "方向命中率",
  rankingHow:
    "看多后股价上涨、看空后股价下跌，记为命中。涨跌幅绝对值不足 0.05% 记为持平。命中率为命中条数除以已结算条数（含持平）。使用复权价，从视频后的首个开盘算到第 5 或第 20 个交易日收盘。同一博主 7 天内对同一只股票同方向的观点只算第一条。只统计已满所选周期且有行情的看多或看空观点。满 {min} 条才参与排行。排名反映已收录样本的历史表现。",
  rankingDetailHow:
    "每行是一条已满所选交易日的观点。看多后涨、看空后跌算命中，反方向算反向。涨跌幅绝对值不足 0.05% 算持平。右侧显示实际股价涨跌和原视频入口。",
  rankingFailed: "博主排行暂时无法加载。",
  rankingEmpty: "暂时没有可回看的博主观点。",
  rankingNoEligible: "暂时没有博主满 {min} 条已结算观点。",
  rankingHits: "命中 {count}",
  rankingMisses: "反向 {count}",
  rankingFlat: "持平 {count}",
  rankingSample: "{count} 条已结算",
  rankingShowAll: "显示全部博主",
  rankingResults: "观点结果",
  rankingHit: "命中",
  rankingMiss: "反向",
  rankingNoCalls: "没有符合条件的已结算观点。",
  actualMove: "股价 {value}",
  actualUp: "实际涨 {value}",
  actualDown: "实际跌 {value}",
  actualFlat: "实际持平",
  creatorListHow:
    "按股票列出这位博主说过的看多、看空观点。每只股票看最近一次观点：从视频发布后的第一个开盘价起算，到最近一个收盘日为止的股价涨跌，旁边写同期 {benchmark} 的涨跌作参照；「与观点一致 / 相反」只比较股价本身的涨跌和观点方向。展开可以看这只股票的每一次观点，满 5 或 20 个交易日的同时列出当时的涨跌。使用复权价，不含交易成本。同一只股票同一方向 7 天内的重复观点只算第一条；中性观点、发布后还没开过盘的观点、拿不到行情的股票不列出。这只是事后的价格变化，不代表观点对错。",
  creatorListMeta: "{count} 条观点 · {stocks} 只股票",
  allStocks: "全部",
  creatorEmpty: "这位博主还没有可以计算的观点。",
  creatorListFailed: "博主的观点暂时无法加载。",
  creatorProfileLink: "博主主页",
  horizonTip:
    "持有期以交易日计：视频发布后的第一个开盘价买入，持有 5 或 20 个交易日后按收盘价计算收益。价格为复权价，不含交易成本。",
  excessLabel: "平均超额收益",
  excessTip:
    "超额收益 = 个股持有期收益 − 同期 {benchmark} 收益。中位数 {median}；跑赢 {benchmark} 占比的 95% 置信区间为 {low}%–{high}%。",
  distributionTip:
    "按超额收益每 5% 分一档，柱上数字为观点条数。点击柱子查看该档的观点明细。",
  relRange: "{low} ~ {high}",
  binRangeBadge: "超额 {range}",
  cellExcess: "超额收益",
  cellDirection: "与观点方向",
  directionMatch: "一致",
  directionAgainst: "相反",
  directionFlat: "持平",
  benchmarkTip:
    "观点标的就是基准 {benchmark}，超额收益恒为 0，所以只看实际走势与观点方向是否一致，不计入统计。",
  marketTip:
    "折线为 {benchmark} 收盘价，底部柱子为每周发布的观点条数。大盘整体下跌时，看多观点之后的个股通常也会下跌，解读超额收益时请结合大盘环境。",
  legendLine: "{benchmark} 收盘价",
  legendBullish: "看多观点 / 周",
  legendBearish: "看空观点 / 周",
  coverageShort: "有效样本 {kept} 条 · 看多 {bullish} · 看空 {bearish}",
  coverageLabel: "样本说明",
  meanVs: "平均超额收益（相对 {benchmark}）",
  creatorSearch: "搜索博主",
  creatorNoMatch: "没有找到这位博主。",
  creatorsLabel: "博主列表",
  sortLabel: "排序",
  sortRecent: "最近提到",
  sortMentions: "提到次数",
  sortMove: "涨跌幅",
  mentions: "提到 {count} 次",
  mentionSplit: "看多 {bullish} · 看空 {bearish}",
  lastCall: "{date} {sentiment}",
  sinceLabel: "发布后至今",
  sinceSessions: "{days} 个交易日",
  sinceMarket: "{benchmark} 同期 {value}",
  sinceMissing: "暂无行情",
  trendMatch: "与观点一致",
  trendAgainst: "与观点相反",
  trendFlat: "基本持平",
  callsTitle: "每次观点",
  stockPage: "{ticker} 行情",
  showMoreStocks: "显示更多股票",
  stocksEmpty: "没有符合条件的股票。",
};

export type ReviewT = (key: string, params?: Record<string, string>) => string;

/** The Web's `t` for `youtubeOpinions.review.*` keys, in the App's language. */
export function reviewT(locale: UILocale): ReviewT {
  return (key, params = {}) => {
    const name = key.replace(/^youtubeOpinions\.review\./, "");
    const zh = REVIEW_TEXT[name] ?? name;
    const template = locale === "en" ? translate(zh, "en") : zh;
    return template.replace(/\{(\w+)\}/g, (match, param: string) =>
      param in params ? params[param] : match,
    );
  };
}

/** The first snapshot is built on the server; until then the endpoint answers 503 "building". */
export type ReviewResult = OpinionReview | { building: true };

export async function readOpinionReview(
  signal: AbortSignal,
): Promise<ReviewResult> {
  try {
    return await apiRequest<OpinionReview>("/youtube-opinions/review", {
      signal,
      timeout: 60_000,
    });
  } catch (error) {
    if (
      error instanceof ApiError &&
      error.status === 503 &&
      error.detail === "building"
    )
      return { building: true };
    throw error;
  }
}

/** The opinions behind one bar of the histogram (query from `binQuery`). */
export function readReviewBin(query: string, signal: AbortSignal) {
  return apiRequest<ReviewBinOpinions>(
    `/youtube-opinions/review/opinions?${query}`,
    {
      signal,
    },
  );
}

/** Every creator with opinions, with 5 / 20 session directional counts for the ranking. */
export async function readReviewCreators(
  signal: AbortSignal,
): Promise<ReviewCreators | { building: true }> {
  try {
    return await apiRequest<ReviewCreators>(
      "/youtube-opinions/review/creators",
      {
        signal,
        timeout: 60_000,
      },
    );
  } catch (error) {
    if (
      error instanceof ApiError &&
      error.status === 503 &&
      error.detail === "building"
    )
      return { building: true };
    throw error;
  }
}

/** One creator's opinions with the move since each and the 5 / 20 session moves. */
export function readReviewCreatorOpinions(
  channelId: string,
  signal: AbortSignal,
) {
  return apiRequest<CreatorOpinions>(
    `/youtube-opinions/review/creators/${encodeURIComponent(channelId)}`,
    { signal, timeout: 60_000 },
  );
}
