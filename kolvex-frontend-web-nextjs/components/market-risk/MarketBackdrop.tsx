"use client";

import { ArrowUpRight } from "lucide-react";
import { useMemo, useState } from "react";
import Link from "next/link";
import { HeldMark, useCopy, WatchedMark } from "@/components/decision/shared";
import { useMyStocks } from "@/components/decision/useMyStocks";
import { Button } from "@/components/ui/button";
import { Card, quietTrackClass } from "@/components/ui/card";
import { ContentLoading } from "@/components/ui/content-loading";
import { InfoTip } from "@/components/ui/info-tip";
import { Reveal, RevealCard } from "@/components/ui/reveal";
import { RollingNumber } from "@/components/ui/rolling-number";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { FEAR_GREED_BANDS, FEAR_GREED_RATINGS, bandFor } from "@/lib/fearGreed";
import { signedPercent, withSign } from "@/lib/format";
import {
  INDEX_LABELS,
  bullBearSpread,
  dailyCounts,
  sharePercent,
  valueSpan,
  type AaiiWeek,
  type ContextPoint,
  type DailyCounts,
  type IndexKey,
  type LinkedPoint,
  type MarketContext,
  type PutCallDay,
  type Share,
} from "@/lib/marketContext";
import { useTranslation } from "@/lib/i18n/LanguageProvider";
import { stageSpans } from "@/lib/marketRisk";
import { marketStockHref } from "@/lib/stockLinks";
import { cn } from "@/lib/utils";

import { MoodBar } from "./MoodBar";
import { TONE_TEXT, moodTone, stageFill } from "./palette";
import { HISTORY_SYNC_ID, useDate } from "./shared";
import {
  DOWN_COLOR,
  LINE_COLOR,
  SECOND_LINE_COLOR,
  SignedColumns,
  TrendLegend,
  TrendLines,
  UP_COLOR,
  type TrendSeries,
} from "./TrendLines";

const CNN_SOURCE = "https://www.cnn.com/markets/fear-and-greed";
const CBOE_SOURCE = "https://www.cboe.com/markets/us/options/market-statistics/daily";
const AAII_SOURCE = "https://www.aaii.com/sentimentsurvey/sent_results?adv=yes";

/** The trend charts in one row of a panel share this height, so their time axes line up. */
const TREND = "mt-auto h-40 min-w-0";
const BACKDROP_SYNC_ID = "market-backdrop";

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
      size="toolbar"
      className={quietTrackClass}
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

