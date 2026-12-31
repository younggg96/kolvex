"use client";

import Link from "next/link";
import type { StockTheme } from "@/lib/heatmapGroups";
import { Change, useCopy } from "./shared";

/** The themes a stock belongs to, with their one-day average move and rank; see docs/market-heatmap.md. */
export default function StockThemes({
  themes,
  session,
}: {
  themes: StockTheme[];
  /** The trading day the moves belong to. */
  session: string;
}) {
  const c = useCopy();
  if (!themes.length) return null;
  return (
    <div className="min-w-0 basis-full sm:flex-1 sm:basis-60 sm:pl-6">
      <h2 className="text-xs text-muted-foreground">{c("Themes", "所属主题")}</h2>
      <ul className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
        {themes.map(({ theme, change, rank, of }) => (
          <li key={theme.key} className="min-w-0">
            <Link
              href={`/dashboard?${new URLSearchParams({ tab: "heatmap", group: "theme", theme: theme.key })}`}
              prefetch={false}
              title={c(
                `Average change of the theme's stocks, ${session}`,
                `${session} 主题成分股平均涨跌`,
              )}
              className="group inline-flex min-w-0 flex-wrap items-baseline gap-x-1.5 rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            >
              <span className="font-medium group-hover:underline">
                {c(theme.name, theme.name_zh)}
              </span>
              <Change value={change} />
              {rank !== null && (
                <span className="text-xs tabular-nums text-muted-foreground">
                  {c(`#${rank} of ${of}`, `第 ${rank} / ${of}`)}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
