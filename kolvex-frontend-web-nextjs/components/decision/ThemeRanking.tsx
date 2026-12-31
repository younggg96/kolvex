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
import { changeBars, rankThemes, themeRanks } from "@/lib/heatmapGroups";
import type { HeatmapStock, MarketHeatmapData } from "@/lib/marketHeatmap";
import { markedStocks, type StockMarks } from "@/lib/myStocks";
import { cn } from "@/lib/utils";
import { Change, useCopy } from "./shared";

const COLUMNS =
  "xl:grid-cols-[2rem_minmax(10rem,15rem)_minmax(5rem,1fr)_5.5rem_3.5rem_8.5rem_8.5rem] xl:gap-x-4 xl:gap-y-0";
const COLUMNS_COMPARED =
  "xl:grid-cols-[2rem_minmax(9rem,15rem)_minmax(4rem,1fr)_5.5rem_5.5rem_3.5rem_8.5rem_8.5rem] xl:gap-x-4 xl:gap-y-0";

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

/** The theme's rank over the longer period, and how many places higher (▲) or lower (▼) it is now. */
function LongerRank({ label, rank, now }: { label: string; rank?: number; now?: number }) {
  const c = useCopy();
  const moved = rank !== undefined && now !== undefined ? rank - now : 0;
  return (
    <span className="flex items-baseline gap-1 xl:justify-end">
      <span className="xl:sr-only">{label}</span>
      <span>{rank ?? "—"}</span>
      {moved !== 0 && (
        <span className="font-medium text-foreground">
          <span aria-hidden="true">{moved > 0 ? "▲" : "▼"}</span>
          <span className="sr-only">{moved > 0 ? c("up", "上升") : c("down", "下降")} </span>
          {Math.abs(moved)}
        </span>
      )}
    </span>
  );
}

/** Every theme from the largest rise to the largest fall; see docs/market-heatmap.md. */
export default function ThemeRanking({
  data,
  longer,
  marks,
  hrefFor,
}: {
  data: MarketHeatmapData;
  /** The longer period to compare ranks with; without `data` it is loading or has failed. */
  longer: { label: string; data?: MarketHeatmapData; loading: boolean } | null;
  marks: StockMarks;
  hrefFor: (theme: string) => string;
}) {
  const c = useCopy();
  const { ranked, ranks, zero, bars } = useMemo(() => {
    const ranked = rankThemes(data.industries);
    return {
      ranked,
      ranks: themeRanks(ranked),
      ...changeBars(ranked.map(({ change }) => change)),
    };
  }, [data]);
  const longerData = longer?.data;
  const longerRanks = useMemo(
    () => themeRanks(rankThemes(longerData?.industries ?? [])),
    [longerData],
  );
  const columns = longer ? COLUMNS_COMPARED : COLUMNS;
  const longerLabel = longer ? c(`${longer.label} rank`, `近 ${longer.label}名次`) : "";
  const [rising, best, worst] = [c("Rising", "上涨"), c("Best", "最强"), c("Worst", "最弱")];
  return (
    <ListCard>
      <ListColumnHeader className={cn("hidden !px-2 xl:grid", columns)}>
        <span>#</span>
        <span>{c("Theme", "主题")}</span>
        <span />
        <span className="text-right">{c("Average", "平均涨跌")}</span>
        {longer && <span className="text-right">{longerLabel}</span>}
        <span className="text-right">{rising}</span>
        <span>{best}</span>
        <span>{worst}</span>
      </ListColumnHeader>
      <ListReveal trigger={data.period}>
        <ListRows>
          {ranked.map(({ theme, change, rising: up, quoted, ...ends }, index) => {
            const name = c(theme.name, theme.name_zh);
            const { held, watched } = markedStocks(theme.stocks, marks);
            const mine = [
              held.length > 0 && c(`Held ${held.join(", ")}`, `持有 ${held.join("、")}`),
              watched.length > 0 &&
                c(`Watching ${watched.join(", ")}`, `自选 ${watched.join("、")}`),
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <ListRow key={theme.key} className="!pr-0">
                <Link
                  href={hrefFor(theme.key)}
                  prefetch={false}
                  className={cn(
                    listRowTargetClass,
                    "grid grid-cols-[1.5rem_minmax(0,1fr)_auto] gap-x-2 gap-y-1.5 text-sm xl:!min-h-12",
                    columns,
                  )}
                >
                  <span className="tabular-nums text-muted-foreground max-xl:self-start">
                    {ranks.get(theme.key) ?? "—"}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold" title={name}>
                      {name}
                    </span>
                    {mine && (
                      <span className="block truncate text-xs text-muted-foreground" title={mine}>
                        {mine}
                      </span>
                    )}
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
                  <Change value={change} className="text-right font-semibold max-xl:self-start" />
                  <span className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-xs tabular-nums text-muted-foreground max-xl:order-2 max-xl:col-span-2 max-xl:col-start-2 xl:contents">
                    {longer &&
                      (longer.loading ? (
                        <Skeleton className="h-3.5 w-14 self-center xl:justify-self-end" />
                      ) : (
                        <LongerRank
                          label={longerLabel}
                          rank={longerRanks.get(theme.key)}
                          now={ranks.get(theme.key)}
                        />
                      ))}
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
