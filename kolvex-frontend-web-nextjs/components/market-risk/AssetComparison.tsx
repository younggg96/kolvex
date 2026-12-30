"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useCopy } from "@/components/decision/shared";
import { Button } from "@/components/ui/button";
import { ContentLoading } from "@/components/ui/content-loading";
import { InfoTip } from "@/components/ui/info-tip";
import { Reveal, RevealCard } from "@/components/ui/reveal";
import { Skeleton } from "@/components/ui/skeleton";
import { useChartMotion } from "@/hooks/useChartMotion";
import { signedPercent } from "@/lib/format";
import {
  INDEX_LABELS,
  compareReturns,
  fetchMarketContext,
  pointsInRange,
  type AssetKey,
  type MarketContext,
} from "@/lib/marketContext";
import type { HistoryRange } from "@/lib/marketRisk";

import { RangeSwitch } from "./RangeSwitch";
import { HISTORY_AXIS_WIDTH, HISTORY_MARGIN, TOOLTIP_STYLE, useDate } from "./shared";

/** The same instruments as the quote cards above, so the two sections cannot disagree. */
const ASSETS: Record<AssetKey, { name: [string, string]; color: string }> = {
  dxy: { name: ["US dollar index (DXY)", "美元指数 DXY"], color: "rgb(var(--compare-1))" },
  wti: { name: ["WTI crude oil futures", "WTI 原油期货"], color: "rgb(var(--compare-3))" },
  gold: { name: ["Gold futures", "黄金期货"], color: "rgb(var(--compare-2))" },
};
const KEYS = Object.keys(ASSETS) as AssetKey[];

/** Dollar, oil and gold against the S&P 500: percent moves from one start day. */
export function AssetComparison() {
  const c = useCopy();
  const [range, setRange] = useState<HistoryRange>("1Y");
  const [context, setContext] = useState<MarketContext | null>(null);
  const [error, setError] = useState(false);
  const load = useCallback(() => {
    let current = true;
    setError(false);
    fetchMarketContext(range)
      .then((data) => current && setContext(data))
      .catch(() => current && setError(true));
    return () => {
      current = false;
    };
  }, [range]);
  useEffect(load, [load]);

  const ready = context?.range === range;
  const compared = useMemo(
    () => (ready ? compareReturns(pointsInRange(context.points, range), ["spx", ...KEYS]) : null),
    [ready, context, range],
  );
  const failed = error && !ready;
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-xl font-semibold tracking-[-0.01em]">
          {c("Compared with the S&P 500", "与标普 500 对比")}
          <InfoTip label={c("About these prices", "数据说明")}>
            {c(
              "Daily closes from Yahoo for the same dollar index and futures as the cards above, through the last completed US session. The cards show the latest price, so they can be ahead of this chart. Futures are front-month, so contract rolls can add small jumps.",
              "与上方卡片相同的美元指数和期货，取 Yahoo 每日收盘价，截至最近一个已收盘的美股交易日。卡片显示最新价，可能比图中更新。期货为近月合约，换月时可能有小幅跳动。",
            )}
          </InfoTip>
        </h2>
        <RangeSwitch range={range} onRange={setRange} />
      </div>
      <RevealCard className="p-6 md:p-8">
        {failed ? (
          <div role="alert" className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {c("The comparison failed to load.", "对比数据加载失败。")}
            </p>
            <Button variant="outline" size="sm" onClick={load}>
              {c("Retry", "重试")}
            </Button>
          </div>
        ) : !ready ? (
          <ContentLoading label={c("Loading comparison", "正在加载对比")}>
            <Skeleton className="h-64 w-full rounded-lg md:h-72" />
          </ContentLoading>
        ) : compared && compared.rows.length > 1 ? (
          <Comparison compared={compared} range={range} />
        ) : (
          <p className="text-sm text-muted-foreground">
            {c("No data for this range", "该区间暂无数据")}
          </p>
        )}
      </RevealCard>
    </section>
  );
}

function Comparison({
  compared,
  range,
}: {
  compared: NonNullable<ReturnType<typeof compareReturns>>;
  range: HistoryRange;
}) {
  const c = useCopy();
  const date = useDate();
  const { rows, keys, start } = compared;
  const motion = useChartMotion(rows);
  const end = rows[rows.length - 1].date;
  const series = keys.map((key) => {
    const own = key === "spx" || key === "ndx" ? null : ASSETS[key];
    return {
      key,
      name: own ? c(...own.name) : c(...INDEX_LABELS.SPX),
      color: own ? own.color : "rgb(var(--foreground))",
      last: rows.findLast((row) => row[key] !== undefined)!,
    };
  });
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <h3 className="text-sm font-medium">
          {c(`Change since ${date(start)}`, `${date(start)}以来涨跌幅`)}
        </h3>
        <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
          {series.map((item) => (
            <li key={item.key} className="inline-flex items-center gap-1.5">
              <span
                className="h-0.5 w-4 rounded-full"
                style={{ background: item.color }}
                aria-hidden
              />
              {item.name}
              <span className="figure font-medium text-foreground">
                {signedPercent(item.last[item.key], 1)}
              </span>
              {item.last.date !== end && (
                <span className="figure">
                  {c(`to ${date(item.last.date, true)}`, `截至 ${date(item.last.date, true)}`)}
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>
      <Reveal rise={false} className="chart-draw h-64 min-w-0 md:h-72">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={HISTORY_MARGIN} accessibilityLayer>
            <CartesianGrid vertical={false} stroke="rgb(var(--foreground) / 0.06)" />
            <XAxis
              dataKey="date"
              tickLine={false}
              axisLine={false}
              minTickGap={48}
              tickFormatter={(value) => date(value, range === "1M" || range === "3M")}
              tick={{ fill: "rgb(var(--muted-foreground))", fontSize: 11 }}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={HISTORY_AXIS_WIDTH}
              tickFormatter={(value) => `${value}%`}
              tick={{ fill: "rgb(var(--muted-foreground))", fontSize: 11 }}
            />
            <ReferenceLine
              y={0}
              stroke="rgb(var(--muted-foreground) / 0.4)"
              strokeDasharray="3 4"
            />
            <Tooltip
              labelFormatter={(value) => date(String(value))}
              formatter={(value: number, name: string) => [signedPercent(value, 1), name]}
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
                connectNulls
                {...motion}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </Reveal>
    </div>
  );
}
