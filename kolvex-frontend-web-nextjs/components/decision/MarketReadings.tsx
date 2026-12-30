"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useDate } from "@/components/market-risk/shared";
import { Button } from "@/components/ui/button";
import { quietCardClass } from "@/components/ui/card";
import { PendingValue } from "@/components/ui/content-loading";
import { RevealCard, revealOrder } from "@/components/ui/reveal";
import { RollingNumber } from "@/components/ui/rolling-number";
import { useCachedResource } from "@/hooks/useCachedResource";
import { getEconomicIndicators, indicatorValue } from "@/lib/economicIndicators";
import { FEAR_GREED_RATINGS, bandFor } from "@/lib/fearGreed";
import { getFedWatch } from "@/lib/fedwatch";
import { fetchMarketContext, sharePercent } from "@/lib/marketContext";
import { heatmapCounts, likeliestMove } from "@/lib/marketGlance";
import { fetchMarketHeatmap } from "@/lib/marketHeatmap";
import { isProductFeatureEnabled } from "@/lib/productFeatures";
import { fedWatchFact, indicatorFacts } from "@/lib/topicMarketData";
import { useCopy } from "./shared";

interface Resource {
  loading: boolean;
  error: unknown;
  refresh: () => void;
}

interface Reading {
  tab: string;
  label: string;
  resource: Resource;
  /** Null when there is nothing to show: still loading, or failed. */
  value: ReactNode | null;
  /** What the figure says, in a word or two. */
  state?: string | null;
  date?: string;
  stale?: boolean;
}

const MOVES = {
  cut: { en: "Cut", zh: "降息" },
  unchanged: { en: "No change", zh: "维持不变" },
  hike: { en: "Hike", zh: "加息" },
};

/** Six figures that place the day, each with its own date and the tab that explains it. */
export default function MarketReadings() {
  const c = useCopy();
  const date = useDate();
  const locale = c("en-US", "zh-CN");
  const risk = isProductFeatureEnabled("marketRisk");
  // The glance cards below read the same cache keys, so nothing is requested twice.
  const context = useCachedResource("market-risk:context:1M", () => fetchMarketContext("1M"), {
    ttl: 5 * 60_000,
    maxAge: 30 * 60_000,
    enabled: risk,
  });
  const heatmap = useCachedResource(
    "/api/market/heatmap?period=1d",
    (signal) => fetchMarketHeatmap("1d", signal),
    { ttl: 60_000, maxAge: 15 * 60_000, timeout: 60_000 },
  );
  const macro = useCachedResource("/api/market/indicators", getEconomicIndicators, {
    ttl: 5 * 60_000,
    timeout: 30_000,
  });
  const fedwatch = useCachedResource("/api/market/fedwatch", getFedWatch, {
    ttl: 60_000,
    timeout: 35_000,
  });

  const mood = context.data?.fear_greed;
  const rating = mood && FEAR_GREED_RATINGS[bandFor(mood.score).rating];
  const breadth = context.data?.breadth;
  const above = breadth && sharePercent(breadth.above_200);
  const extremes = breadth?.extremes;
  const counts = heatmap.data && heatmapCounts(heatmap.data);
  const [tenYear] = indicatorFacts(macro.data, ["us10y"]);
  const fed = fedWatchFact(fedwatch.data);
  const move = fed && likeliestMove(fed);

  const readings: Reading[] = [
    {
      tab: "heatmap",
      label: c("Stocks up / down", "上涨 / 下跌"),
      resource: heatmap,
      value: counts ? (
        <>
          <RollingNumber className="text-positive" value={counts.up} text={String(counts.up)} />
          <span className="mx-1 font-normal text-muted-foreground">/</span>
          <RollingNumber className="text-negative" value={counts.down} text={String(counts.down)} />
        </>
      ) : null,
      state:
        counts &&
        (counts.up > counts.down
          ? c("More up", "涨多跌少")
          : counts.up < counts.down
            ? c("More down", "跌多涨少")
            : c("Even", "涨跌各半")),
      date: heatmap.data?.session_date,
      stale: heatmap.data?.stale,
    },
    ...(risk
      ? [
          {
            tab: "sentiment",
            label: c("Above 200-day", "站上 200 日线"),
            resource: context,
            value:
              above == null ? null : <RollingNumber value={above} text={`${above.toFixed(1)}%`} />,
            state:
              above == null
                ? undefined
                : above > 50
                  ? c("Over half", "超过一半")
                  : above < 50
                    ? c("Under half", "不到一半")
                    : c("Half", "正好一半"),
            date: breadth?.date,
          },
          {
            tab: "sentiment",
            label: c("52w highs / lows", "52 周新高 / 新低"),
            resource: context,
            value: extremes ? (
              <>
                <RollingNumber value={extremes[0]} text={String(extremes[0])} />
                <span className="mx-1 font-normal text-muted-foreground">/</span>
                <RollingNumber value={extremes[1]} text={String(extremes[1])} />
              </>
            ) : null,
            state:
              extremes &&
              (extremes[0] > extremes[1]
                ? c("More highs", "新高更多")
                : extremes[0] < extremes[1]
                  ? c("More lows", "新低更多")
                  : c("Even", "数量相同")),
            date: breadth?.date,
          },
          {
            tab: "sentiment",
            label: c("Fear & Greed", "恐慌与贪婪"),
            resource: context,
            value: mood ? <RollingNumber value={mood.score} text={mood.score.toFixed(1)} /> : null,
            state: rating ? c(rating.en, rating.zh) : undefined,
            date: mood?.date,
          },
        ]
      : []),
    {
      tab: "macro",
      label: c("10-year Treasury", "10 年期美债"),
      resource: macro,
      value: tenYear ? (
        <RollingNumber
          value={tenYear.value}
          text={indicatorValue(tenYear.value, tenYear.unit, locale)}
        />
      ) : null,
      state:
        tenYear && tenYear.change !== null
          ? tenYear.change === 0
            ? c("Unchanged", "持平")
            : indicatorValue(tenYear.change, tenYear.change_unit, locale, true)
          : undefined,
      date: tenYear?.period ?? undefined,
      stale: tenYear?.stale,
    },
    {
      tab: "rates",
      label: fed
        ? c(`Fed, ${date(fed.meeting_date, true)}`, `${date(fed.meeting_date, true)}议息`)
        : c("Next Fed meeting", "下次议息"),
      resource: fedwatch,
      value: move ? <RollingNumber value={move.odds} text={`${move.odds.toFixed(1)}%`} /> : null,
      state: move ? c(MOVES[move.key].en, MOVES[move.key].zh) : undefined,
      date: fed?.as_of?.slice(0, 10),
      stale: fed?.stale,
    },
  ];

  return (
    <section aria-label={c("Today's readings", "今日读数")} className="min-w-0">
      <RevealCard className={quietCardClass}>
        <ul className="grid grid-cols-6 gap-x-2 p-3 max-xl:grid-cols-3 max-xl:gap-y-1 max-md:p-1.5">
          {readings.map((reading, i) => (
            <li key={reading.label} className="min-w-0" style={revealOrder(i)}>
              <ReadingCell {...reading} />
            </li>
          ))}
        </ul>
      </RevealCard>
    </section>
  );
}

