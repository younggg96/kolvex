"use client";

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipProps,
} from "recharts";
import { useCopy } from "@/components/decision/shared";
import Disclosure from "@/components/ui/disclosure";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  growthTrend,
  type GrowthDay,
  type GrowthMetric,
  type GrowthTrendRow,
} from "@/lib/growthReport";
import { ReportSection } from "./GrowthBlocks";

type Metric = Exclude<GrowthMetric, "new">;
type Series = { key: "returning" | GrowthMetric; label: string; color: string };

/** "2026-12-17" → "12/17", without a timezone round trip. */
const shortDate = (value: string) => value.slice(5).split("-").map(Number).join("/");

function TrendTooltip({
  active,
  payload,
  series,
  today,
}: TooltipProps<number, string> & { series: Series[]; today?: string }) {
  const c = useCopy();
  const row = payload?.[0]?.payload as GrowthTrendRow | undefined;
  if (!active || !row) return null;
  return (
    <div className="rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground">
      <p className="mb-1 text-muted-foreground">
        {row.date}
        {row.date === today && ` · ${c("in progress", "进行中")}`}
      </p>
      {row.visitors === undefined ? (
        <p>{c("No data recorded", "无记录")}</p>
      ) : (
        <>
          {series.length > 1 && (
            <p className="py-0.5">
              <strong className="tabular-nums">{row.visitors.toLocaleString("en-US")}</strong>{" "}
              <span className="text-muted-foreground">{c("Visitors", "访客")}</span>
            </p>
          )}
          {series.map(({ key, label, color }) => (
            <p key={key} className="flex items-center gap-2 py-0.5">
              <span className="h-0.5 w-3 rounded-full" style={{ background: color }} />
              <strong className="tabular-nums">{(row[key] ?? 0).toLocaleString("en-US")}</strong>
              <span className="text-muted-foreground">{label}</span>
            </p>
          ))}
        </>
      )}
    </div>
  );
}

export function GrowthTrend({ days }: { days: GrowthDay[] }) {
  const c = useCopy();
  const [metric, setMetric] = useState<Metric>("visitors");
  const metrics: Array<[GrowthMetric, string]> = [
    ["visitors", c("Visitors", "访客")],
    ["new", c("New", "新访")],
    ["view", c("Views", "浏览")],
    ["signup", c("Email signups", "邮箱注册")],
    ["download", c("PNG downloads", "分享图下载")],
    ["share", c("Shares", "分享")],
  ];
  const options = metrics
    .filter((item): item is [Metric, string] => item[0] !== "new")
    .map(([value, label]) => ({ value, label }));
  const label = options.find((item) => item.value === metric)!.label;
  // Returning sits on the baseline; first-time browsers stack on top of it.
  const series: Series[] =
    metric === "visitors"
      ? [
          { key: "returning", label: c("Returning", "回访"), color: "rgb(var(--compare-1))" },
          { key: "new", label: c("New", "新访"), color: "rgb(var(--compare-2))" },
        ]
      : [{ key: metric, label, color: "rgb(var(--compare-1))" }];
  const recorded = days.filter((day) => day.visitors !== undefined).length;

  return (
    <ReportSection
      title={c("Daily trend", "每日趋势")}
      meta={c(
        `${recorded} of the last ${days.length} days recorded`,
        `最近 ${days.length} 天 · ${recorded} 天有记录`,
      )}
      tip={c(
        "US Eastern dates. Visitors are counted by browser. Signups reflect successful email registration requests.",
        "按美东日期统计，访客按浏览器去重。注册按邮箱注册请求成功统计。",
      )}
      action={
        <SegmentedControl
          size="sm"
          className="max-w-full"
          label={c("Trend metric", "趋势指标")}
          value={metric}
          onChange={setMetric}
          options={options}
        />
      }
    >
      <div className="flex min-h-5 flex-wrap gap-x-4 text-xs text-muted-foreground">
        {series.map((item) => (
          <span key={item.key} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: item.color }} />
            {item.label}
          </span>
        ))}
      </div>
      <div className="mt-2 h-56 min-w-0 md:h-64" role="group" aria-label={label}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={growthTrend(days)}
            margin={{ top: 8, right: 0, bottom: 0, left: 0 }}
            accessibilityLayer
          >
            <CartesianGrid vertical={false} stroke="rgb(var(--foreground) / 0.1)" />
            <XAxis
              dataKey="date"
              tickFormatter={shortDate}
              tick={{ fill: "rgb(var(--muted-foreground))", fontSize: 11 }}
              axisLine={{ stroke: "rgb(var(--foreground) / 0.2)" }}
              tickLine={false}
              minTickGap={28}
            />
            <YAxis
              width={36}
              allowDecimals={false}
              tick={{ fill: "rgb(var(--muted-foreground))", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              filterNull={false}
              cursor={{ fill: "rgb(var(--foreground) / 0.06)" }}
              content={<TrendTooltip series={series} today={days[0]?.date} />}
            />
            {series.map((item, index) => (
              <Bar
                key={item.key}
                dataKey={item.key}
                name={item.label}
                stackId="day"
                fill={item.color}
                maxBarSize={24}
                radius={index === series.length - 1 ? [3, 3, 0, 0] : 0}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Disclosure
        title={c("Daily figures", "每日明细")}
        className="mt-2 border-t border-border pt-1"
      >
        <div className="max-h-96 overflow-auto">
          <table className="w-full whitespace-nowrap text-right text-sm tabular-nums">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="p-2 text-left font-medium">
                  {c("Date", "日期")}
                </th>
                {metrics.map(([key, name]) => (
                  <th key={key} scope="col" className="p-2 font-medium">
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {days.map((row) => (
                <tr key={row.date} className="hover:bg-foreground/[0.06]">
                  <th scope="row" className="p-2 text-left font-normal">
                    {row.date}
                  </th>
                  {metrics.map(([key]) => (
                    <td key={key} className="p-2">
                      {row[key]?.toLocaleString("en-US") ?? "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Disclosure>
    </ReportSection>
  );
}
