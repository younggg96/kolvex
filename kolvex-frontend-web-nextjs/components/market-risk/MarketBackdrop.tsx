"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useCopy } from "@/components/decision/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ContentLoading } from "@/components/ui/content-loading";
import { InfoTip } from "@/components/ui/info-tip";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { FEAR_GREED_BANDS, FEAR_GREED_RATINGS, bandFor } from "@/lib/fearGreed";
import { signedPercent } from "@/lib/format";
import {
  INDEX_LABELS,
  sharePercent,
  valueSpan,
  type ContextPoint,
  type IndexKey,
  type LinkedPoint,
  type MarketContext,
  type Share,
} from "@/lib/marketContext";
import { stageSpans } from "@/lib/marketRisk";
import { cn } from "@/lib/utils";

import { stageFill } from "./palette";
import {
  HISTORY_AXIS_WIDTH,
  HISTORY_MARGIN,
  HISTORY_SYNC_ID,
  TOOLTIP_STYLE,
  useDate,
} from "./shared";

const price = (value: number) =>
  value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function IndexSwitch({
  index,
  onIndex,
}: {
  index: IndexKey;
  onIndex: (index: IndexKey) => void;
}) {
  const c = useCopy();
  return (
    <SegmentedControl
      size="sm"
      label={c("Index", "指数")}
      options={(Object.keys(INDEX_LABELS) as IndexKey[]).map((value) => ({
        value,
        label: c(...INDEX_LABELS[value]),
      }))}
      value={index}
      onChange={onIndex}
    />
  );
}

/** Where the market stands: index pullback, breadth and Fear & Greed. Facts, not signals. */
export function MarketBackdrop({
  context,
  error,
  onRetry,
  asOf,
  index,
  onIndex,
}: {
  context: MarketContext | null;
  error: boolean;
  onRetry: () => void;
  asOf: string;
  index: IndexKey;
  onIndex: (index: IndexKey) => void;
}) {
  const c = useCopy();
  const date = useDate();
  const missing = (
    <p className="text-sm text-muted-foreground">{c("Unavailable right now", "暂时无法加载")}</p>
  );
  // The page footer carries the score's date; only a part from another session names its own.
  const ownDate = (value: string | undefined) =>
    value && value !== asOf ? (
      <span className="figure text-xs font-normal text-muted-foreground">{date(value, true)}</span>
    ) : null;
  const facts = context?.indexes?.[index];
  const breadth = context?.breadth;
  const mood = context?.fear_greed;
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-xl font-semibold">
          {c("Market backdrop", "大盘状态")}
          <InfoTip label={c("About the market backdrop", "大盘状态说明")}>
            {c(
              "Facts shown beside the score; none of them enters it. The 52-week high is the highest daily close of the last 252 sessions. Breadth covers US-listed stocks worth $10B or more today, each against its own average; past days use today's list, which leans toward stocks that have risen.",
              "这些是评分之外的事实，不计入评分。52 周高点取近 252 个交易日的最高收盘价。市场宽度统计今天市值 100 亿美元以上的美股，看各自是否站上自己的均线；过去的比例也按今天的名单回算，名单偏向已经上涨的股票。",
            )}
          </InfoTip>
        </h2>
        <IndexSwitch index={index} onIndex={onIndex} />
      </div>
      {error && !context ? (
        <Card className="space-y-4 p-6" role="alert">
          <p className="text-sm text-muted-foreground">
            {c("Market backdrop failed to load.", "大盘状态加载失败。")}
          </p>
          <Button variant="outline" size="sm" onClick={onRetry}>
            {c("Retry", "重试")}
          </Button>
        </Card>
      ) : !context ? (
        <ContentLoading label={c("Loading market backdrop", "正在加载大盘状态")}>
          <Skeleton className="h-56 w-full rounded-3xl" />
        </ContentLoading>
      ) : (
        <Card className="grid gap-12 p-6 md:p-8 lg:grid-cols-3 lg:gap-14">
          <div className="min-w-0 space-y-6">
            <h3 className="flex items-baseline justify-between gap-2 text-base font-medium text-muted-foreground">
              {c("From the 52-week high", "距 52 周高点")}
              {ownDate(facts?.date)}
            </h3>
            {facts ? (
              <>
                <p className="figure text-5xl font-semibold leading-none tracking-tight">
                  {signedPercent(facts.drawdown)}
                </p>
                <dl className="space-y-3 text-sm">
                  <Fact label={c("Close", "收盘")}>{price(facts.close)}</Fact>
                  <Fact label={c("High", "高点")}>
                    {price(facts.high)}
                    <span className="ml-2 text-xs font-normal text-muted-foreground">
                      {date(facts.high_date, true)}
                    </span>
                  </Fact>
                  <Fact label={c("From the 200-day average", "距 200 日均线")}>
                    {signedPercent(facts.average_distance)}
                  </Fact>
                  <Fact label="RSI 14">{facts.rsi?.toFixed(1) ?? "—"}</Fact>
                </dl>
              </>
            ) : (
              missing
            )}
          </div>
          <div className="min-w-0 space-y-6">
            <h3 className="flex items-baseline justify-between gap-2 text-base font-medium text-muted-foreground">
              {c("Market breadth", "市场宽度")}
              {ownDate(breadth?.date)}
            </h3>
            {breadth ? (
              <>
                <BreadthBar
                  label={c("Above the 50-day average", "站上 50 日均线")}
                  share={breadth.above_50}
                />
                <BreadthBar
                  label={c("Above the 200-day average", "站上 200 日均线")}
                  share={breadth.above_200}
                />
              </>
            ) : (
              missing
            )}
          </div>
          <div className="min-w-0 space-y-6">
            <h3 className="flex items-baseline justify-between gap-2 text-base font-medium text-muted-foreground">
              {c("CNN Fear & Greed", "CNN 恐慌与贪婪")}
              {ownDate(mood?.date)}
            </h3>
            {mood ? <MoodScale score={mood.score} /> : missing}
          </div>
        </Card>
      )}
    </section>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="figure text-right font-medium">{children}</dd>
    </div>
  );
}