/** Where the market stands: pullback, breadth and three sentiment gauges. Facts, not signals. */
export function MarketBackdrop({
  context,
  points,
  narrowRallies,
  error,
  onRetry,
  index,
  onIndex,
}: {
  context: MarketContext | null;
  /** The sessions in the chosen range: drawn, and averaged for the two daily counts. */
  points: ContextPoint[];
  /** Drawn sessions on which the chosen index rose while more stocks fell. */
  narrowRallies: string[];
  error: boolean;
  onRetry: () => void;
  index: IndexKey;
  onIndex: (index: IndexKey) => void;
}) {
  const c = useCopy();
  const date = useDate();
  const missing = (
    <p className="text-sm text-muted-foreground">{c("Unavailable right now", "暂时无法加载")}</p>
  );
  // Sources publish on different days, so each part names its own date.
  const ownDate = (value: string | undefined) =>
    value ? (
      <span className="figure text-xs font-normal text-muted-foreground">{date(value, true)}</span>
    ) : null;
  // Counts over the chosen range name its first and last session instead.
  const rangeDates = (counts: DailyCounts | null) => {
    if (!counts) return null;
    const [from, to] = [counts.days[0].date, counts.days[counts.days.length - 1].date];
    const short = from.slice(0, 4) === to.slice(0, 4);
    return (
      <span className="figure text-xs font-normal text-muted-foreground">
        {from === to ? date(to, true) : `${date(from, short)} – ${date(to, short)}`}
      </span>
    );
  };
  const moves = useMemo(() => dailyCounts(points, ["up", "down"]), [points]);
  const extremes = useMemo(() => dailyCounts(points, ["new_highs", "new_lows"]), [points]);
  const facts = context?.indexes?.[index];
  const breadth = context?.breadth;
  const mood = context?.fear_greed;
  const putCall = context?.put_call;
  const survey = context?.aaii;
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-xl font-semibold">
          {c("Market backdrop", "大盘状态")}
          <InfoTip label={c("About the market backdrop", "大盘状态说明")}>
            {c(
              "Facts, not signals; none of them enters the market risk score. The 52-week high is the highest daily close of the last 252 sessions. Breadth covers US-listed stocks worth $10B or more today, each against its own average; past days use today's list, which leans toward stocks that have risen. Up and down compare a close with the one before; a new high or low is a close beyond every close of the 251 sessions before it. The large figures for both are daily averages over the chosen range. Put/call divides put volume by call volume on Cboe's own exchanges; heavy put trading can be hedging, not a bearish bet. The marks on the small scales are 30 and 70 for RSI, and 1 for put/call, where both sides trade equally. AAII asks its members each week where stocks go over the next six months.",
              "这些是事实对照，不是买卖信号，也不计入市场风险评分。52 周高点取近 252 个交易日的最高收盘价。市场宽度统计今天市值 100 亿美元以上的美股，看各自是否站上自己的均线；过去的比例也按今天的名单回算，名单偏向已经上涨的股票。涨跌家数比较当天与前一交易日的收盘价；创新高 / 新低指收盘价超过此前 251 个交易日的全部收盘价；这两项的大数字是所选区间内每天的平均数。看跌/看涨比是 Cboe 旗下交易所的看跌期权成交量除以看涨期权成交量；看跌成交多也可能是对冲，不等于看空。小刻度条上的竖线：RSI 为 30 和 70，看跌/看涨比为 1（两边成交相等）。AAII 每周调查会员对未来六个月股市的看法。",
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
          <Skeleton className="h-[30rem] w-full rounded-3xl" />
        </ContentLoading>
      ) : (
        <div className="space-y-6">
          <RevealCard className="grid gap-12 p-6 md:p-8 lg:grid-cols-3 lg:gap-14">
            <Reveal rise={false} className="flex min-w-0 flex-col gap-6">
              <h3 className="flex items-baseline justify-between gap-2 text-base font-medium text-muted-foreground">
                {c("From the 52-week high", "距 52 周高点")}
                {ownDate(facts?.date)}
              </h3>
              {facts ? (
                <>
                  <p className="figure text-5xl font-semibold leading-none tracking-tight">
                    <RollingNumber value={facts.drawdown} text={signedPercent(facts.drawdown)} />
                  </p>
                  <dl className="space-y-3 text-sm">
                    <Fact label={c("High", "高点")}>
                      {price(facts.high)}
                      <span className="ml-2 text-xs font-normal text-muted-foreground">
                        {date(facts.high_date, true)}
                      </span>
                    </Fact>
                    <Fact label={c("From the 200-day average", "距 200 日均线")}>
                      {signedPercent(facts.average_distance)}
                    </Fact>
                    <Gauge
                      label="RSI 14"
                      value={facts.rsi}
                      text={facts.rsi?.toFixed(1) ?? "—"}
                      max={100}
                      marks={[30, 70]}
                      dot
                    />
                  </dl>
                  <IndexTrend points={points} index={index} high={facts.high} />
                </>
              ) : (
                missing
              )}
            </Reveal>
            <Reveal rise={false} className="flex min-w-0 flex-col gap-6">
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
                    second
                  />
                  <div className={TREND}>
                    <TrendLines
                      points={points}
                      syncId={BACKDROP_SYNC_ID}
                      series={breadthSeries(c)}
                      domain={[0, 100]}
                      ticks={[0, 50, 100]}
                      lines={[50]}
                      tick={(value) => `${value}%`}
                      axis="short"
                    />
                  </div>
                </>
              ) : (
                missing
              )}
            </Reveal>
            <Mood latest={mood ?? null} points={points} missing={missing} />
          </RevealCard>
          <RevealCard className="grid gap-12 p-6 md:p-8 lg:grid-cols-2 lg:gap-14">
            <Reveal rise={false} className="flex min-w-0 flex-col gap-6">
              <h3 className="flex flex-wrap items-baseline justify-between gap-2 text-base font-medium text-muted-foreground">
                {c("Stocks up and down", "涨跌家数")}
                {rangeDates(moves)}
              </h3>
              {breadth?.moves && moves ? (
                <Moves
                  latest={breadth.moves}
                  latestDate={breadth.date}
                  counts={moves}
                  index={index}
                  narrowRallies={narrowRallies}
                />
              ) : (
                missing
              )}
            </Reveal>
            <Reveal rise={false} className="flex min-w-0 flex-col gap-6">
              <h3 className="flex flex-wrap items-baseline justify-between gap-2 text-base font-medium text-muted-foreground">
                {c("52-week highs and lows", "52 周新高与新低")}
                {rangeDates(extremes)}
              </h3>
              {breadth?.extremes && extremes ? (
                <Extremes
                  latest={breadth.extremes}
                  stocks={breadth.extreme_stocks}
                  latestDate={breadth.date}
                  counts={extremes}
                  points={points}
                />
              ) : (
                missing
              )}
            </Reveal>
          </RevealCard>
          <RevealCard className="grid gap-12 p-6 md:p-8 lg:grid-cols-2 lg:gap-14">
            <Reveal rise={false} className="flex min-w-0 flex-col gap-6">
              <h3 className="flex items-baseline justify-between gap-2 text-base font-medium text-muted-foreground">
                <SourceLink href={CBOE_SOURCE}>
                  {c("Cboe put/call ratio", "Cboe 看跌/看涨比")}
                </SourceLink>
                {ownDate(putCall?.date)}
              </h3>
              {putCall ? (
                <PutCall day={putCall} previous={putCall.previous} points={points} />
              ) : (
                missing
              )}
            </Reveal>
            <Reveal rise={false} className="flex min-w-0 flex-col gap-6">
              <h3 className="flex items-baseline justify-between gap-2 text-base font-medium text-muted-foreground">
                <SourceLink href={AAII_SOURCE}>
                  {c("AAII investor survey", "AAII 散户情绪调查")}
                </SourceLink>
                {survey && (
                  <span className="figure text-xs font-normal text-muted-foreground">
                    {c(`Week of ${date(survey.date, true)}`, `${date(survey.date, true)}当周`)}
                  </span>
                )}
              </h3>
              {survey ? (
                <Survey week={survey} previous={survey.previous} points={points} />
              ) : (
                missing
              )}
            </Reveal>
          </RevealCard>
        </div>
      )}
    </section>
  );
}

