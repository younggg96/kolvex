"use client";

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
import { Reveal } from "@/components/ui/reveal";
import { mostLikely, type FedWatchMeeting } from "@/lib/fedwatch";
import { useCopy } from "./shared";

const LINE = "rgb(var(--primary))";

/** Expected policy rate after each FOMC meeting, from CME's conditional probabilities. */
export default function FedRatePathChart({
  meetings,
  current,
}: {
  meetings: FedWatchMeeting[];
  current?: { lower_bp: number; upper_bp: number };
}) {
  const c = useCopy();
  const locale = c("en-US", "zh-CN");
  const label = (date: string) =>
    new Intl.DateTimeFormat(locale, {
      month: "short",
      year: "2-digit",
      timeZone: "UTC",
    }).format(new Date(`${date}T00:00:00Z`));
  const rate = (bp: number) => `${(bp / 100).toFixed(2)}%`;
  const range = (lower: number, upper: number) =>
    `${(lower / 100).toFixed(2)}–${(upper / 100).toFixed(2)}%`;
  const points = meetings.map((meeting) => ({
    date: meeting.meeting_date,
    label: label(meeting.meeting_date),
    expected: meeting.expected_bp,
    likely: mostLikely(meeting.outcomes),
  }));
  const currentMid = current ? (current.lower_bp + current.upper_bp) / 2 : undefined;
  const values = points.map((point) => point.expected);
  if (currentMid !== undefined) values.push(currentMid);
  const min = Math.floor((Math.min(...values) - 10) / 25) * 25;
  const max = Math.ceil((Math.max(...values) + 10) / 25) * 25;

  return (
    <figure className="min-w-0">
      <Reveal rise={false} className="chart-draw h-48 min-w-0 md:h-56">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={points}
            margin={{ top: 12, right: 12, bottom: 0, left: 0 }}
            accessibilityLayer
          >
            <CartesianGrid vertical={false} stroke="rgb(var(--border) / 0.6)" />
            <XAxis
              dataKey="label"
              tick={{ fill: "rgb(var(--muted-foreground))", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              interval="preserveStartEnd"
              minTickGap={8}
            />
            <YAxis
              width={48}
              domain={[min, max]}
              ticks={Array.from({ length: (max - min) / 25 + 1 }, (_, i) => min + i * 25)}
              tick={{ fill: "rgb(var(--muted-foreground))", fontSize: 11 }}
              tickFormatter={rate}
              axisLine={false}
              tickLine={false}
            />
            {currentMid !== undefined && (
              <ReferenceLine
                y={currentMid}
                stroke="rgb(var(--muted-foreground) / 0.6)"
                strokeDasharray="3 4"
                label={{
                  value: c("Current", "当前"),
                  position: "insideBottomLeft",
                  fill: "rgb(var(--muted-foreground))",
                  fontSize: 11,
                }}
              />
            )}
            <Tooltip
              cursor={{ stroke: "rgb(var(--muted-foreground) / 0.4)" }}
              content={({ active, payload }) => {
                const point = active ? payload?.[0]?.payload : undefined;
                if (!point) return null;
                return (
                  <div className="rounded-xl border border-border bg-background px-3 py-2 text-xs shadow-sm">
                    <p className="figure font-medium">{point.date}</p>
                    <p className="figure mt-1">
                      {c("Expected rate", "预期利率")} {rate(point.expected)}
                    </p>
                    {point.likely && (
                      <p className="figure mt-0.5 text-muted-foreground">
                        {c("Most likely", "最可能")}{" "}
                        {range(point.likely.lower_bp, point.likely.upper_bp)} ·{" "}
                        {point.likely.probability.toFixed(1)}%
                      </p>
                    )}
                  </div>
                );
              }}
            />
            <Line
              dataKey="expected"
              name={c("Expected rate", "预期利率")}
              stroke={LINE}
              strokeWidth={2}
              dot={{ r: 4, fill: LINE, stroke: "rgb(var(--background))", strokeWidth: 2 }}
              activeDot={{ r: 5, fill: LINE, stroke: "rgb(var(--background))", strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </Reveal>
    </figure>
  );
}
