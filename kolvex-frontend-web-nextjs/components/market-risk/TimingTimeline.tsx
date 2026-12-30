"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ReferenceDot, ReferenceLine } from "recharts";
import { useCopy } from "@/components/decision/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ContentLoading } from "@/components/ui/content-loading";
import { InfoTip } from "@/components/ui/info-tip";
import { Reveal, RevealCard } from "@/components/ui/reveal";
import { Skeleton } from "@/components/ui/skeleton";
import { FEAR_GREED_RATINGS, bandFor } from "@/lib/fearGreed";
import { signedPercent } from "@/lib/format";
import { INDEX_LABELS, pointsInRange, type IndexKey } from "@/lib/marketContext";
import type { HistoryRange } from "@/lib/marketRisk";
import {
  LATER_SESSIONS,
  TIMING_LIMITS,
  timingSpans,
  type TimingDay,
  type TimingPoint,
  type TimingReading,
  type TimingSide,
} from "@/lib/marketTiming";
import { cn } from "@/lib/utils";

import { IndexSwitch } from "./MarketBackdrop";
import { useDate } from "./shared";
import {
  DOWN_COLOR,
  LINE_COLOR,
  SECOND_LINE_COLOR,
  TrendLegend,
  TrendLines,
  UP_COLOR,
} from "./TrendLines";

const SYNC_ID = "market-timing";
const SIDE_COLOR: Record<TimingSide, string> = { buy: UP_COLOR, sell: DOWN_COLOR };
const SIDE_FILL: Record<TimingSide, string> = {
  buy: "rgb(var(--chart-up) / 0.14)",
  sell: "rgb(var(--chart-down) / 0.14)",
};

type Copy = ReturnType<typeof useCopy>;

const price = (value: number) =>
  value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sideName = (side: TimingSide, c: Copy) =>
  side === "buy" ? c("Buy", "买点") : c("Sell", "卖点");

const READINGS: Record<
  TimingReading,
  { en: string; zh: string; format: (value: number) => string }
> = {
  fear_greed: { en: "Fear & Greed", zh: "恐慌与贪婪", format: (value) => value.toFixed(1) },
  vix: { en: "VIX", zh: "VIX", format: (value) => value.toFixed(2) },
  rsi: { en: "RSI", zh: "RSI", format: (value) => value.toFixed(1) },
  stretch: { en: "vs 200-day", zh: "距 200 日均线", format: signedPercent },
};

/** Index, mood, volatility and momentum on one time axis, with the rule's buy and sell points. */
export function TimingTimeline({
  days,
  timingPoints,
  range,
  failed,
  onRetry,
  index,
  onIndex,
}: {
  /** Every loaded session; null while loading or when a reading is missing. */
  days: TimingDay[] | null;
  timingPoints: TimingPoint[];
  range: HistoryRange;
  failed: boolean;
  onRetry: () => void;
  index: IndexKey;
  onIndex: (index: IndexKey) => void;
}) {
  const c = useCopy();
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-xl font-semibold">
          {c("Market timing", "买卖时机")}
          <InfoTip label={c("How the points are set", "买卖点规则说明")}>
            {c(
              `A buy point needs two of three on one close: Fear & Greed at ${TIMING_LIMITS.buy.fear_greed} or below, VIX at ${TIMING_LIMITS.buy.vix} or above, RSI 14 at ${TIMING_LIMITS.buy.rsi} or below. A sell point needs two of: Fear & Greed at ${TIMING_LIMITS.sell.fear_greed} or above, the index ${TIMING_LIMITS.sell.stretch}% or more above its 200-day average, RSI 14 at ${TIMING_LIMITS.sell.rsi} or above. Shaded days meet the rule; the triangle is the first of them, and days within five sessions count as one point. Points are only known after the close. They come from fixed rules, not a forecast: since 2012 the index still rose on average after sell points, only more slowly than usual, so a sell point means overheated, not about to fall.`,
              `买点：同一天收盘满足三项中的两项——恐慌与贪婪 ≤ ${TIMING_LIMITS.buy.fear_greed}、VIX ≥ ${TIMING_LIMITS.buy.vix}、RSI 14 ≤ ${TIMING_LIMITS.buy.rsi}。卖点：满足两项——恐慌与贪婪 ≥ ${TIMING_LIMITS.sell.fear_greed}、指数高出 200 日均线 ${TIMING_LIMITS.sell.stretch}% 以上、RSI 14 ≥ ${TIMING_LIMITS.sell.rsi}。底色是满足条件的日子，三角标在第一天，相隔不超过 5 个交易日算同一次。要等收盘后才能确认。这是固定规则，不是预测：2012 年以来，卖点之后指数平均仍在上涨，只是比平时慢，所以卖点表示过热，不代表马上会跌。`,
            )}
          </InfoTip>
        </h2>
        <IndexSwitch index={index} onIndex={onIndex} />
      </div>
      {days ? (
        <Timeline days={days} timingPoints={timingPoints} range={range} index={index} />
      ) : failed ? (
        <Card className="space-y-4 p-6" role="alert">
          <p className="text-sm text-muted-foreground">
            {c(
              "Some readings failed to load, so no points are marked.",
              "部分指标加载失败，暂时无法标注买卖点。",
            )}
          </p>
          <Button variant="outline" size="sm" onClick={onRetry}>
            {c("Retry", "重试")}
          </Button>
        </Card>
      ) : (
        <ContentLoading label={c("Loading buy and sell points", "正在加载买卖点")}>
          <Skeleton className="h-[48rem] w-full rounded-3xl" />
        </ContentLoading>
      )}
    </section>
  );
}