type Copy = ReturnType<typeof useCopy>;

const percent = (value: number) => `${value.toFixed(1)}%`;

const breadthSeries = (c: Copy): TrendSeries<ContextPoint>[] => [
  {
    key: "above_50",
    name: c("Above 50-day", "站上 50 日均线"),
    color: LINE_COLOR,
    format: percent,
  },
  {
    key: "above_200",
    name: c("Above 200-day", "站上 200 日均线"),
    color: SECOND_LINE_COLOR,
    format: percent,
  },
];

const indexSeries = (c: Copy, index: IndexKey): TrendSeries<ContextPoint>[] => {
  const key = index === "SPX" ? "spx" : "ndx";
  return [
    { key, name: c(...INDEX_LABELS[index]), color: LINE_COLOR, format: price },
    {
      key: `${key}_ma200`,
      name: c("200-day average", "200 日均线"),
      color: SECOND_LINE_COLOR,
      format: price,
    },
  ];
};

const moodSeries = (c: Copy): TrendSeries<ContextPoint>[] => [
  {
    key: "fear_greed",
    name: c("Reading", "读数"),
    color: LINE_COLOR,
    format: (value) => value.toFixed(1),
  },
];

const putCallSeries = (c: Copy): TrendSeries<ContextPoint>[] => [
  {
    key: "put_call",
    name: c("Total", "全部"),
    color: LINE_COLOR,
    format: (value) => value.toFixed(2),
  },
  {
    key: "put_call_equity",
    name: c("Single stocks", "个股"),
    color: SECOND_LINE_COLOR,
    format: (value) => value.toFixed(2),
  },
];

