import type { MarketEvent } from "./marketEvents";
import type { PerformanceData } from "./researchDiscovery";

export const companyTicker = (t: string) => /^[A-Z]{1,5}([.-][AB])?$/.test(t);
type Value = number | null;
type Point = { day: string; value: Value };
export type Voice = { name: string; day: string; stance: string; video: string | null };
type Counts = { total: number; bullish: number; bearish: number };
export type Equity = {
  as_of: string;
  price: Value;
  currency: string | null;
  financial_currency: string | null;
  daily: Value;
  series: Point[];
  pe: Value;
  peg: Value;
  ps: Value;
  pe_series: Point[];
  pe_status: string | null;
  youtube: Counts | null;
  previous: Counts | null;
  x: { posts: number; previous: number } | null;
  next_event: MarketEvent | null;
  next_estimate: string | null;
  revenue: { period: string; revenue: number; operating: boolean; yoy: Value }[];
  earnings: {
    day: string;
    actual: number;
    estimate: Value;
    surprise: Value;
    before: string | null;
    after: string | null;
    move: Value;
    prior: Voice[] | null;
    later: Voice[] | null;
  }[];
};
export type Calendar = { today: string; start_date: string; events: MarketEvent[] };
export type Changes = {
  as_of: string;
  prior: PerformanceData["items"][number];
  voices: Voice[] | null;
};
type Group = { name: string; count: number; hits: number } | null;
export type Rankings = {
  as_of: string;
  refreshing: boolean;
  minimum: number;
  boards: Record<
    number,
    {
      channel: string;
      name: string;
      count: number;
      hits: number;
      flat: number;
      bulls: number;
      excess: number;
      drawdown: number;
      stock: Group;
      sector: Group;
      examples: {
        day: string;
        ticker: string;
        direction: number;
        video: string;
        move: number;
        hit: boolean;
        flat: boolean;
      }[];
    }[]
  >;
};

export function latestClose(data: Pick<Equity, "series" | "price" | "as_of" | "daily">) {
  if (data.price != null) return { day: data.as_of, value: data.price, daily: data.daily };
  for (let i = data.series.length - 1; i >= 0; i--) {
    const { day, value } = data.series[i];
    if (value != null && day <= data.as_of) return { day, value, daily: null };
  }
  return null;
}

export function sessionWindow(series: Point[], sessions: 5 | 21 | 63) {
  return series.slice(-sessions);
}

export function chartPoints(points: Point[]) {
  const values = points.flatMap(({ value }) => (value == null ? [] : [value]));
  const low = Math.min(...values),
    high = Math.max(...values);
  return points.map(({ value }, i) =>
    value == null
      ? null
      : {
          x: points.length === 1 ? 200 : (400 * i) / (points.length - 1),
          y: high === low ? 45 : 86 - (82 * (value - low)) / (high - low),
        },
  );
}

export function seriesPath(points: Point[]) {
  const coords = chartPoints(points);
  if (coords.filter(Boolean).length < 2) return "";
  return coords
    .map((p, i) => (p ? (coords[i - 1] ? "L" : "M") + p.x.toFixed(2) + " " + p.y.toFixed(2) : ""))
    .join(" ");
}

export function changeExcerpt(
  previous?: string | null,
  current?: string | null,
  kind: "risk" | "fundamentals" | "conclusion" = "conclusion",
) {
  const lines = (s?: string | null) =>
    (s ?? "")
      .split(/\n+|(?<=[。！？])|(?<=[.!?])\s+/)
      .map((v) =>
        v
          .trim()
          .replace(/[*_`]/g, "")
          .replace(/^#+\s*(?=Recommendation|Final Recommendation|最终建议|建议)/i, ""),
      )
      .filter(
        (v) =>
          v.length > 8 &&
          !/^(#|\||---|Excellent!|Let me |I now have |Now I have |Report Date:|Date:|Data as of|好的[，！]|让我|我现在|报告日期|数据截至)/i.test(
            v,
          ),
      );
  const older = lines(previous),
    newer = lines(current);
  const topics =
    kind === "risk"
      ? /risk|pressure|downside|exposure|uncertain|decline|headwind|风险|下行|压力|不确定|下滑/i
      : kind === "fundamentals"
        ? /revenue|margin|earnings|cash flow|profit|EPS|营收|利润|现金流|收入|每股收益/i
        : /\b(recommendation|buy|sell|hold)\b|买入|卖出|持有/i;
  const priority = (v: string) =>
    Number(topics.test(v)) * 4 +
    (kind === "conclusion"
      ? Number(/^(?:final )?recommendation[:：]|^(?:最终建议|最终评级|建议)[:：]/i.test(v)) * 12
      : Number(/\d/.test(v))) +
    Number(v.length > 35);
  const pick = (list: string[]) => list.slice().sort((a, b) => priority(b) - priority(a))[0];
  const changed = pick(newer.filter((v) => !older.includes(v)));
  return {
    before: pick(older),
    after: changed ?? pick(newer),
    changed: !!changed && !!older.length,
  };
}

export function reportDifferences(
  before: Partial<import("./tradingAnalysisApi").TradingAnalysis>,
  after: Partial<import("./tradingAnalysisApi").TradingAnalysis>,
) {
  return [
    changeExcerpt(before.full_signal, after.full_signal),
    changeExcerpt(before.fundamentals_report, after.fundamentals_report, "fundamentals"),
    changeExcerpt(
      before.risk_debate?.judge_decision || before.risk_debate?.conservative_history,
      after.risk_debate?.judge_decision || after.risk_debate?.conservative_history,
      "risk",
    ),
  ].map((r) => ({
    ...r,
    before: r.before?.slice(0, 480) ?? null,
    after: r.after?.slice(0, 480) ?? null,
  }));
}
export type ReportComparison = {
  context: Changes;
  en: ReturnType<typeof reportDifferences>;
  zh: ReturnType<typeof reportDifferences>;
};
