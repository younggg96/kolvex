"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useCopy } from "@/components/decision/shared";
import { Card, quietTrackClass } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/info-tip";
import { Reveal, RevealCard } from "@/components/ui/reveal";
import { RollingNumber } from "@/components/ui/rolling-number";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useChartMotion } from "@/hooks/useChartMotion";
import { signedPercent, withSign } from "@/lib/format";

const symbols = ["SPX", "NDX", "RUT"] as const;
type SymbolId = (typeof symbols)[number];
type Snapshot = {
  date: string;
  close: number;
  position: number;
  change: number;
  percentile: number;
  triggers: { days: number; level: number; distance: number; trend: number }[];
  scenarios: { move: number; week: number; month: number }[];
  history: { date: string; close: number; position: number }[];
  backtest: { start: string; returnPct: number; benchmark: number; drawdown: number };
};
const ranges = { "3M": 63, "1Y": 252, "3Y": 756, "10Y": Infinity };
const points = (v: number) =>
  v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const delta = (v: number) => withSign(v, (n) => n.toFixed(2), { digits: 2 });
const tone = (v: number) => (Math.abs(v) < 0.005 ? "" : v > 0 ? "text-positive" : "text-negative");

export function CtaView() {
  const c = useCopy();
  const [selected, select] = useState<SymbolId>("SPX");
  const [rows, setRows] = useState<Partial<Record<SymbolId, Snapshot | null>>>({});
  const [refresh, setRefresh] = useState(0);
  const names = {
    SPX: c("S&P 500", "标普 500"),
    NDX: c("Nasdaq 100", "纳斯达克 100"),
    RUT: c("Russell 2000", "罗素 2000"),
  };
  useEffect(() => {
    const controller = new AbortController();
    setRows({});
    for (const id of symbols) {
      fetch("/api/market-risk/cta/" + id, { signal: controller.signal, cache: "no-store" })
        .then(async (response) => {
          if (!response.ok) throw new Error();
          const row: Snapshot = await response.json();
          if (
            !row.history?.length ||
            !row.triggers?.length ||
            !row.scenarios?.length ||
            !row.backtest
          )
            throw new Error();
          if (!controller.signal.aborted) setRows((prev) => ({ ...prev, [id]: row }));
        })
        .catch(() => {
          if (!controller.signal.aborted) setRows((prev) => ({ ...prev, [id]: null }));
        });
    }
    return () => controller.abort();
  }, [refresh]);
  const data = rows[selected];
  return (
    <div className="space-y-8 tabular-nums md:space-y-12">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="text-xl font-semibold tracking-tight">
            {c("CTA trend model", "CTA 趋势仓位模型")}
          </h2>
          <span className="text-xs font-medium text-muted-foreground">Beta</span>
          <InfoTip label={c("About this model", "模型说明")}>
            {c(
              "Model estimates, not actual fund flows, with no significant power to predict returns. Daily changes are in percentage points.",
              "模型估算，非真实资金流，对后续涨跌无显著预测力。日变动单位为百分点。",
            )}
          </InfoTip>
        </div>
        <Button variant="outline" size="sm" onClick={() => setRefresh((v) => v + 1)}>
          {c("Refresh", "刷新")}
        </Button>
      </div>
      <div className="grid grid-cols-3 gap-2 sm:gap-6">
        {symbols.map((id) => {
          const d = rows[id];
          return (
            <button
              key={id}
              aria-pressed={id === selected}
              onClick={() => select(id)}
              className={
                "rounded-3xl p-3 text-left transition-colors sm:p-7 " +
                (selected === id
                  ? "bg-foreground/[0.12]"
                  : "bg-card-glass hover:bg-foreground/[0.06]")
              }
            >
              <div className="text-xs font-medium sm:text-base">{names[id]}</div>
              {d ? (
                <>
                  <div className="my-3 text-xl font-semibold leading-none tracking-tight sm:text-5xl">
                    <RollingNumber value={d.position} text={signedPercent(d.position, 1)} />
                  </div>
                  <div className="text-xs text-muted-foreground sm:text-sm">
                    {Math.abs(d.change) < 0.005
                      ? c("Flat", "持平")
                      : d.change > 0
                        ? c("Model adds", "模型加仓")
                        : c("Model trims", "模型减仓")}{" "}
                    <span className={tone(d.change)}>{delta(d.change)}</span>
                  </div>
                </>
              ) : d === null ? (
                <p className="mt-2 text-xs">{c("Unavailable", "暂无数据")}</p>
              ) : (
                <Skeleton className="my-3 h-9 w-full" />
              )}
            </button>
          );
        })}
      </div>
      {data ? (
        <Details data={data} name={names[selected]} />
      ) : data === null ? (
        <Card role="alert" className="p-6">
          {c(
            "Complete closing data unavailable. Try refreshing later.",
            "暂未获取到完整的日线数据，请稍后刷新。",
          )}
        </Card>
      ) : (
        <Skeleton className="h-80 rounded-3xl" />
      )}
    </div>
  );
}

