"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ContentLoading } from "@/components/ui/content-loading";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { StanceBar, STANCE_FILL, STANCE_TEXT, formatPtDate } from "@/components/xhs/XhsDayView";
import { X_SENTIMENT_HREF } from "@/components/x/XViewTabs";
import { useCachedResource } from "@/hooks/useCachedResource";
import { X_DAYS_PATH, XSentimentNotFound, readXDays } from "@/lib/xSentiment";
import {
  XHS_DAYS_PATH,
  XHS_STANCES,
  XhsNotFound,
  countsTotal,
  dominantStance,
  negativeCount,
  readXhsDays,
  stanceLabel,
  stanceShares,
  type XhsDaySummary,
} from "@/lib/xhsSentiment";
import { cn } from "@/lib/utils";
import { useCopy } from "./shared";

type Platform = "x" | "xhs";

const SOURCES = {
  x: { path: X_DAYS_PATH, read: readXDays, href: X_SENTIMENT_HREF },
  xhs: { path: XHS_DAYS_PATH, read: readXhsDays, href: "/dashboard/xhs-sentiment" },
} as const;

function latestDay(days: XhsDaySummary[] | undefined) {
  return days?.reduce<XhsDaySummary | null>(
    (latest, day) => (!latest || day.date_pt > latest.date_pt ? day : latest),
    null,
  );
}

/** Creator (KOL) sentiment for the latest digest day, one platform at a time. */
export default function KolSentimentCard() {
  const c = useCopy();
  const locale = c("en", "zh") as "en" | "zh";
  const [platform, setPlatform] = useState<Platform>("x");
  const source = SOURCES[platform];
  const { data, loading, error, refresh } = useCachedResource(source.path, source.read, {
    ttl: 5 * 60_000,
    maxAge: 30 * 60_000,
  });
  const day = latestDay(data);
  const counts = day?.sentiment.all;
  const total = counts ? countsTotal(counts) : 0;
  const dominant = counts ? dominantStance(counts) : null;
  const shares = counts ? stanceShares(counts) : null;
  const negative = counts && total ? Math.round((negativeCount(counts) / total) * 100) : 0;
  const number = new Intl.NumberFormat(c("en-US", "zh-CN"));
  const platformName = platform === "x" ? "X" : c("RedNote", "小红书");
  // A missing digest (404) is "nothing yet", not a failure.
  const notFound = error instanceof XSentimentNotFound || error instanceof XhsNotFound;

  return (
    <section className="min-w-0" aria-labelledby="market-kol-sentiment-title">
      <header className="mb-3 flex min-h-14 max-md:min-h-0 items-center gap-2">
        <h2 id="market-kol-sentiment-title" className="text-lg font-semibold">
          {c("KOL sentiment", "KOL 指标")}
        </h2>
        <div className="ml-auto flex items-center">
          <Button asChild variant="outline" size="icon" className="h-11 w-11">
            <Link
              href={source.href}
              aria-label={c(`Open ${platformName} sentiment`, `查看${platformName}情绪`)}
              title={c(`Open ${platformName} sentiment`, `查看${platformName}情绪`)}
            >
              <ArrowUpRight className="h-4 w-4" aria-hidden />
            </Link>
          </Button>
        </div>
      </header>
      <Card className="space-y-4 p-4">
        <SegmentedControl
          label={c("Sentiment source", "情绪来源")}
          size="sm"
          value={platform}
          onChange={setPlatform}
          className="w-full [&>*]:flex-1"
          options={[
            { value: "x", label: "X" },
            { value: "xhs", label: c("RedNote", "小红书") },
          ]}
        />
        {loading && !data ? (
          <ContentLoading label={c("Loading KOL sentiment", "正在加载 KOL 情绪")}>
            {/* Mirrors the loaded digest: lean + date, totals line, stance bar, breakdown grid. */}
            <div className="space-y-3">
              <div className="flex items-baseline justify-between gap-3">
                <Skeleton className="h-8 w-20 rounded-lg" />
                <Skeleton className="h-4 w-14 rounded-md" />
              </div>
              <Skeleton className="h-5 w-3/4 rounded-md" />
              <Skeleton className="h-3 w-full rounded-full" />
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
                {[0, 1, 2, 3, 4].map((i) => (
                  <Skeleton key={i} className="h-4 rounded-md" />
                ))}
              </div>
            </div>
          </ContentLoading>
        ) : (
          <>
            {error && !notFound && (
              <div
                role="status"
                className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground"
              >
                <span>
                  {data
                    ? c(
                        "Could not refresh. Showing the saved digest.",
                        "暂时无法刷新，正在显示上次读取的数据。",
                      )
                    : c(
                        `Could not load ${platformName} sentiment.`,
                        `暂时无法加载${platformName}情绪。`,
                      )}
                </span>
                <Button onClick={refresh} variant="outline" size="sm">
                  {c("Retry", "重试")}
                </Button>
              </div>
            )}
            {day && counts && shares ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <p
                    className={cn(
                      "text-2xl font-semibold tracking-tight",
                      dominant && STANCE_TEXT[dominant],
                    )}
                  >
                    {dominant ? stanceLabel(dominant, locale) : c("No single lean", "没有单一倾向")}
                  </p>
                  <time dateTime={day.date_pt} className="figure text-xs text-muted-foreground">
                    {formatPtDate(day.date_pt, locale, false)}
                  </time>
                </div>
                <p className="text-sm tabular-nums text-muted-foreground">
                  {c(
                    `Fear + bearish ${negative}% · ${number.format(total)} posts`,
                    `恐慌 + 看空 ${negative}% · 共 ${number.format(total)} 条`,
                  )}
                </p>
                <StanceBar counts={counts} />
                <ul
                  className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs"
                  aria-label={c("Sentiment breakdown", "情绪分布")}
                >
                  {XHS_STANCES.map(({ key }) => (
                    <li key={key} className="flex min-w-0 items-center gap-2">
                      <span
                        className={cn("h-2 w-2 shrink-0 rounded-full", STANCE_FILL[key])}
                        aria-hidden
                      />
                      <span className="min-w-0 truncate">{stanceLabel(key, locale)}</span>
                      <span className="ml-auto tabular-nums">{shares[key]}%</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : !error || notFound ? (
              <p className="text-sm text-muted-foreground">
                {c(`No ${platformName} digest yet.`, `暂时没有${platformName}情绪数据。`)}
              </p>
            ) : null}
          </>
        )}
      </Card>
    </section>
  );
}
