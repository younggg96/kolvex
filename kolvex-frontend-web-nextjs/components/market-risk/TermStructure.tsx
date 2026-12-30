"use client";

import {
  CartesianGrid,
  ComposedChart,
  LabelList,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle } from "lucide-react";
import { useCopy } from "@/components/decision/shared";
import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/info-tip";
import { Reveal, RevealCard } from "@/components/ui/reveal";
import { Skeleton } from "@/components/ui/skeleton";
import { termStructureShape, type HistoryPoint, type MarketRiskLatest } from "@/lib/marketRisk";
import { cn } from "@/lib/utils";

import { TONE_TEXT, markColor } from "./palette";
import { TOOLTIP_STYLE, useDate } from "./shared";
import {
  LINE_COLOR,
  SECOND_LINE_COLOR,
  TrendLegend,
  TrendLines,
  type TrendSeries,
} from "./TrendLines";

type Copy = ReturnType<typeof useCopy>;

/** Plain reading of the curve: is the 30-day index above or below the 3-month one? */
function termReading(
  shape: ReturnType<typeof termStructureShape>,
  c: Copy,
): { title: string; body: string } | null {
  if (shape === "backwardation")
    return {
      title: c("Inverted", "倒挂"),
      body: c(
        "30-day volatility is above 3-month: the market is more worried about the next few weeks than the months after.",
        "30 天波动率高于 3 个月：市场对未来几周的担心大于更远的将来。",
      ),
    };
  if (shape === "contango")
    return {
      title: c("Normal", "正常"),
      body: c(
        "30-day volatility is below 3-month: the curve slopes up as usual; no special near-term worry.",
        "30 天波动率低于 3 个月：曲线正常向上倾斜，市场没有特别担心短期。",
      ),
    };
  if (shape === "flat")
    return {
      title: c("Flat", "持平"),
      body: c("30-day and 3-month volatility are about equal.", "30 天与 3 个月波动率基本持平。"),
    };
  return null;
}

