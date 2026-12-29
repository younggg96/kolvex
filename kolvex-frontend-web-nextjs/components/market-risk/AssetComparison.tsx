"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowUpRight } from "lucide-react";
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
import { Card } from "@/components/ui/card";
import { ContentLoading } from "@/components/ui/content-loading";
import { InfoTip } from "@/components/ui/info-tip";
import { Skeleton } from "@/components/ui/skeleton";
import { signedPercent } from "@/lib/format";
import {
  INDEX_LABELS,
  compareReturns,
  fetchMarketContext,
  pointsInRange,
  type AssetFacts,
  type AssetKey,
  type MarketContext,
} from "@/lib/marketContext";
import type { HistoryRange } from "@/lib/marketRisk";

import { RangeSwitch } from "./RangeSwitch";
import { HISTORY_AXIS_WIDTH, HISTORY_MARGIN, TOOLTIP_STYLE, useDate } from "./shared";

const ASSETS: Record<
  AssetKey,
  { name: [string, string]; unit: [string, string]; color: string; source: string }
> = {
  dollar: {
    name: ["Broad dollar index", "广义美元指数"],
    unit: ["Federal Reserve, Jan 2006 = 100", "美联储，2006 年 1 月 = 100"],
    color: "rgb(var(--compare-1))",
    source: "https://fred.stlouisfed.org/series/DTWEXBGS",
  },
  oil: {
    name: ["WTI crude spot", "WTI 原油现货"],
    unit: ["USD per barrel", "美元 / 桶"],
    color: "rgb(var(--compare-3))",
    source: "https://fred.stlouisfed.org/series/DCOILWTICO",
  },
  gold: {
    name: ["Gold futures", "黄金期货"],
    unit: ["COMEX close, USD per ounce", "COMEX 收盘，美元 / 盎司"],
    color: "rgb(var(--compare-2))",
    source: "https://finance.yahoo.com/quote/GC=F/",
  },
};
const KEYS = Object.keys(ASSETS) as AssetKey[];

/** Dollar, oil and gold against the S&P 500: where each stands, then moves from one start day. */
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
              "The broad dollar index is the Federal Reserve's trade-weighted index, not the DXY quoted in the news. The dollar and oil come from FRED, which publishes days late, so each value shows its own date. Gold is the front-month future, so contract rolls can add small jumps.",
              "广义美元指数是美联储的贸易加权指数，不是新闻里常说的 DXY。美元和石油来自 FRED，会晚几天公布，所以各自标出日期。黄金为近月期货，换月时可能有小幅跳动。",
            )}
          </InfoTip>
        </h2>
        <RangeSwitch range={range} onRange={setRange} />
      </div>
      <Card className="space-y-10 p-6 md:p-8">
        {context ? (
          <div className="grid gap-10 md:grid-cols-3 md:gap-8 lg:gap-14">
            {KEYS.map((key) => (
              <Asset key={key} asset={key} facts={context.assets?.[key] ?? null} />
            ))}
          </div>
        ) : (
          !failed && (
            <ContentLoading label={c("Loading prices", "正在加载价格")}>
              <Skeleton className="h-40 w-full rounded-lg" />
            </ContentLoading>
          )
        )}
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
      </Card>
    </section>
  );
}

function Asset({ asset, facts }: { asset: AssetKey; facts: AssetFacts | null }) {
  const c = useCopy();
  const date = useDate();
  const { name, unit, source } = ASSETS[asset];
  return (
    <div className="min-w-0 space-y-5">
      <div className="space-y-1">
        <h3 className="text-base font-medium text-muted-foreground">
          <a
            href={source}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {c(...name)}
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
          </a>
        </h3>
        <p className="text-xs text-muted-foreground">{c(...unit)}</p>
      </div>
      {facts ? (
        <>
          <div className="space-y-2">
            <p className="figure text-4xl font-semibold leading-none tracking-tight">
              {facts.value.toLocaleString("en-US", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </p>
            <p className="figure text-sm text-muted-foreground">
              {c(`As of ${date(facts.date, true)}`, `截至 ${date(facts.date, true)}`)}
            </p>
          </div>
          <dl className="space-y-3 text-sm">
            {(
              [
                [
                  c(
                    `From ${date(facts.previous_date, true)}`,
                    `较 ${date(facts.previous_date, true)}`,
                  ),
                  facts.change,
                ],
                [c("1 month", "近 1 个月"), facts.month_change],
                [c("1 year", "近 1 年"), facts.year_change],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between gap-3">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="figure font-medium">{signedPercent(value)}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          {c("Unavailable right now", "暂时无法加载")}
        </p>
      )}
    </div>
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
      <div className="h-64 min-w-0 md:h-72">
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
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
