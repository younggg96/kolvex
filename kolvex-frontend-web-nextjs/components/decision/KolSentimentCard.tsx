"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { HeaderLink } from "@/components/ui/header-link";
import { quietCardClass, quietTrackClass } from "@/components/ui/card";
import { RevealCard } from "@/components/ui/reveal";
import { RollingNumber } from "@/components/ui/rolling-number";
import { ContentLoading } from "@/components/ui/content-loading";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { formatPtDate } from "@/components/xhs/XhsDayView";
import { X_SENTIMENT_HREF } from "@/components/x/XViewTabs";
import { useCachedResource } from "@/hooks/useCachedResource";
import { X_DAYS_PATH, XSentimentNotFound, readXDays } from "@/lib/xSentiment";
import {
  XHS_DAYS_PATH,
  XhsNotFound,
  dominantStance,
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
  const dominant = counts ? dominantStance(counts) : null;
  const shares = counts ? stanceShares(counts) : null;
  const platformName = platform === "x" ? "X" : c("RedNote", "小红书");
  // A missing digest (404) is "nothing yet", not a failure.
  const notFound = error instanceof XSentimentNotFound || error instanceof XhsNotFound;

  return (
    <section className="min-w-0" aria-labelledby="market-kol-sentiment-title">
      <header className="mb-3 flex min-h-14 max-md:min-h-0 items-center gap-2">
        <h2 id="market-kol-sentiment-title" className="text-lg font-semibold">
          {c("KOL sentiment", "KOL 指标")}
        </h2>
        <HeaderLink
          href={source.href}
          label={c(`View details: ${platformName} sentiment`, `查看详情：${platformName}情绪`)}
          className="-mr-2 ml-auto"
        >
          {c("View details", "查看详情")}
        </HeaderLink>
      </header>
      <RevealCard className={cn(quietCardClass, "space-y-6 p-5 md:p-6")}>
        <SegmentedControl
          label={c("Sentiment source", "情绪来源")}
          size="sm"
          value={platform}
          onChange={setPlatform}
          className={cn(quietTrackClass, "w-full [&>*]:flex-1")}
          options={[
            { value: "x", label: "X" },
            { value: "xhs", label: c("RedNote", "小红书") },
          ]}
        />
        {loading && !data ? (
          <ContentLoading label={c("Loading KOL sentiment", "正在加载 KOL 情绪")}>
            {/* Mirrors the loaded digest: leading share, then its stance and date. */}
            <div className="space-y-4">
              <Skeleton className="h-14 w-32 rounded-lg" />
              <Skeleton className="h-6 w-28 rounded-md" />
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
              <div className="space-y-4">
                {dominant && (
                  <p className="figure text-6xl font-semibold leading-none tracking-tight">
                    <RollingNumber value={shares[dominant]} text={`${shares[dominant]}%`} />
                  </p>
                )}
                <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-base font-semibold">
                    {dominant
                      ? c(
                          `${stanceLabel(dominant, "en")} posts`,
                          `${stanceLabel(dominant, "zh")}帖子`,
                        )
                      : c("No single lean", "没有单一倾向")}
                  </span>
                  <time dateTime={day.date_pt} className="figure text-sm text-muted-foreground">
                    {formatPtDate(day.date_pt, locale, false)}
                  </time>
                </p>
              </div>
            ) : !error || notFound ? (
              <p className="text-sm text-muted-foreground">
                {c(`No ${platformName} digest yet.`, `暂时没有${platformName}情绪数据。`)}
              </p>
            ) : null}
          </>
        )}
      </RevealCard>
    </section>
  );
}