function Details({ data: d, name }: { data: Snapshot; name: string }) {
  const c = useCopy();
  const [range, setRange] = useState<keyof typeof ranges>("1Y");
  const history = useMemo(() => d.history.slice(-ranges[range]), [d.history, range]);
  const motion = useChartMotion(history);
  const position = c("Model exposure", "模型仓位");
  const close = c("Index close", "指数收盘");
  const muted = "rgb(var(--muted-foreground))";
  const bt = d.backtest;
  return (
    <>
      <RevealCard className="space-y-6 p-5 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">
              {name} · {points(d.close)}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {d.date} {c("ET close", "美东收盘")} · {c("10Y exposure percentile", "十年仓位分位")}{" "}
              {d.percentile.toFixed(1)}%
            </p>
          </div>
          <SegmentedControl
            size="toolbar"
            className={quietTrackClass}
            label={c("Range", "历史区间")}
            options={(Object.keys(ranges) as (keyof typeof ranges)[]).map((value) => ({
              value,
              label: value,
            }))}
            value={range}
            onChange={setRange}
          />
        </div>
        <div className="flex justify-between text-xs">
          <span className="font-medium text-primary">━ {position}</span>
          <span className="text-muted-foreground">{close} ━</span>
        </div>
        <Reveal rise={false} className="chart-draw h-64 sm:h-80">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={history}>
              <XAxis
                dataKey="date"
                tickFormatter={(v) => v.slice(2, 10)}
                minTickGap={38}
                tick={{ fill: muted, fontSize: 12 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                width={42}
                domain={[-100, 100]}
                ticks={[-100, -50, 0, 50, 100]}
                unit="%"
                tick={{ fill: muted, fontSize: 12 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                width={46}
                yAxisId="index"
                orientation="right"
                domain={["auto", "auto"]}
                tick={{ fill: muted, fontSize: 12 }}
                axisLine={false}
                tickLine={false}
              />
              <ReferenceLine y={0} stroke={muted} strokeOpacity={0.4} strokeDasharray="3 4" />
              <Tooltip
                contentStyle={{ background: "rgb(var(--card))", borderRadius: 12, border: "none" }}
                formatter={(v: number, n: string) =>
                  n === position ? signedPercent(v) : points(v)
                }
              />
              <Line
                yAxisId="index"
                name={close}
                dataKey="close"
                dot={false}
                {...motion}
                stroke={muted}
                strokeWidth={1.5}
              />
              <Line
                name={position}
                dataKey="position"
                dot={false}
                {...motion}
                stroke="rgb(var(--primary))"
                strokeWidth={2}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </Reveal>
      </RevealCard>
      <div className="grid gap-8 lg:grid-cols-2">
        <RevealCard className="space-y-6 p-5 sm:p-8">
          <h2 className="font-semibold">
            {c("Next close · trend thresholds", "下一收盘日 · 趋势触发点")}{" "}
            <InfoTip label={c("About trend thresholds", "趋势触发点说明")}>
              {c(
                "Each threshold changes one trend signal. The total exposure change also depends on volatility and the other signals.",
                "触发点只表示单个周期的趋势转向。总仓位变化还取决于其他周期和波动率。",
              )}
            </InfoTip>
          </h2>
          <div className="grid grid-cols-4 text-xs text-muted-foreground">
            <span>{c("Trend", "当前趋势")}</span>
            <span className="text-right">{c("Level", "临界点位")}</span>
            <span className="text-right">{c("Distance", "距离")}</span>
            <span className="text-right">{c("Cross", "信号")}</span>
          </div>
          {d.triggers.map((t) => (
            <div key={t.days} className="grid grid-cols-4 items-center text-sm">
              <span>
                {t.days}
                {c("D", "日")}{" "}
                {t.trend === 0
                  ? c("Flat", "中性")
                  : t.trend > 0
                    ? c("Bull", "偏多")
                    : c("Bear", "偏空")}
              </span>
              <span className="text-right">{points(t.level)}</span>
              <span className="text-right">{signedPercent(t.distance)}</span>
              <span
                className={
                  "text-right " +
                  (t.trend === 0 ? "" : t.trend > 0 ? "text-negative" : "text-positive")
                }
              >
                {t.trend === 0
                  ? "—"
                  : t.trend > 0
                    ? c("Below ↓", "跌破转空")
                    : c("Above ↑", "突破转多")}
              </span>
            </div>
          ))}
        </RevealCard>
        <RevealCard className="space-y-6 p-5 sm:p-8">
          <h2 className="font-semibold">
            {c("Simulated exposure change (pp)", "模拟仓位变化（百分点）")}{" "}
            <InfoTip label={c("About the simulation", "模拟方法说明")}>
              {c(
                "Constant daily returns. Positive means adding exposure (including covering shorts), negative means trimming it (including new shorts).",
                "假设每日等比例涨跌。正值为加仓（含空头回补），负值为减仓（含新增空头）。",
              )}
            </InfoTip>
          </h2>
          <div className="grid grid-cols-3 text-xs text-muted-foreground">
            <span>{c("Index move", "指数涨跌")}</span>
            <span className="text-right">{c("5 sessions", "5 个交易日")}</span>
            <span className="text-right">{c("21 sessions", "21 个交易日")}</span>
          </div>
          {d.scenarios.map((s) => (
            <div key={s.move} className="grid grid-cols-3 text-sm">
              <span>{signedPercent(s.move, 0)}</span>
              {[s.week, s.month].map((v, i) => (
                <span key={i} className={"text-right " + tone(v)}>
                  {delta(v)}
                </span>
              ))}
            </div>
          ))}
        </RevealCard>
      </div>
      <RevealCard className="space-y-6 p-5 sm:p-8">
        <h2 className="font-semibold">
          {c("10Y backtest", "十年回测")}{" "}
          <span className="ml-2 text-xs font-normal text-muted-foreground">
            {bt.start} — {d.date}
          </span>
        </h2>
        <div className="grid grid-cols-3 gap-2">
          {[
            [c("Model return", "模型累计收益"), bt.returnPct],
            [c("Index return", "指数累计收益"), bt.benchmark],
            [c("Max drawdown", "模型最大回撤"), bt.drawdown],
          ].map(([label, value]) => (
            <div key={label}>
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="mt-2 text-xl font-semibold leading-none tracking-tight sm:text-4xl">
                {signedPercent(Number(value))}
              </p>
            </div>
          ))}
        </div>
        <details className="text-sm leading-relaxed text-muted-foreground">
          <summary className="cursor-pointer">
            {c("Model and limitations", "计算方法与局限")}
          </summary>
          <p className="mt-3">
            {c(
              "Yahoo Finance daily prices. Distance from 20/60/200-day averages scales linearly to ±1 at ±2%, weighted 30/40/30%. Exposure is reduced when 20-day annualized volatility exceeds 15%. Each index is modeled independently.",
              "使用 Yahoo Finance 日线。价格相对 20、60、200 日均线的偏离在 ±2% 内线性映射到 ±1，超出后封顶，权重为 30%、40%、30%。20 日年化波动率超过 15% 时按比例降仓。各指数独立计算。",
            )}
          </p>
          <p className="mt-2">
            {c(
              "Trades at the next open, marked to the last close. Excludes costs, dividends, financing and futures rolls. This simulation cannot verify actual CTA trades.",
              "按次日开盘调仓，最后按收盘估值。未计交易成本、分红、融资及期货换月。回测无法验证真实 CTA 交易。",
            )}
          </p>
          <p className="mt-2">
            {c(
              "The model uses index prices only, with no fund holdings or trading data. In a ten-year test through 2026-12-28, neither exposure nor its daily change significantly predicted returns over the next 1, 5 or 21 sessions.",
              "模型只用指数价格，不含基金持仓或成交数据。截至 2026-12-28 的十年检验中，仓位和日变动对之后 1、5、21 个交易日的涨跌均无统计显著的预测力。",
            )}
          </p>
        </details>
      </RevealCard>
    </>
  );
}
