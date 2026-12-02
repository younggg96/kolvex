"use client";

import { useTranslation } from "@/lib/i18n";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * Mirrors PortfolioHoldings box for box: title + actions row, value / range toggle, 180px chart,
 * range-button row, the three-stat row, (owner view) the "what changed" list, the view tabs and
 * collapsed account cards. Each bar sits in the real line box so nothing moves when data lands.
 */
export function PortfolioSkeleton({
  className,
  changes = false,
}: {
  className?: string;
  /** The owner's page renders the "what changed in your holdings" list after the stats. */
  changes?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div role="status" aria-label={t("portfolio.loadingPortfolio")} className={className}>
      <div aria-hidden="true" className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="h-6 w-28 rounded-md" />
          <div className="flex gap-2">
            <Skeleton className="h-9 w-20 rounded-full" />
            <Skeleton className="h-9 w-20 rounded-full" />
          </div>
        </div>
        <div>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex h-10 items-center">
                <Skeleton className="h-8 w-44 rounded-lg" />
              </div>
              <div className="mt-0.5 flex h-5 items-center">
                <Skeleton className="h-3.5 w-36 rounded-md" />
              </div>
            </div>
            <Skeleton className="h-10 w-32 rounded-full" />
          </div>
          <Skeleton className="mt-3 h-[180px] w-full rounded-2xl" />
          <div className="mt-2 flex items-center justify-between gap-3 border-b border-border pb-3">
            <Skeleton className="h-10 w-96 max-w-full rounded-full" />
            <Skeleton className="h-8 w-8 rounded-full" />
          </div>
        </div>
        <div className="grid grid-cols-2 border-b border-border sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className={cn("py-3 pr-4 sm:pr-6", i === 0 && "col-span-2 sm:col-span-1")}>
              <div className="flex h-5 items-center">
                <Skeleton className="h-3.5 w-20 rounded-md" />
              </div>
              <div className="mt-0.5 flex h-7 items-center">
                <Skeleton className="h-5 w-24 rounded-md" />
              </div>
              <div className="mt-0.5 h-4" />
            </div>
          ))}
        </div>
        {changes && (
          <div>
            <div className="mb-2 flex h-7 items-center justify-between">
              <Skeleton className="h-5 w-40 rounded-md" />
              <Skeleton className="h-4 w-14 rounded-md" />
            </div>
            <Card className="p-3">
              <div className="mb-1 flex h-[2.0625rem] items-center justify-between border-b border-border px-1">
                <Skeleton className="h-3 w-1/3 rounded-md" />
                <Skeleton className="h-3 w-24 rounded-md" />
              </div>
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="flex h-14 items-center gap-3 px-2">
                  <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
                  <div className="flex flex-1 flex-col gap-1.5">
                    <Skeleton className="h-4 w-16 rounded-md" />
                    <Skeleton className="h-3 w-28 rounded-md" />
                  </div>
                  <Skeleton className="h-4 w-16 rounded-md" />
                </div>
              ))}
            </Card>
          </div>
        )}
        <div className="flex items-center justify-between gap-4">
          <Skeleton className="h-12 w-60 rounded-full" />
          <Skeleton className="h-3 w-28 rounded-md" />
        </div>
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <Card key={i} className="overflow-hidden !p-0 sm:!p-0 max-md:-mx-[16px]">
              <div className="flex items-center justify-between px-4 py-3">
                <div className="flex items-center gap-3">
                  <Skeleton className="h-4 w-4 rounded" />
                  <div className="space-y-1.5">
                    <Skeleton className="h-4 w-32 rounded-md" />
                    <Skeleton className="h-3 w-16 rounded-md" />
                  </div>
                </div>
                <Skeleton className="h-5 w-20 rounded-md" />
              </div>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
