"use client";

import { useState, type ReactNode } from "react";
import {
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useFreeResearch } from "@/components/decision/SecData";
import { useFinancialFormat } from "@/components/decision/StockFinancialData";
import { useCopy } from "@/components/decision/shared";
import { Button } from "@/components/ui/button";
import { ContentLoading } from "@/components/ui/content-loading";
import { InfoTip } from "@/components/ui/info-tip";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import {
  RETURN_RANGES,
  portfolioReturnPoints,
  stockReturnPoints,
  type AdjustedHistory,
  type PortfolioPerformance,
  type ReturnPoint,
  type ReturnRange,
} from "@/lib/featuredInvestors";
import { signedPercent } from "@/lib/format";
import { institutionKey } from "@/lib/freeResearch";
import { cn } from "@/lib/utils";

/** Rows shaped like the spotlight's holdings / disclosure list (min-h-12, logo + two lines + weight). */
export function HoldingRowsSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex min-h-12 items-center justify-between gap-3 px-2 py-2">
          <span className="flex items-center gap-3">
            <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
            <span>
              <span className="flex h-5 items-center">
                <Skeleton className="h-3.5 w-12 rounded-md" />
              </span>
              <span className="flex h-4 items-center">
                <Skeleton className={cn("h-3 rounded-md", i % 2 ? "w-24" : "w-32")} />
              </span>
            </span>
          </span>
          <span className="flex flex-col items-end gap-1">
            <Skeleton className="h-4 w-12 rounded-md" />
            <Skeleton className="h-1 w-16 rounded-full" />
          </span>
        </div>
      ))}
    </div>
  );
}

/** Same box as ReturnPlot: the return figure caption above an h-44 / md:h-52 chart. */
export function ReturnPlotSkeleton() {
  return (
    <div className="min-w-0 space-y-2">
      <div className="space-y-1">
        <div className="flex h-8 items-center">
          <Skeleton className="h-6 w-28 rounded-md" />
        </div>
        <div className="flex h-5 items-center">
          <Skeleton className="h-3 w-48 rounded-md" />
        </div>
      </div>
      <Skeleton className="h-44 w-full rounded-xl md:h-52" />
    </div>
  );
}

export function SpotlightStatus({
  loading,
  text,
  retry,
  skeleton,
}: {
  loading?: boolean;
  text: string;
  retry?: () => void;
  /** Placeholder in the shape of the content it stands in for. */
  skeleton?: ReactNode;
}) {
  const c = useCopy();
  // Loading shows only a placeholder; the text is read to screen readers.
  if (loading)
    return (
      <ContentLoading label={text}>
        {skeleton ?? <Skeleton className="h-28 rounded-xl" />}
      </ContentLoading>
    );
  return (
    <div role={retry ? "alert" : "status"} className="space-y-3 rounded-xl bg-muted/35 p-4">
      <p className="text-sm text-muted-foreground">{text}</p>
      {retry ? (
        <Button variant="outline" size="sm" onClick={retry}>
          {c("Retry", "重试")}
        </Button>
      ) : null}
    </div>
  );
}

export function StockReturnChart({ stock }: { stock?: { ticker: string; path: string } }) {
  const c = useCopy();
  if (!stock) {
    return (
      <SpotlightStatus
        text={c("No ticker with price history is available.", "暂无可查询历史行情的股票代码。")}
      />
    );
  }
  return <StockHistory ticker={stock.ticker} path={stock.path} />;
}

function useRangeOptions() {
  const c = useCopy();
  const labels: Record<ReturnRange, string> = {
    "1m": c("1M", "1月"),
    "3m": c("3M", "3月"),
    "6m": c("6M", "6月"),
    ytd: c("YTD", "今年"),
  };
  return RETURN_RANGES.map((value) => ({ value, label: labels[value] }));
}

function StockHistory({ ticker, path }: { ticker: string; path: string }) {
  const c = useCopy();
  const options = useRangeOptions();
  const [range, setRange] = useState<ReturnRange>("ytd");
  const resource = useFreeResearch<AdjustedHistory>(`/api${path}`);
  const points = resource.data ? stockReturnPoints(resource.data, range) : [];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-base font-semibold">
          <span className="figure">
            {ticker} {c("stock return", "个股收益")}
          </span>
          <InfoTip label={c("About this return", "收益说明")}>
            {c(
              "Yahoo Finance adjusted daily closes. The last close before the period is 0%.",
              "来源为 Yahoo Finance 复权日收盘价，以区间开始前最后一个收盘价为 0%。",
            )}
          </InfoTip>
        </h3>
        <SegmentedControl
          size="sm"
          label={c("Stock return period", "个股收益区间")}
          options={options}
          value={range}
          onChange={setRange}
        />
      </div>
      {resource.loading || resource.error ? (
        <SpotlightStatus
          loading={resource.loading}
          skeleton={<ReturnPlotSkeleton />}
          text={
            resource.loading
              ? c("Loading stock returns…", "正在加载个股收益…")
              : c("Stock returns could not be loaded.", "个股收益加载失败。")
          }
          retry={resource.refresh}
        />
      ) : points.length < 2 ? (
        <SpotlightStatus text={c("Too few prices in this period.", "该区间的行情数据不足。")} />
      ) : (
        <ReturnPlot points={points} name={ticker} />
      )}
    </div>
  );
}