/** The index under its 52-week high: the gap to the dashed line is the pullback. */
function IndexTrend({
  points,
  index,
  high,
}: {
  points: ContextPoint[];
  index: IndexKey;
  high: number;
}) {
  const c = useCopy();
  const series = indexSeries(c, index);
  return (
    <div className="mt-auto space-y-3">
      <TrendLegend
        items={[
          ...series,
          { name: c("52-week high", "52 周高点"), color: SECOND_LINE_COLOR, dashed: true },
        ]}
      />
      <div className={TREND}>
        <TrendLines
          points={points}
          syncId={BACKDROP_SYNC_ID}
          series={series}
          lines={[high]}
          tick={(value) => value.toLocaleString("en-US", { maximumFractionDigits: 0 })}
          axis="short"
        />
      </div>
    </div>
  );
}

function SourceLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {children}
      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
    </a>
  );
}

function PutCall({
  day,
  previous,
  points,
}: {
  day: PutCallDay;
  previous: PutCallDay | null;
  points: ContextPoint[];
}) {
  const c = useCopy();
  const date = useDate();
  const { locale } = useTranslation();
  const contracts = (value: number) =>
    value.toLocaleString(locale === "zh" ? "zh-CN" : "en-US", {
      notation: "compact",
      maximumFractionDigits: 1,
    });
  const series = putCallSeries(c);
  const products = [
    { label: c("Single stocks", "个股期权"), value: day.equity },
    { label: c("Index options", "指数期权"), value: day.index_options },
    { label: c("ETFs and ETNs", "ETF 等场内产品"), value: day.etp },
  ];
  // The mark at 1, where puts equal calls, stays inside the track on quiet days.
  const scale = Math.max(1.5, ...products.map((product) => product.value));
  return (
    <>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-2">
        <span className="figure text-5xl font-semibold leading-none tracking-tight">
          <RollingNumber value={day.total} text={day.total.toFixed(2)} />
        </span>
        <span className="text-base font-semibold">
          {day.total > 1
            ? c("More puts than calls traded", "看跌成交多于看涨")
            : day.total < 1
              ? c("More calls than puts traded", "看涨成交多于看跌")
              : c("Puts and calls even", "看跌与看涨持平")}
        </span>
        {previous && (
          <span className="figure w-full text-sm text-muted-foreground">
            {c(
              `${ratioChange(day.total - previous.total)} from ${date(previous.date, true)}`,
              `较 ${date(previous.date, true)} ${ratioChange(day.total - previous.total)}`,
            )}
          </span>
        )}
      </div>
      <dl className="space-y-3 text-sm">
        {products.map((product) => (
          <Gauge
            key={product.label}
            {...product}
            text={product.value.toFixed(2)}
            max={scale}
            marks={[1]}
            fill={leanFill(product.value)}
          />
        ))}
      </dl>
      <div className="space-y-2 text-sm">
        <div className="data-wipe flex h-2 gap-px overflow-hidden rounded-full" aria-hidden>
          <span
            className="bg-negative-fill"
            style={{ width: `${(100 * day.put_volume) / (day.put_volume + day.call_volume)}%` }}
          />
          <span className="flex-1 bg-positive-fill" />
        </div>
        <p className="figure flex justify-between gap-3 text-muted-foreground">
          <span>
            {c("Puts ", "看跌 ")}
            <span className="font-medium text-foreground">{contracts(day.put_volume)}</span>
            {c("", " 张")}
          </span>
          <span>
            {c("Calls ", "看涨 ")}
            <span className="font-medium text-foreground">{contracts(day.call_volume)}</span>
            {c("", " 张")}
          </span>
        </p>
      </div>
      <div className="mt-auto space-y-3">
        <TrendLegend items={series} />
        <div className={TREND}>
          <TrendLines
            points={points}
            syncId={BACKDROP_SYNC_ID}
            series={series}
            lines={[1]}
            tick={(value) => value.toFixed(2)}
            axis="short"
          />
        </div>
      </div>
    </>
  );
}

