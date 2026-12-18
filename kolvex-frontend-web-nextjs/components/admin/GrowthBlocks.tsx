import type { ReactNode } from "react";
import { InfoTip } from "@/components/ui/info-tip";
import { ListCard } from "@/components/ui/list-card";
import { barWidth } from "@/lib/growthReport";
import { cn } from "@/lib/utils";

/** Heading above a card, with an optional ⓘ, scope note and controls. */
export function ReportSection({
  title,
  meta,
  tip,
  action,
  className,
  children,
}: {
  title: string;
  meta?: ReactNode;
  tip?: ReactNode;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn("flex min-w-0 flex-col gap-3", className)}>
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          <h3 className="text-base font-semibold">{title}</h3>
          {tip && <InfoTip label={title}>{tip}</InfoTip>}
          {meta && <span className="text-xs text-muted-foreground">{meta}</span>}
        </div>
        {action}
      </div>
      <ListCard className="flex-1 max-md:p-4">{children}</ListCard>
    </section>
  );
}

/** The tinted bar behind a row's label. Length carries the value; text keeps its own colour. */
export function BarTrack({
  value,
  max,
  children,
}: {
  value: number;
  max: number;
  children: ReactNode;
}) {
  return (
    <div className="relative min-w-0 flex-1 overflow-hidden rounded-lg">
      <div
        aria-hidden="true"
        className="absolute inset-y-0 left-0 rounded-r-lg bg-[rgb(var(--compare-1)/0.24)]"
        style={{ width: `${barWidth(value, max)}%` }}
      />
      <div className="relative min-w-0 px-2.5 py-1.5">{children}</div>
    </div>
  );
}

export type RankedRow = {
  id: string;
  label: ReactNode;
  title?: string;
  href?: string;
  note?: ReactNode;
  value: number;
  /** Shown instead of the plain count, e.g. a currency amount. */
  display?: string;
};

/** Ranked horizontal bars on one baseline, with the value in a right-aligned column. */
export function RankedBars({
  rows,
  columns,
  empty,
  className,
}: {
  rows: RankedRow[];
  /** Headings over the names and the values. */
  columns: [string, string];
  empty: string;
  className?: string;
}) {
  if (!rows.length) return <p className="py-2 text-sm text-muted-foreground">{empty}</p>;
  const max = Math.max(...rows.map((row) => row.value));
  return (
    <>
      <div
        aria-hidden="true"
        className="mb-2 flex justify-between gap-3 px-2.5 text-xs text-muted-foreground max-md:pr-0"
      >
        <span>{columns[0]}</span>
        <span>{columns[1]}</span>
      </div>
      <ol className={cn("grid gap-1", className)}>
        {rows.map((row) => (
          <li key={row.id} className="flex min-w-0 items-center gap-3 text-sm md:pr-2.5">
            <BarTrack value={row.value} max={max}>
              {row.href ? (
                <a
                  href={row.href}
                  title={row.title}
                  className="flex min-w-0 items-center gap-2 underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none"
                >
                  {row.label}
                </a>
              ) : (
                <span title={row.title} className="flex min-w-0 items-center gap-2">
                  {row.label}
                </span>
              )}
              {row.note && (
                <span className="block text-xs tabular-nums text-muted-foreground">{row.note}</span>
              )}
            </BarTrack>
            <span className="min-w-8 shrink-0 text-right font-medium tabular-nums">
              <span className="sr-only">{columns[1]} </span>
              {row.display ?? row.value.toLocaleString("en-US")}
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}
