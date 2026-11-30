"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ContentLoading } from "@/components/ui/content-loading";
import { Skeleton } from "@/components/ui/skeleton";
import { useCachedResource } from "@/hooks/useCachedResource";
import { withSign } from "@/lib/format";
import {
  RISK_LEVEL_LABELS,
  RISK_STAGE_LABELS,
  fetchMarketRiskLatest,
  levelTone,
  stageTone,
} from "@/lib/marketRisk";
import { cn } from "@/lib/utils";
import { useCopy } from "./shared";

const TONE_TEXT = {
  positive: "text-positive",
  warning: "text-warning",
  negative: "text-negative",
  muted: "text-muted-foreground",
} as const;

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
  const change = score && score.previous_value !== null ? score.value - score.previous_value : null;

  return (
    <section className="min-w-0" aria-labelledby="market-risk-card-title">
      <header className="mb-3 flex min-h-14 max-md:min-h-0 items-center gap-2">
        <h2 id="market-risk-card-title" className="text-lg font-semibold">
          {c("Market risk", "市场风险指标")}
        </h2>
        <div className="ml-auto flex items-center">
          <Button asChild variant="outline" size="icon" className="h-11 w-11">
            <Link
              href="/dashboard/market-risk"
              aria-label={c("Open market risk", "查看市场风险")}
              title={c("Open market risk", "查看市场风险")}
            >
              <ArrowUpRight className="h-4 w-4" aria-hidden />
            </Link>
          </Button>
        </div>
      </header>
      <Card className="p-4">
        {loading && !data ? (
          <ContentLoading label={c("Loading market risk", "正在加载市场风险")}>
            {/* Mirrors the loaded card: score row, then the stage / as-of rows. */}
            <div className="space-y-3">
              <Skeleton className="h-10 w-36 rounded-lg" />
              <div className="space-y-1.5 border-t pt-3">
                {[0, 1].map((i) => (
                  <div key={i} className="flex justify-between gap-3">
                    <Skeleton className="h-5 w-14 rounded-md" />
                    <Skeleton className="h-5 w-24 rounded-md" />
                  </div>
                ))}
              </div>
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
              <div className="space-y-3">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <p className="figure leading-none">
                    <span
                      className={cn(
                        "text-4xl font-semibold tracking-tight",
                        TONE_TEXT[levelTone(score.level)],
                      )}
                    >
                      {score.value.toFixed(1)}
                    </span>
                    <span className="ml-1 text-sm text-muted-foreground">/ 100</span>
                  </p>
                  <span className={cn("text-sm font-semibold", TONE_TEXT[levelTone(score.level)])}>
                    {c(...RISK_LEVEL_LABELS[score.level])}
                  </span>
                  {change !== null && (
                    <span className="figure text-xs text-muted-foreground">
                      {withSign(change, (m) => m.toFixed(1), { digits: 1 })}
                    </span>
                  )}
                </div>
                <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 border-t pt-3 text-sm">
                  <dt className="text-muted-foreground">{c("Stage", "阶段")}</dt>
                  <dd
                    className={cn(
                      "text-right font-medium",
                      TONE_TEXT[stageTone(data.stage.current)],
                    )}
                  >
                    {c(...RISK_STAGE_LABELS[data.stage.current])}
                  </dd>
                  <dt className="text-muted-foreground">{c("As of", "数据日期")}</dt>
                  <dd className="figure text-right">
                    <time dateTime={data.as_of}>{data.as_of.slice(0, 10)}</time>
                  </dd>
                </dl>
              </div>
            ) : noScore ? (
              <p className="text-sm text-muted-foreground">
                {c("No risk score has been published yet.", "还没有发布风险评分。")}
              </p>
            ) : null}
          </>
        )}
      </Card>
    </section>
  );
}