function ReadingCell({ tab, label, resource, value, state, date: day, stale }: Reading) {
  const c = useCopy();
  const date = useDate();
  const name = (
    <span className="block truncate text-xs text-muted-foreground" title={label}>
      {label}
    </span>
  );
  if (value === null && !resource.loading)
    return (
      <div className="space-y-1.5 px-3 py-2.5 max-md:px-2" role="status">
        {name}
        <span className="block text-xs text-muted-foreground">
          {c("Unavailable", "暂时无法加载")}
        </span>
        <Button
          size="xs"
          variant="outline"
          onClick={resource.refresh}
          aria-label={c(`Retry ${label}`, `重试${label}`)}
        >
          {c("Retry", "重试")}
        </Button>
      </div>
    );
  return (
    <Link
      href={`/dashboard?tab=${tab}`}
      // The page keeps its scroll position across tabs; the full view starts at its top.
      onClick={(event) => event.currentTarget.closest("main")?.scrollTo({ top: 0 })}
      className="block space-y-1.5 rounded-2xl px-3 py-2.5 transition-colors duration-150 hover:bg-foreground/[0.05] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary max-md:px-2"
    >
      {name}
      <span className="figure block text-2xl font-semibold leading-none tracking-tight max-md:text-xl max-md:leading-none">
        {value ?? <PendingValue className="h-6 justify-start" />}
      </span>
      <span className="flex min-h-4 flex-wrap gap-x-2 text-xs">
        {state && <span className="font-medium">{state}</span>}
        {day && <span className="figure text-muted-foreground">{date(day, true)}</span>}
        {value !== null && (stale || Boolean(resource.error)) && (
          <span className="text-warning">{c("Delayed", "数据延迟")}</span>
        )}
      </span>
    </Link>
  );
}