/** Two opposite daily averages side by side, over the green and red bar they split. */
function Versus({
  labels,
  average,
  digits = 0,
}: {
  labels: [string, string];
  average: DailyCounts["average"];
  digits?: number;
}) {
  const fills = ["bg-positive-fill", "bg-negative-fill"];
  return (
    <div className="space-y-4">
      <dl className="flex justify-between gap-4">
        {labels.map((label, i) => (
          <div key={label} className={cn("space-y-2", i === 1 && "text-right")}>
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="figure text-5xl font-semibold leading-none tracking-tight">
              <RollingNumber value={average[i]} text={average[i].toFixed(digits)} />
            </dd>
          </div>
        ))}
      </dl>
      <div className="data-wipe flex h-2 gap-px overflow-hidden rounded-full bg-muted" aria-hidden>
        {fills.map(
          (fill, i) =>
            average[i] > 0 && (
              <span key={fill} className={fill} style={{ flex: `${average[i]} 1 0%` }} />
            ),
        )}
      </div>
    </div>
  );
}

const netCount = (value: number) => withSign(value, String, { digits: 0 });

const daysOf = (c: Copy, part: number, all: number) =>
  c(`${part} of ${all} days`, `${all} 天中 ${part} 天`);

/** How many stocks took part each day, and how often the index rose without most of them. */
function Moves({
  latest: [up, down, unchanged],
  latestDate,
  counts,
  index,
  narrowRallies,
}: {
  latest: [number, number, number];
  latestDate: string;
  counts: DailyCounts;
  index: IndexKey;
  narrowRallies: string[];
}) {
  const c = useCopy();
  const date = useDate();
  const days = useMemo(
    () => counts.days.map((day) => ({ ...day, value: day.first - day.second })),
    [counts],
  );
  const last = narrowRallies[narrowRallies.length - 1];
  const [en, zh] = INDEX_LABELS[index];
  return (
    <>
      <Versus
        labels={[c("Up, daily average", "日均上涨"), c("Down, daily average", "日均下跌")]}
        average={counts.average}
      />
      <dl className="space-y-3 text-sm">
        <Fact label={c("More stocks up", "上涨股票更多")}>
          {daysOf(c, counts.firstAhead, days.length)}
        </Fact>
        <Fact label={c(`${en} up, more stocks down`, `${zh} 上涨但下跌股票更多`)}>
          {daysOf(c, narrowRallies.length, days.length)}
          {last && (
            <span className="ml-2 inline-block whitespace-nowrap text-xs font-normal text-muted-foreground">
              {c(`last ${date(last, true)}`, `最近 ${date(last, true)}`)}
            </span>
          )}
        </Fact>
        <Fact label={c(`Latest, ${date(latestDate, true)}`, `最新 ${date(latestDate, true)}`)}>
          {c(
            `${up} up, ${down} down, ${unchanged} unchanged`,
            `涨 ${up}，跌 ${down}，平 ${unchanged}`,
          )}
        </Fact>
      </dl>
      <div className="mt-auto space-y-3">
        <p className="text-xs text-muted-foreground">{c("Up minus down", "上涨减下跌")}</p>
        <div className={TREND}>
          <SignedColumns
            points={days}
            name={c("Up minus down", "上涨减下跌")}
            format={(value, day) =>
              c(
                `${netCount(value)} (${day.first} up, ${day.second} down)`,
                `${netCount(value)}（涨 ${day.first}，跌 ${day.second}）`,
              )
            }
          />
        </div>
      </div>
    </>
  );
}

const extremeSeries = (c: Copy): TrendSeries<ContextPoint>[] => [
  { key: "new_highs", name: c("New highs", "新高"), color: UP_COLOR, format: String },
  { key: "new_lows", name: c("New lows", "新低"), color: DOWN_COLOR, format: String },
];

type ExtremeStocks = NonNullable<NonNullable<MarketContext["breadth"]>["extreme_stocks"]>;

/** A broad sell-off sets a hundred new lows; the largest companies come first. */
const NAMED = 12;