export function PortfolioReturnChart({ manager }: { manager: string }) {
  const c = useCopy();
  const options = useRangeOptions();
  const [range, setRange] = useState<ReturnRange>("ytd");
  const resource = useFreeResearch<PortfolioPerformance>(`${institutionKey(manager)}/performance`);
  const performance = resource.data;
  const points =
    performance?.status === "ready" ? portfolioReturnPoints(performance.daily ?? [], range) : [];
  const name = c("13F model", "13F 模拟");

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-base font-semibold">
          {c("Simulated 13F return vs. SPY", "13F 模拟收益对比 SPY")}
          <InfoTip label={c("About the 13F model", "13F 模拟说明")}>
            {c(
              "Retrospective model based on quarter-end holdings, which were disclosed later. Excludes options and fees and can differ from actual fund performance.",
              "按季度末披露持仓回看，申报晚于季度末。模拟不计期权和费用，结果可能与基金实际业绩不同。",
            )}
          </InfoTip>
        </h3>
        <SegmentedControl
          size="sm"
          label={c("Return period", "收益区间")}
          options={options}
          value={range}
          onChange={setRange}
        />
      </div>
      {resource.loading || resource.error ? (
        <SpotlightStatus
          loading={resource.loading}
          skeleton={<ReturnPlotSkeleton />}
          text={
            resource.loading
              ? c("Loading simulated returns…", "正在加载模拟收益…")
              : c("Simulated returns could not be loaded.", "模拟收益加载失败。")
          }
          retry={resource.refresh}
        />
      ) : performance?.status === "pending" ? (
        <SpotlightStatus text={c("The first calculation is pending.", "正在等待首次计算。")} />
      ) : points.length < 2 ? (
        <SpotlightStatus
          text={c("Not enough priced data for this period.", "该区间暂无足够的行情数据。")}
        />
      ) : (
        <ReturnPlot points={points} name={name} benchmark />
      )}
    </div>
  );
}

function ReturnPlot({
  points,
  name,
  benchmark,
}: {
  points: ReturnPoint[];
  name: string;
  benchmark?: boolean;
}) {
  const f = useFinancialFormat();
  const first = points[0];
  const last = points[points.length - 1];
  const values = points.map((point) => ({ ...point, time: Date.parse(point.date) }));
  const tone = last.value > 0 ? "text-positive" : last.value < 0 ? "text-negative" : "";
  const color = benchmark
    ? "rgb(var(--compare-1))"
    : last.value < 0
      ? "rgb(var(--chart-down))"
      : "rgb(var(--chart-up))";
  return (
    <figure className="min-w-0 space-y-2">
      <figcaption className="space-y-1">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span
            className={cn(
              "figure text-4xl font-semibold leading-none tracking-tight",
              benchmark ? "text-foreground" : tone,
            )}
          >
            {benchmark && <span className="mr-1.5 text-sm text-muted-foreground">{name}</span>}
            {signedPercent(last.value)}
          </span>
          {benchmark && (
            <span className="figure text-sm text-muted-foreground">
              SPY {signedPercent(last.benchmark)}
            </span>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          {f.date(first.date)} – {f.date(last.date)}
        </p>
      </figcaption>
      <div className="h-44 min-w-0 md:h-52">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={values}
            margin={{ top: 6, right: 8, bottom: 2, left: 0 }}
            accessibilityLayer
          >
            <XAxis dataKey="time" type="number" domain={["dataMin", "dataMax"]} hide />
            <YAxis
              width={48}
              tick={{ fill: "rgb(var(--muted-foreground))", fontSize: 11 }}
              tickFormatter={(value) => signedPercent(value, 0)}
              axisLine={false}
              tickLine={false}
            />
            <ReferenceLine
              y={0}
              stroke="rgb(var(--muted-foreground) / 0.4)"
              strokeDasharray="3 4"
            />
            <Tooltip
              labelFormatter={(value) => f.date(new Date(Number(value)).toISOString())}
              formatter={(value: number) => signedPercent(value)}
              contentStyle={{
                background: "rgb(var(--background))",
                color: "rgb(var(--foreground))",
                borderColor: "rgb(var(--border))",
                borderRadius: 12,
              }}
            />
            <Line
              dataKey="value"
              name={name}
              stroke={color}
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
            />
            {benchmark && (
              <Line
                dataKey="benchmark"
                name="SPY"
                stroke="rgb(var(--compare-2))"
                strokeDasharray="5 4"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
