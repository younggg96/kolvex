"use client";

import type { ReactElement, ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Reveal } from "@/components/ui/reveal";
import { useChartMotion } from "@/hooks/useChartMotion";
import { withSign } from "@/lib/format";
import { signedLimit } from "@/lib/marketContext";

import { HISTORY_AXIS_WIDTH, HISTORY_MARGIN, TOOLTIP_STYLE, useDate } from "./shared";

export const LINE_COLOR = "rgb(var(--primary))";
export const SECOND_LINE_COLOR = "rgb(var(--muted-foreground))";
/** Up against down. Unlike the theme colour, these stay green and red in every palette. */
export const UP_COLOR = "rgb(var(--chart-up))";
export const DOWN_COLOR = "rgb(var(--chart-down))";

export interface TrendSeries<Row> {
  key: keyof Row & string;
  name: string;
  color: string;
  format: (value: number) => string;
  /** One reading a week: mark each one and join them across the days between. */
  weekly?: boolean;
}

const TICK = { fill: "rgb(var(--muted-foreground))", fontSize: 11 };
const GRID = "rgb(var(--foreground) / 0.06)";
const REFERENCE = "rgb(var(--muted-foreground) / 0.4)";

/** Fills its box and draws the chart from the left once it is in view. */
function ChartFrame({ children }: { children: ReactElement }) {
  return (
    <Reveal rise={false} className="chart-draw h-full">
      <ResponsiveContainer width="100%" height="100%">
        {children}
      </ResponsiveContainer>
    </Reveal>
  );
}

/** Lines over sessions. Charts that share a `syncId` must be given the same rows. */
export function TrendLines<Row extends { date: string }>({
  points,
  series,
  domain = ["auto", "auto"],
  ticks,
  lines = [],
  tick,
  axis,
  syncId,
  spans = [],
  overlay,
  onActive,
}: {
  points: Row[];
  series: TrendSeries<Row>[];
  domain?: [number | "auto", number | "auto"];
  ticks?: number[];
  lines?: number[];
  tick: (value: number) => string;
  axis?: "short" | "full";
  syncId?: string;
  /** Shaded stretches of time behind the lines. */
  spans?: { start: string; end: string; fill: string }[];
  /** Extra recharts reference marks, drawn over the lines. */
  overlay?: ReactNode;
  /** The hovered session, or null once the pointer leaves. */
  onActive?: (point: Row | null) => void;
}) {
  const date = useDate();
  const motion = useChartMotion(points);
  return (
    <ChartFrame>
      <LineChart
        data={points}
        syncId={syncId}
        margin={HISTORY_MARGIN}
        accessibilityLayer
        onMouseMove={
          onActive &&
          ((state) =>
            onActive(
              state.isTooltipActive && state.activeTooltipIndex != null
                ? (points[state.activeTooltipIndex] ?? null)
                : null,
            ))
        }
        onMouseLeave={onActive && (() => onActive(null))}
      >
        {spans.map((span) => (
          <ReferenceArea
            key={`${span.start}-${span.fill}`}
            x1={span.start}
            x2={span.end}
            fill={span.fill}
            fillOpacity={1}
            strokeOpacity={0}
          />
        ))}
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis
          dataKey="date"
          hide={!axis}
          tickLine={false}
          axisLine={false}
          minTickGap={48}
          tickFormatter={(value) => date(value, axis === "short")}
          tick={TICK}
        />
        <YAxis
          domain={domain}
          ticks={ticks}
          tickCount={4}
          tickLine={false}
          axisLine={false}
          width={HISTORY_AXIS_WIDTH}
          tickFormatter={tick}
          tick={TICK}
        />
        {lines.map((y) => (
          <ReferenceLine
            key={y}
            y={y}
            stroke={REFERENCE}
            strokeDasharray="3 4"
            ifOverflow="extendDomain"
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
            connectNulls={item.weekly}
            dot={item.weekly ? { r: 2, strokeWidth: 0, fill: item.color } : false}
            {...motion}
          />
        ))}
        {overlay}
      </LineChart>
    </ChartFrame>
  );
}

/** One column per reading, green up or red down from zero; the side of the line carries the sign too. */
export function SignedColumns<Row extends { date: string; value: number }>({
  points,
  name,
  format,
}: {
  points: Row[];
  name: string;
  format: (value: number, point: Row) => string;
}) {
  const date = useDate();
  const motion = useChartMotion(points);
  const limit = signedLimit(points.map((point) => point.value));
  return (
    <ChartFrame>
      <BarChart data={points} margin={HISTORY_MARGIN} accessibilityLayer>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis
          dataKey="date"
          tickLine={false}
          axisLine={false}
          minTickGap={48}
          tickFormatter={(value) => date(value, true)}
          tick={TICK}
        />
        <YAxis
          domain={[-limit, limit]}
          ticks={[-limit, -limit / 2, 0, limit / 2, limit]}
          tickLine={false}
          axisLine={false}
          width={HISTORY_AXIS_WIDTH}
          tickFormatter={(value: number) => withSign(value, String, { plus: false })}
          tick={TICK}
        />
        <ReferenceLine y={0} stroke={REFERENCE} />
        <Tooltip
          cursor={{ fill: "rgb(var(--foreground) / 0.06)" }}
          labelFormatter={(value) => date(String(value))}
          formatter={(value: number, _name, item) => [format(value, item.payload), name]}
          contentStyle={TOOLTIP_STYLE}
          itemStyle={{ color: "rgb(var(--foreground))" }}
        />
        <Bar dataKey="value" name={name} maxBarSize={18} radius={3} {...motion}>
          {points.map((point) => (
            <Cell key={point.date} fill={point.value < 0 ? DOWN_COLOR : UP_COLOR} />
          ))}
        </Bar>
      </BarChart>
    </ChartFrame>
  );
}

/** Names the lines of one chart. A single line is named by its heading instead. */
export function TrendLegend({
  items,
}: {
  items: { name: string; color: string; dashed?: boolean }[];
}) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map((item) => (
        <li key={item.name} className="inline-flex items-center gap-1.5">
          <span
            className={item.dashed ? "w-4 border-t border-dashed" : "h-0.5 w-4 rounded-full"}
            style={item.dashed ? { borderColor: item.color } : { background: item.color }}
            aria-hidden
          />
          {item.name}
        </li>
      ))}
    </ul>
  );
}