function ExtremeNames({ label, stocks }: { label: string; stocks: ExtremeStocks["highs"] }) {
  const c = useCopy();
  const { marks } = useMyStocks();
  const [open, setOpen] = useState(false);
  if (!stocks.length) return null;
  return (
    <div>
      <h4 className="text-xs text-muted-foreground">
        {label} · {stocks.length}
      </h4>
      <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1.5 text-sm">
        {(open ? stocks : stocks.slice(0, NAMED)).map(({ symbol, name }) => {
          const mark = marks.get(symbol);
          return (
            <li key={symbol}>
              <Link
                href={marketStockHref(symbol)}
                prefetch={false}
                title={name}
                className="rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
              >
                {symbol}
              </Link>
              {mark === "held" ? <HeldMark /> : mark === "watched" ? <WatchedMark /> : null}
            </li>
          );
        })}
        {stocks.length > NAMED && (
          <li>
            <Button
              variant="text"
              className="text-xs"
              aria-expanded={open}
              onClick={() => setOpen((value) => !value)}
            >
              {open
                ? c("Show less", "收起")
                : c(`Show all ${stocks.length}`, `显示全部 ${stocks.length} 只`)}
            </Button>
          </li>
        )}
      </ul>
    </div>
  );
}

function Extremes({
  latest: [highs, lows, counted],
  stocks,
  latestDate,
  counts,
  points,
}: {
  latest: [number, number, number];
  stocks?: ExtremeStocks | null;
  latestDate: string;
  counts: DailyCounts;
  points: ContextPoint[];
}) {
  const c = useCopy();
  const date = useDate();
  const day = date(latestDate, true);
  const series = extremeSeries(c);
  return (
    <>
      <Versus
        labels={[
          c("New highs, daily average", "日均新高"),
          c("New lows, daily average", "日均新低"),
        ]}
        average={counts.average}
        digits={1}
      />
      <dl className="space-y-3 text-sm">
        <Fact label={c("More new highs", "新高更多")}>
          {daysOf(c, counts.firstAhead, counts.days.length)}
        </Fact>
        <Fact label={c(`Latest, ${day}`, `最新 ${day}`)}>
          {c(`${highs} highs, ${lows} lows`, `新高 ${highs}，新低 ${lows}`)}
        </Fact>
        <Fact label={c("Stocks counted that day", "当天计入的股票")}>
          {c(String(counted), `${counted} 只`)}
        </Fact>
      </dl>
      {stocks && (
        <div className="space-y-4">
          <ExtremeNames label={c(`New highs, ${day}`, `${day}创新高`)} stocks={stocks.highs} />
          <ExtremeNames label={c(`New lows, ${day}`, `${day}创新低`)} stocks={stocks.lows} />
        </div>
      )}
      <div className="mt-auto space-y-3">
        <TrendLegend items={series} />
        <div className={TREND}>
          <TrendLines
            points={points}
            syncId={BACKDROP_SYNC_ID}
            series={series}
            domain={[0, "auto"]}
            tick={String}
            axis="short"
          />
        </div>
      </div>
    </>
  );
}

const ratioChange = (value: number) => withSign(value, (m) => m.toFixed(2), { digits: 2 });

/** The side that traded more, as in the headline: puts above 1, calls below. */
const leanFill = (ratio: number) =>
  ratio > 1 ? "bg-negative-fill" : ratio < 1 ? "bg-positive-fill" : "bg-foreground/50";

/** Bullish and bearish read as up and down; the name and figure say which one it is too. */
const CAMPS = [
  { key: "bullish", en: "Bullish", zh: "看涨", fill: "bg-positive-fill" },
  { key: "neutral", en: "Neutral", zh: "中性", fill: "bg-foreground/15" },
  { key: "bearish", en: "Bearish", zh: "看跌", fill: "bg-negative-fill" },
] as const;