/** Implied volatility by horizon against the prior session, and how two of them moved. */
export function TermStructure({
  latest,
  history,
  error,
  onRetry,
}: {
  latest: MarketRiskLatest;
  history: HistoryPoint[] | null;
  error: boolean;
  onRetry: () => void;
}) {
  const c = useCopy();
  const date = useDate();
  const row = (key: string) => latest.metrics.find((m) => m.metric_key === key);
  const legs = (["vix9d", "vix", "vix3m"] as const).map((key) => row(key));
  const names = [c("9D", "9天"), c("30D", "30天"), c("3M", "3个月")];
  const data = legs.map((m, i) => ({
    name: names[i],
    today: m?.value ?? null,
    prior: m?.previous_value ?? null,
  }));
  const shape = termStructureShape(row("vix")?.value, row("vix3m")?.value);
  const reading = termReading(shape, c);
  const inverted = shape === "backwardation";
  const curveTone = inverted
    ? "negative"
    : shape === "contango"
      ? "positive"
      : shape === "flat"
        ? "warning"
        : "muted";
  const todayColor = markColor(curveTone);
  const prior = row("vix")?.previous_date;
  return (
    <RevealCard className="min-w-0 space-y-6 p-6 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-lg font-semibold">
          {c("Volatility curve", "波动率期限结构")}
          <InfoTip label={c("About the term structure", "期限结构说明")}>
            {c(
              "Cboe's 9-day, 30-day (VIX) and 3-month implied volatility indexes, i.e. how much movement options price in over each horizon. Normally the curve slopes up; when near-term is above longer-term (inverted), the market is paying up for short-term protection. These are index values, not VIX futures.",
              "Cboe 的 9 天、30 天（VIX）与 3 个月隐含波动率指数，即期权市场对不同期限内波动幅度的定价。正常时曲线向上倾斜；短期高于长期（倒挂）说明市场在为近期保护付出更高价格。这里是指数值，不是 VIX 期货。",
            )}
          </InfoTip>
          {/* The overview's VIX is live; these are closing values. */}
          <span className="figure ml-1 text-xs font-normal text-muted-foreground">
            {c(`${date(latest.as_of, true)} close`, `${date(latest.as_of, true)}收盘`)}
          </span>
        </h2>
        {reading && (
          <span
            className={cn(
              "inline-flex items-center gap-1 text-sm font-medium",
              TONE_TEXT[curveTone],
            )}
          >
            {inverted && <AlertTriangle className="h-3.5 w-3.5" aria-hidden />}
            {reading.title}
          </span>
        )}
      </div>
      {reading && <p className="text-sm leading-6 text-foreground/90">{reading.body}</p>}
      <div className="grid gap-10 lg:grid-cols-2 lg:gap-14">
        <div className="min-w-0 space-y-3">
          <Reveal rise={false} className="chart-draw h-56 min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={data}
                margin={{ top: 22, right: 24, bottom: 0, left: 24 }}
                accessibilityLayer
              >
                <CartesianGrid vertical={false} stroke="rgb(var(--foreground) / 0.06)" />
                <XAxis
                  dataKey="name"
                  tickLine={false}
                  axisLine={false}
                  interval={0}
                  padding={{ left: 8, right: 8 }}
                  tick={{ fill: "rgb(var(--muted-foreground))", fontSize: 12 }}
                />
                <YAxis hide domain={["dataMin - 2", "dataMax + 2"]} />
                <Tooltip
                  cursor={{ stroke: "rgb(var(--border))" }}
                  formatter={(value: number) => value?.toFixed(2)}
                  contentStyle={TOOLTIP_STYLE}
                />
                <Line
                  dataKey="prior"
                  name={prior ? date(prior, true) : c("Prior session", "上一交易日")}
                  stroke="rgb(var(--muted-foreground))"
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                  dot={{ r: 3, fill: "rgb(var(--muted-foreground))", strokeWidth: 0 }}
                  isAnimationActive={false}
                />
                <Line
                  dataKey="today"
                  name={date(latest.as_of, true)}
                  stroke={todayColor}
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: todayColor, strokeWidth: 0 }}
                  isAnimationActive={false}
                >
                  <LabelList
                    dataKey="today"
                    position="top"
                    offset={10}
                    formatter={(value: number | null) => (value == null ? "" : value.toFixed(2))}
                    style={{ fill: "rgb(var(--foreground))", fontSize: 16, fontWeight: 600 }}
                  />
                </Line>
              </ComposedChart>
            </ResponsiveContainer>
          </Reveal>
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-0.5 w-4 rounded-full"
                style={{ background: todayColor }}
                aria-hidden
              />
              {date(latest.as_of)}
            </span>
            {prior && (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 border-t border-dashed border-muted-foreground" aria-hidden />
                {date(prior)}
              </span>
            )}
          </p>
        </div>
        <VolatilityTrend history={history} error={error} onRetry={onRetry} />
      </div>
    </RevealCard>
  );
}

/** VIX beside the 3-month index: where the first crosses above the second, the curve inverted. */
function VolatilityTrend({
  history,
  error,
  onRetry,
}: {
  history: HistoryPoint[] | null;
  error: boolean;
  onRetry: () => void;
}) {
  const c = useCopy();
  const format = (value: number) => value.toFixed(2);
  const series: TrendSeries<HistoryPoint>[] = [
    { key: "vix", name: c("30 days (VIX)", "30 天（VIX）"), color: LINE_COLOR, format },
    { key: "vix3m", name: c("3 months", "3 个月"), color: SECOND_LINE_COLOR, format },
  ];
  if (!history && error)
    return (
      <div className="flex flex-col items-start justify-center gap-4" role="alert">
        <p className="text-sm text-muted-foreground">
          {c("Volatility history failed to load.", "波动率走势加载失败。")}
        </p>
        <Button variant="outline" size="sm" onClick={onRetry}>
          {c("Retry", "重试")}
        </Button>
      </div>
    );
  if (!history) return <Skeleton className="h-56 w-full rounded-2xl" aria-hidden />;
  return (
    <div className="min-w-0 space-y-3">
      <div className="h-56 min-w-0">
        <TrendLines points={history} series={series} tick={String} axis="short" />
      </div>
      <TrendLegend items={series} />
    </div>
  );
}
