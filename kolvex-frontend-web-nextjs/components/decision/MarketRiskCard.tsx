"use client";

import { Button } from "@/components/ui/button";
import { HeaderLink } from "@/components/ui/header-link";
import { quietCardClass } from "@/components/ui/card";
import { RevealCard } from "@/components/ui/reveal";
import { RollingNumber } from "@/components/ui/rolling-number";
import { ContentLoading } from "@/components/ui/content-loading";
import { Skeleton } from "@/components/ui/skeleton";
import { useCachedResource } from "@/hooks/useCachedResource";
import {
  RISK_LEVEL_LABELS,
  RISK_STAGE_LABELS,
  fetchMarketRiskLatest,
  levelTone,
} from "@/lib/marketRisk";
import { cn } from "@/lib/utils";
import { useCopy } from "./shared";

import { TONE_TEXT } from "@/components/market-risk/palette";

/** Rail summary of the market stress score; the full model lives on the market risk page. */
export default function MarketRiskCard() {
  const c = useCopy();
  const { data, loading, error, refresh } = useCachedResource(
    "market-risk:latest",
    () => fetchMarketRiskLatest(),
    { ttl: 5 * 60_000, maxAge: 30 * 60_000 },
  );
  const noScore = (error as { code?: string } | null)?.code === "no_score";
  const score = data?.score;

  return (
    <section className="min-w-0" aria-labelledby="market-risk-card-title">
      <header className="mb-3 flex min-h-14 max-md:min-h-0 items-center gap-2">
        <h2 id="market-risk-card-title" className="text-lg font-semibold">
          {c("Market risk", "市场风险指标")}
        </h2>
        <HeaderLink
          href="/dashboard/market-risk"
          label={c("View details: market risk", "查看详情：市场风险")}
          className="-mr-2 ml-auto"
        >
          {c("View details", "查看详情")}
        </HeaderLink>
      </header>
      <RevealCard className={cn(quietCardClass, "p-5 md:p-6")}>
        {loading && !data ? (
          <ContentLoading label={c("Loading market risk", "正在加载市场风险")}>
            {/* Mirrors the loaded card: score, then the level and stage line. */}
            <div className="space-y-4">
              <Skeleton className="h-14 w-36 rounded-lg" />
              <Skeleton className="h-6 w-40 rounded-md" />
            </div>
          </ContentLoading>
        ) : (
          <>
            {error && !noScore && (
              <div
                role="status"
                className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground"
              >
                <span>
                  {data
                    ? c(
                        "Could not refresh. Showing the saved score.",
                        "暂时无法刷新，正在显示上次读取的评分。",
                      )
                    : c("Could not load market risk.", "暂时无法加载市场风险。")}
                </span>
                <Button onClick={refresh} variant="outline" size="sm">
                  {c("Retry", "重试")}
                </Button>
              </div>
            )}
            {data && score ? (
              <div className="space-y-4">
                <p
                  className={cn(
                    "figure text-6xl font-semibold leading-none tracking-tight",
                    TONE_TEXT[levelTone(score.level)],
                  )}
                >
                  <RollingNumber value={score.value} text={score.value.toFixed(1)} />
                </p>
                <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-base font-semibold">
                    {c(...RISK_LEVEL_LABELS[score.level])}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {c(...RISK_STAGE_LABELS[data.stage.current])}
                  </span>
                  {/* The date only speaks up when the score is behind the last session. */}
                  {data.freshness !== "fresh" && (
                    <time dateTime={data.as_of} className="figure text-sm text-warning">
                      {c(`As of ${data.as_of.slice(0, 10)}`, `截至 ${data.as_of.slice(0, 10)}`)}
                    </time>
                  )}
                </p>
              </div>
            ) : noScore ? (
              <p className="text-sm text-muted-foreground">
                {c("No risk score has been published yet.", "还没有发布风险评分。")}
              </p>
            ) : null}
          </>
        )}
      </RevealCard>
    </section>
  );
}