function Survey({
  week,
  previous,
  points: sessions,
}: {
  week: AaiiWeek;
  previous: AaiiWeek | null;
  points: ContextPoint[];
}) {
  const c = useCopy();
  const points = (value: number) => withSign(value, (m) => m.toFixed(1), { digits: 1 });
  const spread = bullBearSpread(week);
  const weeks = useMemo(
    () =>
      sessions.flatMap((point) =>
        point.aaii_spread == null ? [] : [{ date: point.date, value: point.aaii_spread }],
      ),
    [sessions],
  );
  return (
    <>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-2">
        <span className="figure text-5xl font-semibold leading-none tracking-tight">
          <RollingNumber value={spread} text={points(spread)} />
        </span>
        <span className="text-base font-semibold">
          {c("points, bullish minus bearish", "个百分点，看涨减看跌")}
        </span>
        {previous && (
          <span className="figure w-full text-sm text-muted-foreground">
            {c(
              `${points(bullBearSpread(previous))} the week before`,
              `前一周 ${points(bullBearSpread(previous))}`,
            )}
          </span>
        )}
      </div>
      <div className="data-wipe flex h-2 gap-px overflow-hidden rounded-full" aria-hidden>
        {CAMPS.map((camp) => (
          <span key={camp.key} className={camp.fill} style={{ width: `${week[camp.key]}%` }} />
        ))}
      </div>
      <dl className="space-y-3 text-sm">
        {CAMPS.map((camp) => (
          <div key={camp.key} className="flex items-baseline justify-between gap-3">
            <dt className="inline-flex items-center gap-2 text-muted-foreground">
              <span className={cn("h-2.5 w-2.5 rounded-sm", camp.fill)} aria-hidden />
              {c(camp.en, camp.zh)}
            </dt>
            <dd className="figure text-right font-medium">
              {week[camp.key].toFixed(1)}%
              {previous && (
                <span className="ml-2 text-xs font-normal text-muted-foreground">
                  {points(week[camp.key] - previous[camp.key])}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {weeks.length > 1 ? (
        <div className={TREND}>
          <SignedColumns
            points={weeks}
            name={c("Bullish minus bearish", "看涨减看跌")}
            format={points}
          />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          {c(
            "One survey a week. Choose 1M or longer to see the trend.",
            "每周只调查一次，选 1月 或更长可看走势。",
          )}
        </p>
      )}
    </>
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

/** A figure with its place on a scale: a bar from zero, or a dot between the marked zones. */
function Gauge({
  label,
  value,
  text,
  max,
  marks,
  dot,
  fill,
}: {
  label: string;
  value: number | null;
  text: string;
  max: number;
  marks: number[];
  dot?: boolean;
  /** Colour class of the bar. */
  fill?: string;
}) {
  const place = (at: number) => `${Math.min(100, Math.max(0, (100 * at) / max))}%`;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_3rem] items-center gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="relative h-1.5 rounded-full bg-foreground/10" aria-hidden>
        {value != null && !dot && (
          <span
            className={cn("data-wipe absolute inset-y-0 left-0 rounded-full", fill)}
            style={{ width: place(value) }}
          />
        )}
        {marks.map((mark) => (
          <span
            key={mark}
            className="absolute -inset-y-1 w-px bg-muted-foreground"
            style={{ left: place(mark) }}
          />
        ))}
        {value != null && dot && (
          <span
            className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[rgb(var(--primary))] outline outline-2 outline-card transition-[left] duration-500 motion-reduce:transition-none"
            style={{ left: place(value) }}
          />
        )}
      </dd>
      <dd className="figure text-right font-medium">{text}</dd>
    </div>
  );
}

/** The bar wears its line's colour, so it is also the key of the chart below. */
function BreadthBar({ label, share, second }: { label: string; share: Share; second?: boolean }) {
  const c = useCopy();
  const value = sharePercent(share);
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-muted-foreground">{label}</span>
        <span className="figure text-3xl font-semibold tracking-tight">
          <RollingNumber value={value} text={percent(value)} />
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div
          className="data-wipe h-full rounded-full"
          style={{ width: `${value}%`, background: second ? SECOND_LINE_COLOR : LINE_COLOR }}
        />
      </div>
      <p className="figure text-xs text-muted-foreground">
        {c(`${share[0]} of ${share[1]} stocks`, `${share[1]} 只中 ${share[0]} 只`)}
      </p>
    </div>
  );
}

/** CNN's reading and its history; hovering the line shows that day's reading instead. */
function Mood({
  latest,
  points,
  missing,
}: {
  latest: MarketContext["fear_greed"];
  points: ContextPoint[];
  missing: React.ReactNode;
}) {
  const c = useCopy();
  const date = useDate();
  const [active, setActive] = useState<ContextPoint | null>(null);
  const shown =
    active?.fear_greed != null ? { date: active.date, score: active.fear_greed } : latest;
  return (
    <Reveal rise={false} className="flex min-w-0 flex-col gap-6">
      <h3 className="flex items-baseline justify-between gap-2 text-base font-medium text-muted-foreground">
        <SourceLink href={CNN_SOURCE}>{c("CNN Fear & Greed", "CNN 恐慌与贪婪")}</SourceLink>
        {shown && (
          <span className="figure text-xs font-normal text-muted-foreground">
            {date(shown.date, true)}
          </span>
        )}
      </h3>
      {shown ? (
        <>
          <MoodScale score={shown.score} still={active !== null} />
          <div className={TREND}>
            <TrendLines
              points={points}
              syncId={BACKDROP_SYNC_ID}
              series={moodSeries(c)}
              domain={[0, 100]}
              ticks={[0, 25, 50, 75, 100]}
              lines={[25, 75]}
              tick={String}
              axis="short"
              onActive={setActive}
            />
          </div>
        </>
      ) : (
        missing
      )}
    </Reveal>
  );
}

/** `still` while the score follows the pointer over the chart. */
function MoodScale({ score, still }: { score: number; still: boolean }) {
  const c = useCopy();
  const band = bandFor(score);
  const label = (rating: keyof typeof FEAR_GREED_RATINGS) =>
    c(FEAR_GREED_RATINGS[rating].en, FEAR_GREED_RATINGS[rating].zh);
  return (
    <>
      <p className="flex items-baseline gap-2.5">
        <span
          className={cn(
            "figure text-5xl font-semibold leading-none tracking-tight",
            TONE_TEXT[moodTone(band.rating)],
          )}
        >
          <RollingNumber value={score} text={score.toFixed(1)} still={still} />
        </span>
        <span className="text-xl font-semibold">{label(band.rating)}</span>
      </p>
      <div className="data-wipe" aria-hidden>
        <MoodBar score={score} />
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
  return (
    <div className="space-y-10">
      <Panel
        points={points}
        title={<IndexSwitch index={index} onIndex={onIndex} />}
        series={indexSeries(c, index)}
        domain={["auto", "auto"]}
        tick={(value) => value.toLocaleString("en-US")}
      />
      <Panel
        points={points}
        title={c("Market breadth", "市场宽度")}
        series={breadthSeries(c)}
        domain={[0, 100]}
        ticks={[0, 50, 100]}
        lines={[50]}
        tick={(value) => `${value}%`}
      />
      <Panel
        points={points}
        title={c("CNN Fear & Greed", "CNN 恐慌与贪婪")}
        series={moodSeries(c)}
        domain={[0, 100]}
        ticks={[0, 25, 50, 75, 100]}
        lines={[25, 75]}
        tick={String}
      />
      <Panel
        points={points}
        title={c("Cboe put/call ratio", "Cboe 看跌/看涨比")}
        series={putCallSeries(c)}
        domain={["auto", "auto"]}
        lines={[1]}
        tick={(value) => value.toFixed(2)}
      />
      <Panel
        points={points}
        title={c("AAII bullish minus bearish", "AAII 看涨减看跌")}
        series={[
          {
            key: "aaii_spread",
            name: c("Weekly, points", "每周，百分点"),
            color: LINE_COLOR,
            format: (value) => withSign(value, (m) => m.toFixed(1), { digits: 1 }),
            weekly: true,
          },
        ]}
        domain={["auto", "auto"]}
        lines={[0]}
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
  series: TrendSeries<ContextPoint>[];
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
          <TrendLines
            points={points}
            series={series}
            domain={domain}
            ticks={ticks}
            lines={lines}
            tick={tick}
            axis={axis}
            syncId={HISTORY_SYNC_ID}
            spans={stageSpans(points).map((span) => ({
              ...span,
              fill: stageFill(span.stage, 0.2),
            }))}
          />
        </div>
      )}
    </div>
  );
}
