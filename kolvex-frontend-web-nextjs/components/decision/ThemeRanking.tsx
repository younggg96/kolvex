"use client";

import Link from "next/link";
import { useMemo } from "react";
import { SkeletonRepeat } from "@/components/ui/content-loading";
import {
  ListCard,
  ListColumnHeader,
  ListReveal,
  ListRow,
  ListRows,
  listRowTargetClass,
} from "@/components/ui/list-card";
import { Skeleton } from "@/components/ui/skeleton";
import { changeBars, rankThemes } from "@/lib/heatmapGroups";
import type { HeatmapStock, MarketHeatmapData } from "@/lib/marketHeatmap";
import { cn } from "@/lib/utils";
import { Change, useCopy } from "./shared";

const COLUMNS =
  "xl:grid-cols-[2rem_minmax(10rem,15rem)_minmax(5rem,1fr)_5.5rem_3.5rem_8.5rem_8.5rem] xl:gap-x-4 xl:gap-y-0";

export function ThemeRankingSkeleton() {
  return (
    <ListCard className="xl:pt-10">
      <SkeletonRepeat count={12}>
        {() => (
          <div className="flex min-h-14 items-center gap-4 xl:min-h-12 px-2 max-md:px-0">
            <Skeleton className="h-4 w-4" />
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-2.5 flex-1" />
            <Skeleton className="h-4 w-16" />
          </div>
        )}
      </SkeletonRepeat>
    </ListCard>
  );
}

/** One end of a theme. The column heading names it on wide screens, the label elsewhere. */
function End({ label, stock }: { label: string; stock: HeatmapStock | null }) {
  return (
    <span className={cn("flex items-baseline gap-1 xl:justify-between", !stock && "max-xl:hidden")}>
      <span className="xl:sr-only">{label}</span>
      {stock ? (
        <>
          <span className="font-medium text-foreground" title={stock.name}>
            {stock.symbol}
          </span>
          <Change value={stock.change_percent} />
        </>
      ) : (
        <span>—</span>
      )}
    </span>
  );
}

/** Every theme from the largest rise to the largest fall; see docs/market-heatmap.md. */
export default function ThemeRanking({
  data,
  hrefFor,
}: {
  data: MarketHeatmapData;
  hrefFor: (theme: string) => string;
}) {
  const c = useCopy();
  const { ranked, zero, bars } = useMemo(() => {
    const ranked = rankThemes(data.industries);
    return { ranked, ...changeBars(ranked.map(({ change }) => change)) };
  }, [data]);
  const [rising, best, worst] = [c("Rising", "上涨"), c("Best", "最强"), c("Worst", "最弱")];
  return (
    <ListCard>
      <ListColumnHeader className={cn("hidden !px-2 xl:grid", COLUMNS)}>
        <span>#</span>
        <span>{c("Theme", "主题")}</span>
        <span />
        <span className="text-right">{c("Average", "平均涨跌")}</span>
        <span className="text-right">{rising}</span>
        <span>{best}</span>
        <span>{worst}</span>
      </ListColumnHeader>
      <ListReveal trigger={data.period}>
        <ListRows>
          {ranked.map(({ theme, change, rising: up, quoted, ...ends }, index) => {
            const name = c(theme.name, theme.name_zh);
            return (
              <ListRow key={theme.key} className="!pr-0">
                <Link
                  href={hrefFor(theme.key)}
                  prefetch={false}
                  className={cn(
                    listRowTargetClass,
                    "grid grid-cols-[1.5rem_minmax(0,1fr)_auto] gap-x-2 gap-y-1.5 text-sm xl:!min-h-12",
                    COLUMNS,
                  )}
                >
                  <span className="tabular-nums text-muted-foreground">
                    {change === null ? "—" : index + 1}
                  </span>
                  <span className="truncate font-semibold" title={name}>
                    {name}
                  </span>
                  <span
                    aria-hidden="true"
                    className="relative h-1.5 max-xl:order-1 max-xl:col-span-2 max-xl:col-start-2 xl:h-2.5"
                  >
                    <span
                      className={cn(
                        "absolute inset-y-0 rounded-sm transition-[left,width] duration-500 motion-reduce:transition-none",
                        (change ?? 0) < 0 ? "bg-negative-fill" : "bg-positive-fill",
                      )}
                      style={{ left: `${bars[index].left}%`, width: `${bars[index].width}%` }}
                    />
                    <span
                      className="absolute -inset-y-1 w-px bg-border"
                      style={{ left: `${zero}%` }}
                    />
                  </span>
                  <Change value={change} className="text-right font-semibold" />
                  <span className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-xs tabular-nums text-muted-foreground max-xl:order-2 max-xl:col-span-2 max-xl:col-start-2 xl:contents">
                    <span className="xl:text-right">
                      <span className="xl:sr-only">{rising} </span>
                      {up}/{quoted}
                    </span>
                    <End label={best} stock={ends.best} />
                    <End label={worst} stock={ends.worst} />
                  </span>
                </Link>
              </ListRow>
            );
          })}
        </ListRows>
      </ListReveal>
    </ListCard>
  );
}