function BreadthBar({ label, share }: { label: string; share: Share }) {
  const c = useCopy();
  const percent = sharePercent(share);
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-muted-foreground">{label}</span>
        <span className="figure text-3xl font-semibold tracking-tight">{percent.toFixed(1)}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div
          className="h-full rounded-full bg-[rgb(var(--primary))]"
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="figure text-xs text-muted-foreground">
        {c(`${share[0]} of ${share[1]} stocks`, `${share[1]} 只中 ${share[0]} 只`)}
      </p>
    </div>
  );
}

function MoodScale({ score }: { score: number }) {
  const c = useCopy();
  const band = bandFor(score);
  const label = (rating: keyof typeof FEAR_GREED_RATINGS) =>
    c(FEAR_GREED_RATINGS[rating].en, FEAR_GREED_RATINGS[rating].zh);
  return (
    <>
      <p className="flex items-baseline gap-2.5">
        <span className="figure text-5xl font-semibold leading-none tracking-tight">
          {score.toFixed(1)}
        </span>
        <span className="text-xl font-semibold">{label(band.rating)}</span>
      </p>
      <div aria-hidden>
        <div className="relative">
          <div className="flex h-2 gap-px overflow-hidden rounded-full">
            {FEAR_GREED_BANDS.map((item) => (
              <span
                key={item.rating}
                className={item === band ? "bg-[rgb(var(--primary)/0.55)]" : "bg-foreground/15"}
                style={{ width: `${item.to - item.from}%` }}
              />
            ))}
          </div>
          <span
            className="absolute top-1/2 h-4 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[rgb(var(--primary))] outline outline-2 outline-card"
            style={{ left: `${score}%` }}
          />
        </div>
        <div className="figure relative mt-2 h-4 text-xs text-muted-foreground">
          {FEAR_GREED_BANDS.slice(1).map((item) => (
            <span
              key={item.rating}
              className="absolute -translate-x-1/2"
              style={{ left: `${item.from}%` }}
            >
              {item.from}
            </span>
          ))}
        </div>
      </div>
    </>
  );
}

interface Series {
  key: keyof ContextPoint;
  name: string;
  color: string;
  format: (value: number) => string;
}

