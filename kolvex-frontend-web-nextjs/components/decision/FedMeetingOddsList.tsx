"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { meetingOutcomes, mostLikely, type meetingGrid } from "@/lib/fedwatch";
import { cn } from "@/lib/utils";
import { useCopy } from "./shared";

/**
 * Phone form of the meeting × target-range table: one row per meeting with its most likely
 * range; tapping a row shows every range with a non-zero probability. One row open at a time.
 */
export default function FedMeetingOddsList({
  columns,
  rows,
  currentLower,
  className,
}: ReturnType<typeof meetingGrid> & { currentLower?: number; className?: string }) {
  const c = useCopy();
  const id = useId();
  // undefined: the reader has not chosen yet, so the next meeting is open.
  const [chosen, setChosen] = useState<string | null>();
  const open = chosen === undefined ? rows[0]?.meeting_date : chosen;
  const range = (lower: number, upper: number) =>
    `${(lower / 100).toFixed(2)}–${(upper / 100).toFixed(2)}%`;

  return (
    <section className={className}>
      <h2 className="text-sm font-semibold">{c("Odds by meeting", "各次会议概率")}</h2>
      <ul className="mt-1 divide-y divide-border/60 text-xs">
        {rows.map((row) => {
          const outcomes = meetingOutcomes(columns, row.cells);
          const likely = mostLikely(outcomes);
          const expanded = row.meeting_date === open;
          const panel = `${id}-${row.meeting_date}`;
          return (
            <li key={row.meeting_date}>
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={panel}
                onClick={() => setChosen(expanded ? null : row.meeting_date)}
                className="flex min-h-[48px] w-full items-center gap-2 text-left"
              >
                <span className="figure shrink-0 font-medium">{row.meeting_date}</span>
                <span className="figure ml-auto text-right text-muted-foreground">
                  {likely ? (
                    <>
                      {c("Most likely", "最可能")} {range(likely.lower_bp, likely.upper_bp)}
                    </>
                  ) : (
                    "—"
                  )}
                </span>
                {likely && (
                  <span className="figure min-w-[3.25rem] text-right text-sm font-semibold">
                    {likely.probability.toFixed(1)}%
                  </span>
                )}
                <ChevronDown
                  className={cn(
                    "h-4 w-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none",
                    expanded && "rotate-180",
                  )}
                  aria-hidden
                />
              </button>
              <ul id={panel} hidden={!expanded} className="space-y-2 pb-3 pt-1">
                {outcomes.map((item) => (
                  <li
                    key={item.lower_bp}
                    className="grid grid-cols-[8.5rem_minmax(0,1fr)_3.25rem] items-center gap-2"
                  >
                    <span className="figure whitespace-nowrap">
                      {range(item.lower_bp, item.upper_bp)}
                      {item.lower_bp === currentLower && (
                        <span className="ml-1.5 text-muted-foreground">{c("current", "当前")}</span>
                      )}
                    </span>
                    <span
                      className="h-2 overflow-hidden rounded-full bg-foreground/[0.06]"
                      aria-hidden
                    >
                      <span
                        className="block h-full rounded-full"
                        style={{
                          width: `${item.probability}%`,
                          backgroundColor: "rgb(var(--compare-1))",
                        }}
                      />
                    </span>
                    <span className="figure text-right">{item.probability.toFixed(1)}%</span>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
