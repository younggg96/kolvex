"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, quietCardClass } from "@/components/ui/card";
import { ContentLoading } from "@/components/ui/content-loading";
import { Skeleton } from "@/components/ui/skeleton";
import { useCachedResource } from "@/hooks/useCachedResource";
import { cn } from "@/lib/utils";
import {
  FEAR_GREED_HISTORY_PATH,
  FEAR_GREED_RATINGS,
  lastMonth,
  readFearGreed,
} from "@/lib/fearGreed";
import ScrubChart, { type ScrubPoint } from "./ScrubChart";
import { useCopy } from "./shared";

const CNN_SOURCE = "https://www.cnn.com/markets/fear-and-greed";

function BandScale({ score, label }: { score: number; label: string }) {
  const c = useCopy();
  const position = Math.min(100, Math.max(0, score));
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={score}
    >
      <div className="relative pt-1.5">
        <div className="h-2 rounded-full bg-foreground/[0.12]" aria-hidden />
        <span
          aria-hidden
          className="absolute top-0 h-5 w-1 -translate-x-1/2 rounded-full bg-foreground ring-2 ring-card transition-[left] duration-500 ease-out motion-reduce:transition-none"
          style={{ left: `${position}%` }}
        />
      </div>
      <div className="mt-2 flex justify-between text-xs text-muted-foreground" aria-hidden>
        <span>{c("Fear", "恐慌")}</span>
        <span>{c("Greed", "贪婪")}</span>
      </div>
    </div>
  );
}

export default function FearGreedCard() {
  const c = useCopy();
  const [scrub, setScrub] = useState<ScrubPoint | null>(null);
  const { data, loading, error, refresh } = useCachedResource(
    FEAR_GREED_HISTORY_PATH,
    readFearGreed,
    { ttl: 60_000, maxAge: 5 * 60_000 },
  );
  const points = useMemo(
    () => lastMonth(data ?? []).map(({ date, score }) => ({ date, value: score })),
    [data],
  );
  const current = (scrub && data?.find((point) => point.date === scrub.date)) || data?.at(-1);
  const rating = current?.rating ? FEAR_GREED_RATINGS[current.rating] : null;
  const title = c("Fear & Greed Index", "恐慌与贪婪指数");
  const score = current?.score.toLocaleString(c("en-US", "zh-CN"), { maximumFractionDigits: 2 });

  return (
    <section className="min-w-0" aria-labelledby="market-fear-greed-title">
      <header className="mb-3 flex min-h-14 max-md:min-h-0 items-center gap-2">
        <h2 id="market-fear-greed-title" className="text-lg font-semibold">
          {title}
        </h2>
        <div className="ml-auto flex items-center">
          <Button asChild variant="ghost" size="icon" className="h-11 w-11">
            <a
              href={CNN_SOURCE}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={c("View original index", "查看原始指数")}
              title={c("View", "查看")}
            >
              <ArrowUpRight className="h-4 w-4" aria-hidden />
            </a>
          </Button>
        </div>
      </header>
      <Card className={cn(quietCardClass, "p-5 md:p-6")}>
        {loading && !data ? (
          <ContentLoading label={c("Loading the Fear & Greed Index", "正在加载恐慌与贪婪指数")}>
            {/* Mirrors the loaded card: score row, band scale with its labels, month chart. */}
            <div className="space-y-6">
              <div className="space-y-5">
                <Skeleton className="h-14 w-40 rounded-lg" />
                <div>
                  <div className="pt-1.5">
                    <Skeleton className="h-2 w-full rounded-full" />
                  </div>
                  <div className="mt-1.5 flex justify-between">
                    {[0, 1].map((i) => (
                      <Skeleton key={i} className="h-4 w-6 rounded-md" />
                    ))}
                  </div>
                </div>
              </div>
              <Skeleton className="h-14 w-full rounded-lg" />
            </div>
          </ContentLoading>
        ) : (
          <>
            {error && (
              <div
                role="status"
                className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground"
              >
                <span>
                  {current
                    ? c(
                        "Could not refresh. Showing the saved observation.",
                        "暂时无法刷新，正在显示上次读取的数据。",
                      )
                    : c("Could not load the index.", "暂时无法加载指数。")}
                </span>
                <Button onClick={refresh} variant="outline" size="sm">
                  {c("Retry", "重试")}
                </Button>
              </div>
            )}
            {current ? (
              <div className="space-y-6">
                <div className="space-y-5">
                  {/* Rating and date stack beside the score and stay shorter than it, so
                      scrubbing to another day never changes the card's height. */}
                  <div className="flex items-end gap-3">
                    <p className="figure text-6xl font-semibold leading-none tracking-tight">
                      {score}
                    </p>
                    <div className="min-w-0">
                      {rating && (
                        <p className="text-base font-semibold leading-tight">
                          {c(rating.en, rating.zh)}
                        </p>
                      )}
                      <time
                        dateTime={current.date}
                        className="figure block whitespace-nowrap text-xs text-muted-foreground"
                      >
                        {current.date}
                      </time>
                    </div>
                  </div>
                  <BandScale score={current.score} label={title} />
                </div>
                {points.length > 1 && (
                  <ScrubChart
                    data={points}
                    positive
                    tone="neutral"
                    height={56}
                    onScrub={setScrub}
                    label={c("Fear & Greed score, past month", "恐慌与贪婪指数近一个月走势")}
                  />
                )}
              </div>
            ) : !error ? (
              <p className="text-sm text-muted-foreground">
                {c("No observations have been imported yet.", "尚未导入指数数据。")}
              </p>
            ) : null}
          </>
        )}
      </Card>
    </section>
  );
}
