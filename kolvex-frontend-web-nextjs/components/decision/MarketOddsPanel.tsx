"use client";

import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import { ListCard, ListToolbar } from "@/components/ui/list-card";
import { MarketInfoButton, MarketRefreshButton, MarketToolbarControls } from "./MarketToolbar";
import { useCopy } from "./shared";

/** Tile shared by every probability on the rate outlook and prediction market tabs. */
export function OddsTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-foreground/[0.06] px-2.5 py-1.5">
      <dt className="text-xs leading-tight text-muted-on-tint">{label}</dt>
      <dd className="figure mt-0.5 text-base font-semibold leading-tight">{value}</dd>
    </div>
  );
}

/** Shell shared by the rate outlook and prediction market tabs: tab-row controls, one card, source footer. */
export default function MarketOddsPanel({
  toolbar,
  title,
  summary,
  controls,
  info,
  notice,
  refreshing,
  onRefresh,
  source,
  children,
}: {
  toolbar: HTMLElement | null;
  title: string;
  summary: string;
  controls?: ReactNode;
  info: ReactNode;
  notice?: string | null;
  refreshing: boolean;
  onRefresh: () => void;
  source: { name: string; href: string; time: string | null };
  children: ReactNode;
}) {
  const c = useCopy();
  const infoLabel = c(`About ${title.toLowerCase()}`, `${title}说明`);
  return (
    <section aria-label={title} className="pt-6 max-md:pt-[16px]">
      <h1 className="sr-only">{title}</h1>
      <MarketToolbarControls toolbar={toolbar}>
        {controls}
        <div className="ml-auto flex items-center gap-3">
          <MarketRefreshButton refreshing={refreshing} onClick={onRefresh} />
          <MarketInfoButton label={infoLabel} wide>
            <p className="font-semibold text-foreground">{infoLabel}</p>
            {info}
          </MarketInfoButton>
        </div>
      </MarketToolbarControls>
      <ListCard>
        <ListToolbar className="mb-3 border-b border-border pb-3 text-xs text-muted-foreground">
          <p className="figure">{summary}</p>
          <p>{source.name}</p>
        </ListToolbar>
        {notice && (
          <p
            role="status"
            className="mb-3 rounded-xl bg-warning/10 px-3 py-2 text-xs leading-5 text-warning"
          >
            {notice}
          </p>
        )}
        {children}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 border-t border-border/60 pt-1 text-xs text-muted-foreground">
          <a
            href={source.href}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center gap-1 hover:text-foreground focus-visible:underline"
          >
            {source.name}
            <ArrowUpRight className="h-3 w-3 shrink-0" aria-hidden />
          </a>
          {source.time && <p className="figure">{source.time}</p>}
        </div>
      </ListCard>
    </section>
  );
}