/** The backdrop on the score chart's own sessions: hovering any chart moves the cursor in all. */
export function LinkedHistory({
  points,
  index,
  onIndex,
  shortDates,
}: {
  points: LinkedPoint[];
  index: IndexKey;
  onIndex: (index: IndexKey) => void;
  shortDates: boolean;
}) {
  const c = useCopy();
  const percent = (value: number) => `${value.toFixed(1)}%`;
  const indexKey = index === "SPX" ? "spx" : "ndx";
  return (
    <div className="space-y-10">
      <Panel
        points={points}
        title={<IndexSwitch index={index} onIndex={onIndex} />}
        series={[
          {
            key: indexKey,
            name: c(...INDEX_LABELS[index]),
            color: "rgb(var(--primary))",
            format: price,
          },
          {
            key: `${indexKey}_ma200`,
            name: c("200-day average", "200 日均线"),
            color: "rgb(var(--muted-foreground))",
            format: price,
          },
        ]}
        domain={["auto", "auto"]}
        tick={(value) => value.toLocaleString("en-US")}
      />
      <Panel
        points={points}
        title={c("Market breadth", "市场宽度")}
        series={[
          {
            key: "above_50",
            name: c("Above 50-day", "站上 50 日均线"),
            color: "rgb(var(--primary))",
            format: percent,
          },
          {
            key: "above_200",
            name: c("Above 200-day", "站上 200 日均线"),
            color: "rgb(var(--muted-foreground))",
            format: percent,
          },
        ]}
        domain={[0, 100]}
        ticks={[0, 50, 100]}
        lines={[50]}
        tick={(value) => `${value}%`}
      />
      <Panel
        points={points}
        title={c("CNN Fear & Greed", "CNN 恐慌与贪婪")}
        series={[
          {
            key: "fear_greed",
            name: c("Reading", "读数"),
            color: "rgb(var(--primary))",
            format: (value) => value.toFixed(1),
          },
        ]}
        domain={[0, 100]}
        ticks={[0, 25, 50, 75, 100]}
        lines={[25, 75]}
        tick={String}
        axis={shortDates ? "short" : "full"}
      />
    </div>
  );
}

function Panel({
  points,
  title,
  series,
  domain,
  ticks,
  lines = [],
  tick,
  axis,
}: {
  points: LinkedPoint[];
  title: React.ReactNode;
  series: Series[];
  domain: [number | "auto", number | "auto"];
  ticks?: number[];
  lines?: number[];
  tick: (value: number) => string;
  axis?: "short" | "full";
}) {
  const c = useCopy();
  const date = useDate();
  const spans = series.map((item) => valueSpan(points, item.key));
  const empty = spans.every((span) => span === null);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h3 className="text-sm font-medium">{title}</h3>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {series.map((item, i) => {
            const span = spans[i];
            if (!span) return null;
            return (
              <li key={item.key} className="inline-flex items-center gap-1.5">
                <span
                  className="h-0.5 w-4 rounded-full"
                  style={{ background: item.color }}
                  aria-hidden
                />
                {item.name}
                <span className="figure font-medium text-foreground">
                  {item.format(span.last[item.key] as number)}
                </span>
                {span.first.date !== points[0].date && (
                  <span className="figure">
                    {c(`from ${date(span.first.date)}`, `始于 ${date(span.first.date)}`)}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      {empty ? (
        <p className="text-sm text-muted-foreground">
          {c("No data for this range", "该区间暂无数据")}
        </p>
      ) : (
        <div className={cn("min-w-0", axis ? "h-40" : "h-36")}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={points}
              syncId={HISTORY_SYNC_ID}
              margin={HISTORY_MARGIN}
              accessibilityLayer
            >
              {stageSpans(points).map((span) => (
                <ReferenceArea
                  key={`${span.start}-${span.stage}`}
                  x1={span.start}
                  x2={span.end}
                  fill={stageFill(span.stage, 0.2)}
                  fillOpacity={1}
                  strokeOpacity={0}
                />
              ))}
              <CartesianGrid vertical={false} stroke="rgb(var(--foreground) / 0.06)" />
              <XAxis
                dataKey="date"
                hide={!axis}
                tickLine={false}
                axisLine={false}
                minTickGap={48}
                tickFormatter={(value) => date(value, axis === "short")}
                tick={{ fill: "rgb(var(--muted-foreground))", fontSize: 11 }}
              />
              <YAxis
                domain={domain}
                ticks={ticks}
                tickCount={4}
                tickLine={false}
                axisLine={false}
                width={HISTORY_AXIS_WIDTH}
                tickFormatter={tick}
                tick={{ fill: "rgb(var(--muted-foreground))", fontSize: 11 }}
              />
              {lines.map((y) => (
                <ReferenceLine
                  key={y}
                  y={y}
                  stroke="rgb(var(--muted-foreground) / 0.4)"
                  strokeDasharray="3 4"
                />
              ))}
              <Tooltip
                labelFormatter={(value) => date(String(value))}
                formatter={(value: number, _name, item) => [
                  series.find((entry) => entry.key === item.dataKey)?.format(value) ?? value,
                  item.name,
                ]}
                contentStyle={TOOLTIP_STYLE}
              />
              {series.map((item) => (
                <Line
                  key={item.key}
                  dataKey={item.key}
                  name={item.name}
                  stroke={item.color}
                  strokeWidth={1.75}
                  dot={false}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
