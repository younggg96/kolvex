"use client";

import { Plus, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { quietTrackClass } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import type { MarketInstrument } from "@/lib/marketBenchmarks";
import {
  changeFromStart,
  mergeRows,
  monthTicks,
  sameWindow,
  shownGap,
  weeklyRows,
} from "@/lib/marketCompare";
import { MARKET_RANGES, type MarketObservation } from "@/lib/marketObservations";
import { useVisiblePolling } from "@/hooks/useVisiblePolling";
import { loadMarketSeries, type MarketRangeKey } from "@/lib/marketSeries";
import { cn } from "@/lib/utils";
import { useCopy } from "./shared";
import { signedPercent, withSign } from "@/lib/format";

/** Five lines stay readable on a phone, and these slots pass the palette validator as a set. */
const SLOTS = [1, 2, 3, 4, 5] as const;
const slotColor = (slot: number) => `rgb(var(--compare-${slot}))`;
const percent = (value: number) => signedPercent(value);

type Loaded = { state: "loading" | "ready" | "error"; points: MarketObservation[] };

function defaultSelection(instruments: readonly MarketInstrument[]) {
  const picks = instruments.filter((item) => !item.daily).slice(0, 4);
  return Object.fromEntries(picks.map((item, index) => [item.symbol, SLOTS[index]])) as Record<
    string,
    number
  >;
}

/** Months of daily closes tangle several lines together, so these ranges plot one point a week. */
const WEEKLY_RANGES: readonly MarketRangeKey[] = ["1Y", "YTD"];
const axisPercent = (value: number) =>
  withSign(value, (magnitude) => `${Number(magnitude.toFixed(2))}%`, { digits: 2 });

function CompareChart({
  instruments,
  range,
  attempt,
  label,
}: {
  instruments: readonly MarketInstrument[];
  range: MarketRangeKey;
  attempt: number;
  label: string;
}) {
  const c = useCopy();
  // A symbol keeps its slot while selected, so removing one line never repaints the others.
  const [selected, setSelected] = useState(() => defaultSelection(instruments));
  const [series, setSeries] = useState<Record<string, Loaded>>({});
  const [retry, setRetry] = useState(0);
  const intraday = range === "1D" || range === "1W";
  const blocked = (item: MarketInstrument) => range === "1D" && Boolean(item.daily);
  const active = instruments.filter((item) => selected[item.symbol] && !blocked(item));
  const activeKey = active.map((item) => item.symbol).join("|");
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  useVisiblePolling(refresh, 60_000, intraday && active.length > 0);

  const lastForce = useRef(`${attempt}/${retry}/${revision}`);
  useEffect(() => {
    const controller = new AbortController();
    const forceKey = `${attempt}/${retry}/${revision}`;
    const force = lastForce.current !== forceKey;
    lastForce.current = forceKey;
    active.forEach((item) => {
      const key = `${item.symbol}/${range}`;
      setSeries((current) =>
        current[key]?.state === "ready" && !force
          ? current
          : { ...current, [key]: { state: "loading", points: current[key]?.points ?? [] } },
      );
      loadMarketSeries(item, range, { force, signal: controller.signal })
        .then((points) => {
          if (!controller.signal.aborted)
            setSeries((current) => ({
              ...current,
              [key]: { state: points.length > 1 ? "ready" : "error", points },
            }));
        })
        .catch(() => {
          if (!controller.signal.aborted)
            setSeries((current) => ({
              ...current,
              [key]: { state: "error", points: current[key]?.points ?? [] },
            }));
        });
    });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `activeKey` stands in for the instruments it lists.
  }, [activeKey, range, attempt, retry, revision]);

  const lines = useMemo(
    () =>
      active.flatMap((item) => {
        const points = changeFromStart(series[`${item.symbol}/${range}`]?.points ?? []);
        return points.length
          ? [{ key: `s${selected[item.symbol]}`, slot: selected[item.symbol], item, points }]
          : [];
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeKey, range, series, selected],
  );
  const weekly = WEEKLY_RANGES.includes(range);
  const rows = useMemo(() => {
    const merged = mergeRows(lines);
    return weekly ? weeklyRows(merged, lines) : merged;
  }, [lines, weekly]);
  const ticks = useMemo(() => (weekly ? monthTicks(rows) : undefined), [rows, weekly]);
  const pending = active.some(
    (item) =>
      series[`${item.symbol}/${range}`]?.state === "loading" || !series[`${item.symbol}/${range}`],
  );
  const failed = active.filter((item) => series[`${item.symbol}/${range}`]?.state === "error");
  const latestOf = (line: (typeof lines)[number]) => line.points[line.points.length - 1].value;
  // The order is the range result and stays put while scrubbing, so rows never jump under the reader.
  const ranked = [...lines].sort((a, b) => latestOf(b) - latestOf(a));
  const waiting = active.filter((item) => !lines.some((line) => line.item.symbol === item.symbol));
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  // Browsers replay a tap as mouse events after the finger lifts; those must not restart scrubbing.
  const touchEnded = useRef(-Infinity);
  const endTouch = () => {
    touchEnded.current = performance.now();
    setScrubTime(null);
  };
  const scrubRow = scrubTime === null ? undefined : rows.find((row) => row.t === scrubTime);
  const valueOf = (line: (typeof lines)[number]) =>
    scrubRow ? (scrubRow[line.key] as number | undefined) : latestOf(line);
  const shownValues = lines.flatMap((line) => valueOf(line) ?? []);
  const low = Math.min(0, ...shownValues);
  const span = Math.max(0, ...shownValues) - low || 1;

  const [pinned, setPinned] = useState<string | null>(null);
  const [pointed, setPointed] = useState<string | null>(null);
  const isActive = (symbol: string | null) => lines.some((line) => line.item.symbol === symbol);
  const focused = isActive(pointed) ? pointed : isActive(pinned) ? pinned : null;

  const best = ranked[0];
  const worst = ranked[ranked.length - 1];
  const settled = waiting.every((item) => series[`${item.symbol}/${range}`]?.state === "error");
  const gap = ranked.length > 1 && settled ? shownGap(latestOf(best), latestOf(worst)) : 0;
  const aligned = sameWindow(lines);
  const rangeLabel = MARKET_RANGES.find((item) => item.key === range)!;
  const atCap = Object.keys(selected).length >= SLOTS.length;

  const addable = instruments.filter((item) => !active.includes(item));

  const toggle = (symbol: string) =>
    setSelected((current) => {
      if (current[symbol]) {
        const next = { ...current };
        delete next[symbol];
        return next;
      }
      const used = new Set(Object.values(current));
      const slot = SLOTS.find((value) => !used.has(value));
      return slot ? { ...current, [symbol]: slot } : current;
    });

  const formatTime = (t: number) =>
    new Intl.DateTimeFormat(
      c("en-US", "zh-CN"),
      range === "1D"
        ? { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/New_York" }
        : intraday
          ? { month: "2-digit", day: "2-digit" }
          : weekly
            ? { month: "short", timeZone: "UTC" }
            : { month: "2-digit", day: "2-digit", timeZone: "UTC" },
    ).format(t);
  const formatFull = (t: number) =>
    new Intl.DateTimeFormat(
      c("en-US", "zh-CN"),
      intraday
        ? {
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
            timeZone: "America/New_York",
          }
        : { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "UTC" },
    ).format(t);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl border border-foreground/10 glass-card bg-card-glass p-3 sm:p-4">
      {gap > 0 && aligned && (
        <p className="mb-3 shrink-0 text-base font-semibold leading-6 text-foreground md:text-lg">
          {c(
            `Highest: ${best.item.en} ${percent(latestOf(best))} · Lowest: ${worst.item.en} ${percent(latestOf(worst))} · Gap ${gap.toFixed(2)} pts`,
            `最高：${best.item.zh} ${percent(latestOf(best))} · 最低：${worst.item.zh} ${percent(latestOf(worst))} · 相差 ${gap.toFixed(2)} 个百分点`,
          )}
        </p>
      )}
      {gap > 0 && !aligned && (
        <p className="mb-3 shrink-0 text-sm leading-6 text-muted-foreground">
          {c(
            "These instruments trade at different hours, so their returns cover different periods. Choose a longer range to compare them.",
            "这些标的的交易时段不同，涨跌幅的起止时间不一致，不宜直接比高低。可选更长区间对比。",
          )}
        </p>
      )}
      <div className="flex min-h-0 flex-1 flex-col gap-3 md:flex-row-reverse md:gap-6">
        <div className="flex max-h-[45%] shrink-0 flex-col overflow-y-auto md:max-h-none md:w-72">
          {active.length > 0 && (
            <p className="figure shrink-0 px-2 pb-1 text-xs text-muted-foreground">
              {scrubRow
                ? c(`As of ${formatFull(scrubRow.t)}`, `截至 ${formatFull(scrubRow.t)}`)
                : c(`${rangeLabel.en} change, high to low`, `${rangeLabel.zh} 涨跌幅，从高到低`)}
            </p>
          )}
          <ul className="shrink-0" onPointerLeave={() => setPointed(null)}>
            {ranked.map((line) => {
              const value = valueOf(line);
              const { symbol } = line.item;
              const name = c(line.item.en, line.item.zh);
              return (
                <li
                  key={symbol}
                  onPointerEnter={(event) => {
                    if (event.pointerType === "mouse") setPointed(symbol);
                  }}
                  className={cn(
                    "flex items-center rounded-2xl transition-colors duration-150 motion-reduce:transition-none",
                    focused === symbol && "bg-foreground/[0.06]",
                  )}
                >
                  <button
                    type="button"
                    aria-pressed={pinned === symbol}
                    title={c("Highlight this line", "突出这条线")}
                    onClick={() => setPinned((current) => (current === symbol ? null : symbol))}
                    className="min-h-9 min-w-0 flex-1 rounded-2xl px-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-foreground/40 md:py-2.5"
                  >
                    <span className="flex items-center gap-2">
                      <span
                        aria-hidden
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: slotColor(line.slot) }}
                      />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>
                      <span className="figure text-base font-semibold">{signedPercent(value)}</span>
                    </span>
                    <span aria-hidden className="relative mt-2 hidden h-1.5 md:block">
                      <span
                        className="absolute inset-y-0 w-px bg-foreground/30"
                        style={{ left: `${(-low / span) * 100}%` }}
                      />
                      {value !== undefined && (
                        <span
                          className="absolute inset-y-0 rounded-full"
                          style={{
                            left: `${((Math.min(0, value) - low) / span) * 100}%`,
                            width: `${(Math.abs(value) / span) * 100}%`,
                            backgroundColor: slotColor(line.slot),
                          }}
                        />
                      )}
                    </span>
                  </button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-9 w-9 shrink-0 rounded-full text-muted-foreground"
                    aria-label={c(`Remove ${name}`, `移除${name}`)}
                    onClick={() => toggle(symbol)}
                  >
                    <X className="h-3.5 w-3.5" aria-hidden />
                  </Button>
                </li>
              );
            })}
            {waiting.map((item) => {
              const name = c(item.en, item.zh);
              return (
                <li key={item.symbol} className="flex min-h-9 items-center gap-2 pl-2">
                  <span
                    aria-hidden
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: slotColor(selected[item.symbol]) }}
                  />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>
                  {series[`${item.symbol}/${range}`]?.state === "error" ? (
                    <span className="text-muted-foreground">—</span>
                  ) : (
                    <Skeleton className="h-4 w-16" />
                  )}
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-9 w-9 shrink-0 rounded-full text-muted-foreground"
                    aria-label={c(`Remove ${name}`, `移除${name}`)}
                    onClick={() => toggle(item.symbol)}
                  >
                    <X className="h-3.5 w-3.5" aria-hidden />
                  </Button>
                </li>
              );
            })}
          </ul>
          {addable.length > 0 && (
            <div
              role="group"
              aria-label={c(
                `Add instruments, up to ${SLOTS.length}`,
                `添加对比标的，最多 ${SLOTS.length} 项`,
              )}
              className="mt-2 flex shrink-0 gap-2 overflow-x-auto scrollbar-hide md:flex-wrap md:pt-3"
            >
              {addable.map((item) => {
                const off = blocked(item);
                return (
                  <button
                    key={item.symbol}
                    type="button"
                    disabled={off || atCap}
                    title={
                      off
                        ? c(
                            "Daily data has no intraday line. Choose a longer range.",
                            "日度数据没有日内走势，请选择更长区间。",
                          )
                        : atCap
                          ? c(
                              `Up to ${SLOTS.length} lines. Remove one first.`,
                              `最多对比 ${SLOTS.length} 项，请先移除一项。`,
                            )
                          : undefined
                    }
                    onClick={() => toggle(item.symbol)}
                    className="inline-flex min-h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 text-[0.8125rem] font-medium text-muted-foreground transition-colors duration-150 hover:bg-foreground/[0.06] hover:text-foreground focus-visible:outline-none focus-visible:underline focus-visible:underline-offset-4 disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none bg-foreground/[0.05]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden />
                    {c(item.en, item.zh)}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        {/* Marks remount while scrubbing, which would lose the touchend of a finger that began on one. */}
        <div
          className="min-h-0 min-w-0 flex-1 touch-none select-none [&_.recharts-wrapper_*]:pointer-events-none"
          aria-busy={pending}
          role="img"
          aria-label={c(
            `${label}, change since the start of the range`,
            `${label}，区间起点以来的涨跌幅对比`,
          )}
          onTouchEnd={endTouch}
          onTouchCancel={endTouch}
          onTouchStart={() => {
            touchEnded.current = -Infinity;
          }}
        >
          {!active.length ? (
            <p className="flex h-full items-center justify-center text-sm text-muted-foreground">
              {c("Choose at least one instrument.", "请至少选择一个标的。")}
            </p>
          ) : !rows.length && pending ? (
            <Skeleton className="h-full w-full" />
          ) : !rows.length ? (
            <p className="flex h-full items-center justify-center text-sm text-muted-foreground">
              {c("Comparison data is unavailable.", "暂无可对比的数据。")}
            </p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={rows}
                margin={{ top: 8, right: 0, left: 0, bottom: 0 }}
                onMouseMove={(state) => {
                  if (performance.now() - touchEnded.current < 600) return;
                  setScrubTime(state?.isTooltipActive ? Number(state.activeLabel) : null);
                }}
                onMouseLeave={() => setScrubTime(null)}
              >
                <CartesianGrid vertical={false} stroke="rgb(var(--border))" strokeOpacity={0.6} />
                <XAxis
                  dataKey="t"
                  type="number"
                  scale="time"
                  domain={["dataMin", "dataMax"]}
                  ticks={ticks}
                  tickFormatter={formatTime}
                  tick={{ fill: "rgb(var(--muted-foreground))", fontSize: 12 }}
                  tickLine={false}
                  axisLine={{ stroke: "rgb(var(--border))" }}
                  minTickGap={weekly ? 16 : 48}
                />
                <YAxis
                  orientation="right"
                  width={52}
                  tickFormatter={(value) => axisPercent(Number(value))}
                  tick={{ fill: "rgb(var(--muted-foreground))", fontSize: 12 }}
                  tickLine={false}
                  axisLine={false}
                  domain={["auto", "auto"]}
                />
                <ReferenceLine y={0} stroke="rgb(var(--foreground) / 0.3)" />
                {/* Drives scrubbing only: the values show in the ranking, so nothing covers the lines. */}
                <Tooltip isAnimationActive={false} cursor={false} content={() => null} />
                {scrubRow && (
                  <ReferenceLine x={scrubRow.t} stroke="rgb(var(--foreground) / 0.25)" />
                )}
                {[...lines]
                  .sort(
                    (a, b) => Number(a.item.symbol === focused) - Number(b.item.symbol === focused),
                  )
                  .map((line) => (
                    <Line
                      key={line.key}
                      dataKey={line.key}
                      name={c(line.item.en, line.item.zh)}
                      type="linear"
                      stroke={slotColor(line.slot)}
                      strokeWidth={line.item.symbol === focused ? 3 : 2}
                      strokeOpacity={focused && line.item.symbol !== focused ? 0.2 : 1}
                      strokeLinejoin="round"
                      dot={false}
                      activeDot={false}
                      isAnimationActive={false}
                    />
                  ))}
                {lines.map((line) => {
                  const last = line.points[line.points.length - 1];
                  const value = valueOf(line);
                  if (value === undefined) return null;
                  return (
                    <ReferenceDot
                      key={line.key}
                      x={scrubRow?.t ?? last.t}
                      y={value}
                      r={4}
                      ifOverflow="visible"
                      fill={slotColor(line.slot)}
                      fillOpacity={focused && line.item.symbol !== focused ? 0.2 : 1}
                      stroke="rgb(var(--card))"
                      strokeWidth={2}
                    />
                  );
                })}
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
      {failed.length > 0 && (
        <div
          role="status"
          className="mt-2 flex shrink-0 flex-wrap items-center gap-2 text-xs text-muted-foreground"
        >
          <p>
            {c(
              `${failed.map((item) => item.en).join(", ")} unavailable.`,
              `${failed.map((item) => item.zh).join("、")}暂不可用。`,
            )}
          </p>
          <Button size="xs" variant="ghost" onClick={() => setRetry((value) => value + 1)}>
            {c("Retry", "重试")}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Opens on the page's range; changing it here leaves the page behind untouched. */
export default function MarketCompareDialog({
  instruments,
  initialRange,
  attempt,
  title,
  onClose,
}: {
  instruments: readonly MarketInstrument[];
  initialRange: MarketRangeKey;
  attempt: number;
  title: string;
  onClose: () => void;
}) {
  const c = useCopy();
  const [range, setRange] = useState(initialRange);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        layout="fullscreen"
        showCloseButton={false}
        className="flex flex-col gap-3 px-[16px] pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] md:px-8"
      >
        <div className="flex shrink-0 items-center justify-between gap-3">
          <DialogTitle className="min-w-0 truncate pr-0 text-lg">
            {title} · {c("Compare", "对比")}
          </DialogTitle>
          <DialogClose asChild>
            <Button
              variant="outline"
              size="icon"
              className="h-10 w-10 shrink-0 rounded-full"
              aria-label={c("Close comparison", "关闭对比")}
            >
              <X className="h-4 w-4" aria-hidden />
            </Button>
          </DialogClose>
        </div>
        <SegmentedControl
          size="toolbar"
          label={c("Chart range", "走势区间")}
          value={range}
          onChange={setRange}
          className={cn(
            quietTrackClass,
            "shrink-0 self-start overflow-x-auto scrollbar-hide max-md:!flex max-md:w-full",
          )}
          itemClassName="max-md:flex-1 max-md:px-1"
          options={MARKET_RANGES.map((item) => ({ value: item.key, label: c(item.en, item.zh) }))}
        />
        <CompareChart instruments={instruments} range={range} attempt={attempt} label={title} />
        <DialogDescription className="shrink-0 text-xs leading-5 text-muted-foreground [@media(max-height:500px)]:hidden">
          {c(
            "Each line starts at 0% at the beginning of the range. 1Y and YTD plot the last value of each week; returns use the latest value. Yields and spreads show relative change in their level, not basis points.",
            "各线以区间起点为 0%。1年和 YTD 按每周最后一个数据画线，涨跌幅按最新值计算。收益率和利差显示数值本身的相对变化，不是基点变动。",
          )}
        </DialogDescription>
      </DialogContent>
    </Dialog>
  );
}