function Timeline({
  days,
  timingPoints,
  range,
  index,
}: {
  days: TimingDay[];
  timingPoints: TimingPoint[];
  range: HistoryRange;
  index: IndexKey;
}) {
  const c = useCopy();
  const date = useDate();
  const [active, setActive] = useState<TimingDay | null>(null);
  const shownDays = useMemo(() => pointsInRange(days, range), [days, range]);
  const spans = useMemo(
    () => timingSpans(shownDays).map((span) => ({ ...span, fill: SIDE_FILL[span.side] })),
    [shownDays],
  );
  const points = timingPoints.filter((point) => point.day.date >= (shownDays[0]?.date ?? ""));
  // Sources publish at different hours: each row falls back to its own latest reading.
  const latest = (key: "close" | "fear_greed" | "vix" | "rsi") =>
    active ?? [...days].reverse().find((day) => day[key] !== null) ?? null;

  const dates = points.map((point) => (
    <ReferenceLine
      key={`${point.side}-${point.day.date}`}
      x={point.day.date}
      stroke={SIDE_COLOR[point.side]}
      strokeDasharray="3 3"
    />
  ));
  const chart = { points: shownDays, syncId: SYNC_ID, spans, onActive: setActive };
  const [en, zh] = INDEX_LABELS[index];
  const close = latest("close");
  const mood = latest("fear_greed");
  const vix = latest("vix");
  const rsi = latest("rsi");
  const line = { color: LINE_COLOR };
  const indexSeries = [
    { key: "close" as const, name: c(en, zh), ...line, format: price },
    {
      key: "ma200" as const,
      name: c("200-day average", "200 日均线"),
      color: SECOND_LINE_COLOR,
      format: price,
    },
  ];

  return (
    <RevealCard className="space-y-8 p-6 md:p-8">
      <Reveal rise={false} className="space-y-8 lg:space-y-6">
        <Row
          title={c(en, zh)}
          day={close}
          value={close?.close == null ? "—" : price(close.close)}
          note={
            close?.stretch == null
              ? null
              : c(
                  `${signedPercent(close.stretch)} from the 200-day average`,
                  `距 200 日均线 ${signedPercent(close.stretch)}`,
                )
          }
          limits={[["sell", "stretch", `≥ +${TIMING_LIMITS.sell.stretch}%`]]}
          tall
          legend={
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              <TrendLegend items={indexSeries} />
              <ul className="flex gap-x-4 text-xs text-muted-foreground">
                {(["buy", "sell"] as const).map((side) => (
                  <li key={side} className="inline-flex items-center gap-1.5">
                    <Triangle side={side} />
                    {sideName(side, c)}
                  </li>
                ))}
              </ul>
            </div>
          }
        >
          <TrendLines
            {...chart}
            series={indexSeries}
            tick={(value) => value.toLocaleString("en-US", { maximumFractionDigits: 0 })}
            overlay={[
              ...dates,
              ...points.map((point) => (
                <ReferenceDot
                  key={`mark-${point.side}-${point.day.date}`}
                  x={point.day.date}
                  y={point.close}
                  shape={({ cx, cy }: { cx?: number; cy?: number }) => (
                    <PointMark
                      cx={cx}
                      cy={cy}
                      side={point.side}
                      label={point.side === "buy" ? c("Buy", "买") : c("Sell", "卖")}
                    />
                  )}
                />
              )),
            ]}
          />
        </Row>
        <Row
          title={c("CNN Fear & Greed", "CNN 恐慌与贪婪")}
          day={mood}
          value={mood?.fear_greed == null ? "—" : mood.fear_greed.toFixed(1)}
          note={
            mood?.fear_greed == null
              ? null
              : c(
                  FEAR_GREED_RATINGS[bandFor(mood.fear_greed).rating].en,
                  FEAR_GREED_RATINGS[bandFor(mood.fear_greed).rating].zh,
                )
          }
          limits={[
            ["buy", "fear_greed", `≤ ${TIMING_LIMITS.buy.fear_greed}`],
            ["sell", "fear_greed", `≥ ${TIMING_LIMITS.sell.fear_greed}`],
          ]}
        >
          <TrendLines
            {...chart}
            series={[
              {
                key: "fear_greed",
                name: c("Reading", "读数"),
                ...line,
                format: READINGS.fear_greed.format,
              },
            ]}
            domain={[0, 100]}
            ticks={[0, 25, 50, 75, 100]}
            lines={[TIMING_LIMITS.buy.fear_greed, TIMING_LIMITS.sell.fear_greed]}
            tick={String}
            overlay={dates}
          />
        </Row>
        <Row
          title="VIX"
          day={vix}
          value={vix?.vix == null ? "—" : vix.vix.toFixed(2)}
          limits={[["buy", "vix", `≥ ${TIMING_LIMITS.buy.vix}`]]}
        >
          <TrendLines
            {...chart}
            series={[{ key: "vix", name: "VIX", ...line, format: READINGS.vix.format }]}
            lines={[TIMING_LIMITS.buy.vix]}
            tick={String}
            overlay={dates}
          />
        </Row>
        <Row
          title="RSI 14"
          day={rsi}
          value={rsi?.rsi == null ? "—" : rsi.rsi.toFixed(1)}
          limits={[
            ["buy", "rsi", `≤ ${TIMING_LIMITS.buy.rsi}`],
            ["sell", "rsi", `≥ ${TIMING_LIMITS.sell.rsi}`],
          ]}
        >
          <TrendLines
            {...chart}
            series={[{ key: "rsi", name: "RSI 14", ...line, format: READINGS.rsi.format }]}
            domain={[0, 100]}
            ticks={[0, 30, 50, 70, 100]}
            lines={[TIMING_LIMITS.buy.rsi, TIMING_LIMITS.sell.rsi]}
            tick={String}
            axis="short"
            overlay={dates}
          />
        </Row>
      </Reveal>
      {points.length ? (
        <table className="w-full text-sm">
          <caption className="sr-only">{c(`${en} buy and sell points`, `${zh}买卖点列表`)}</caption>
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="pb-2 text-left font-normal">{c("Point", "买卖点")}</th>
              <th className="pb-2 text-right font-normal">{c("Close", "当日收盘")}</th>
              <th className="pb-2 text-right font-normal">
                {c(`${LATER_SESSIONS} sessions on`, `${LATER_SESSIONS} 个交易日后`)}
              </th>
              <th className="pb-2 text-right font-normal">{c("To date", "至今")}</th>
            </tr>
          </thead>
          <tbody>
            {[...points].reverse().map((point) => (
              <tr key={`${point.side}-${point.day.date}`} className="align-top">
                <td className="py-2 pr-3">
                  <span className="flex flex-wrap items-center gap-x-2 font-medium">
                    <Triangle side={point.side} />
                    {sideName(point.side, c)}
                    <span className="figure font-normal">{date(point.day.date)}</span>
                  </span>
                  <span className="figure mt-1 block text-xs text-muted-foreground">
                    {point.day[point.side]
                      .map((reading) => {
                        const { en, zh, format } = READINGS[reading];
                        return `${c(en, zh)} ${format(point.day[reading] as number)}`;
                      })
                      .join(" · ")}
                  </span>
                </td>
                <td className="figure py-2 text-right">{price(point.close)}</td>
                <td className="figure py-2 text-right">
                  {point.later === null ? c("Not yet", "未满") : signedPercent(point.later)}
                </td>
                <td className="figure py-2 text-right">{signedPercent(point.since)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-sm text-muted-foreground">
          {c("No buy or sell points in this range", "该区间没有买卖点")}
        </p>
      )}
    </RevealCard>
  );
}

/** One reading: its figure and limits on the left, its history on the shared axis on the right. */
function Row({
  title,
  day,
  value,
  note,
  limits,
  tall,
  legend,
  children,
}: {
  title: string;
  /** The hovered session, or the latest one with this reading. */
  day: TimingDay | null;
  value: string;
  note?: string | null;
  limits: [TimingSide, TimingReading, string][];
  tall?: boolean;
  legend?: ReactNode;
  children: ReactNode;
}) {
  const c = useCopy();
  const date = useDate();
  return (
    <div className="grid gap-4 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
      <div className="space-y-2">
        <h3 className="flex items-baseline justify-between gap-2 text-sm font-medium text-muted-foreground">
          {title}
          <span className="figure text-xs font-normal">{date(day?.date, true)}</span>
        </h3>
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="figure text-3xl font-semibold tracking-tight">{value}</span>
          {note && <span className="figure text-sm text-muted-foreground">{note}</span>}
        </p>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {limits.map(([side, reading, limit]) => {
            const met = day?.[side].includes(reading);
            return (
              <li
                key={side}
                className={cn(
                  "figure inline-flex items-center gap-1.5",
                  met ? "font-medium text-foreground" : "text-muted-foreground",
                )}
              >
                <Triangle side={side} muted={!met} />
                {sideName(side, c)} {limit}
                {met && c(" (met)", "（满足）")}
              </li>
            );
          })}
        </ul>
      </div>
      <div className="min-w-0 space-y-3">
        {legend}
        <div className={tall ? "h-72 max-md:h-60" : "h-36"}>{children}</div>
      </div>
    </div>
  );
}

function Triangle({ side, muted }: { side: TimingSide; muted?: boolean }) {
  return (
    <svg viewBox="0 0 10 10" className="h-2.5 w-2.5 shrink-0" aria-hidden>
      <path
        d={side === "buy" ? "M5 1 9.5 9h-9z" : "M5 9 9.5 1h-9z"}
        fill={muted ? SECOND_LINE_COLOR : SIDE_COLOR[side]}
      />
    </svg>
  );
}

/** Buy sits under the line pointing up, sell above it pointing down, each with its name. */
function PointMark({
  cx,
  cy,
  side,
  label,
}: {
  cx?: number;
  cy?: number;
  side: TimingSide;
  label: string;
}) {
  if (cx == null || cy == null) return <g />;
  const down = side === "buy" ? 1 : -1;
  const tip = cy + 6 * down;
  const base = tip + 10 * down;
  return (
    <g>
      <path
        d={`M${cx} ${tip}L${cx + 6} ${base}H${cx - 6}Z`}
        fill={SIDE_COLOR[side]}
        stroke="rgb(var(--card))"
        strokeWidth={1.5}
        paintOrder="stroke"
      />
      <text
        x={cx}
        y={base + (down > 0 ? 13 : -5)}
        textAnchor="middle"
        fontSize={11}
        fontWeight={600}
        fill="rgb(var(--foreground))"
        stroke="rgb(var(--card))"
        strokeWidth={3}
        paintOrder="stroke"
      >
        {label}
      </text>
    </g>
  );
}
