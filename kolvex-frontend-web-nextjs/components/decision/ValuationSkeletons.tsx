"use client";

import { Card } from "@/components/ui/card";
import { ContentLoading } from "@/components/ui/content-loading";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** Section title + subtitle with the refresh button on the end side, as on the valuation tabs. */
function HeaderSkeleton() {
  // text-xl title (28px) + mt-1 text-xs subtitle (16px); the refresh button is h-11.
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <div className="flex h-7 items-center">
          <Skeleton className="h-6 w-40 rounded-lg" />
        </div>
        <div className="mt-1 flex h-4 items-center">
          <Skeleton className="h-3 w-64 max-w-full rounded-md" />
        </div>
      </div>
      <Skeleton className="h-11 w-32 rounded-full" />
    </div>
  );
}

/** Segmented control track; `large` matches the 48px SegmentedControl (h-10 items inside p-1). */
function Segments({ count, large = false }: { count: number; large?: boolean }) {
  return (
    <div className="flex w-fit gap-1 rounded-full bg-foreground/[0.04] p-1">
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className={cn("w-14 rounded-full", large ? "h-10 w-20" : "h-8")} />
      ))}
    </div>
  );
}

/** Chart card: title/current value, view + range toggles, plot area, session line and footnote. */
export function ChartCardSkeleton({
  plotClass = "h-72 sm:h-80",
  titled = true,
  controls = [2, 3],
}: {
  plotClass?: string;
  titled?: boolean;
  controls?: number[];
}) {
  return (
    <Card className="space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        {titled && (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-5 w-44 rounded-md" />
            <Skeleton className="h-4 w-56 rounded-md" />
          </div>
        )}
        <div className={cn("flex flex-wrap gap-2", !titled && "w-full justify-between")}>
          {controls.map((n, i) => (
            <Segments key={i} count={n} />
          ))}
        </div>
      </div>
      <Skeleton className={cn("w-full rounded-2xl", plotClass)} />
      <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
        <Skeleton className="h-4 w-56 rounded-md" />
        <div className="flex gap-2">
          <Skeleton className="h-9 w-20 rounded-full" />
          <Skeleton className="h-9 w-20 rounded-full" />
        </div>
      </div>
      <Skeleton className="h-3 w-full rounded-md" />
    </Card>
  );
}

/** PE / P/S history card. */
export function MultipleChartSkeleton({ label }: { label: string }) {
  return (
    <ContentLoading label={label} className="min-h-0">
      <ChartCardSkeleton />
    </ContentLoading>
  );
}

/** Valuation analysis tab: header, current reference card with range bar, and the history chart. */
export function ValuationAnalysisSkeleton({ label }: { label: string }) {
  return (
    <ContentLoading label={label} className="min-h-0">
      <div className="space-y-6">
        <HeaderSkeleton />
        <Card className="space-y-5 p-4 sm:p-5">
          <div className="flex flex-wrap justify-between gap-4">
            <div className="flex flex-col gap-2">
              <Skeleton className="h-5 w-32 rounded-md" />
              <Skeleton className="h-3 w-44 rounded-md" />
            </div>
            <div className="flex flex-col items-end gap-2">
              <Skeleton className="h-7 w-24 rounded-lg" />
              <Skeleton className="h-3 w-20 rounded-md" />
            </div>
          </div>
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex flex-col gap-2">
                  <Skeleton className="h-3 w-16 rounded-md" />
                  <Skeleton className="h-6 w-20 rounded-md" />
                </div>
              ))}
            </div>
            <Skeleton className="h-1 w-full rounded-full" />
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            <Skeleton className="h-4 w-40 rounded-md" />
            <Skeleton className="h-4 w-44 rounded-md" />
          </div>
          <Skeleton className="h-3 w-3/4 rounded-md" />
        </Card>
        <ChartCardSkeleton titled={false} plotClass="h-80 sm:h-96" />
      </div>
    </ContentLoading>
  );
}

/** Company valuation calculator: header, AI card, method toggle, results card, assumptions card. */
export function CalculatorSkeleton({ label }: { label: string }) {
  const line = (box: string, bar: string) => (
    <div className={cn("flex items-center", box)}>
      <Skeleton className={cn("rounded-md", bar)} />
    </div>
  );
  return (
    <ContentLoading label={label} className="min-h-0">
      <div className="space-y-6">
        <HeaderSkeleton />
        <Card className="space-y-4 p-4 sm:p-5">
          {line("h-[1.375rem]", "h-4 w-28")}
          <div className="flex min-h-[4.25rem] flex-wrap items-end gap-3">
            <div className="w-full space-y-1.5 sm:w-72">
              <Skeleton className="h-[1.0625rem] w-12 rounded-md" />
              <Skeleton className="h-10 w-full rounded-xl" />
            </div>
            <Skeleton className="h-11 w-32 rounded-full" />
          </div>
          <div />
        </Card>
        <Segments count={3} large />
        <Card className="space-y-4 p-4 sm:p-5">
          <div className="flex h-[1.375rem] items-center justify-between gap-3">
            <Skeleton className="h-4 w-28 rounded-md" />
            <Skeleton className="h-3 w-16 rounded-md" />
          </div>
          <div>
            {line("h-5", "h-3.5 w-1/4")}
            {line("h-5", "h-3 w-1/3")}
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="min-w-0 space-y-2 rounded-2xl bg-muted/60 p-4">
                {line("h-5", "h-3.5 w-20")}
                {line("h-8", "h-6 w-24")}
                {line("h-4", "h-3 w-28")}
                <div className="space-y-1">
                  {[0, 1, 2].map((j) => (
                    <div key={j} className="flex h-4 items-center justify-between">
                      <Skeleton className="h-3 w-16 rounded-md" />
                      <Skeleton className="h-3 w-12 rounded-md" />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          {line("h-4", "h-3 w-1/2")}
        </Card>
        <Card className="space-y-5 p-4 sm:p-5">
          <div className="flex h-9 items-center justify-between gap-3">
            <Skeleton className="h-4 w-20 rounded-md" />
            <Skeleton className="h-9 w-24 rounded-full" />
          </div>
          <div className="grid gap-5 sm:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="min-w-0">
                {line("h-5", "h-3.5 w-10")}
                <div className="mt-[1.625rem] space-y-4">
                  {[0, 1, 2, 3, 4].map((j) => (
                    <div key={j} className="flex h-[5.625rem] flex-col gap-1.5">
                      <Skeleton className="h-4 w-24 rounded-md" />
                      <Skeleton className="h-10 w-full rounded-xl" />
                      <Skeleton className="h-3 w-3/4 rounded-md" />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="grid gap-4 border-t border-border pt-4 sm:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-[5.625rem] space-y-2">
                {line("h-5", "h-3.5 w-20")}
                <Skeleton className="h-12 w-32 rounded-full" />
              </div>
            ))}
          </div>
        </Card>
      </div>
    </ContentLoading>
  );
}
