"use client";

import { useEffect, useState } from "react";
import { useDecisionCommand } from "@/components/decision/CommandLayer";
import { useCopy } from "@/components/decision/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ContentLoading } from "@/components/ui/content-loading";
import { Skeleton } from "@/components/ui/skeleton";
import { useCachedResource } from "@/hooks/useCachedResource";
import { fetchMarketContext, type IndexKey } from "@/lib/marketContext";
import { fetchMarketRiskLatest } from "@/lib/marketRisk";

import { MarketBackdrop } from "./MarketBackdrop";
import { TermStructure } from "./TermStructure";
import { useDate } from "./shared";

const CACHE = { ttl: 5 * 60_000, maxAge: 30 * 60_000 };

/** Markets tab: backdrop, sentiment gauges and the volatility curve. Each part loads on its own. */
export function SentimentView() {
  const c = useCopy();
  const date = useDate();
  const { setContext } = useDecisionCommand();
  const [index, setIndex] = useState<IndexKey>("SPX");
  // Only the current facts are shown here, so the shortest range is enough.
  const backdrop = useCachedResource(
    "market-risk:context:1M",
    () => fetchMarketContext("1M"),
    CACHE,
  );
  const risk = useCachedResource("market-risk:latest", () => fetchMarketRiskLatest(), CACHE);
  const facts = backdrop.data;
  const latest = risk.data;

  const summary = JSON.stringify({
    workspace: "Markets / Sentiment",
    indexes: facts?.indexes,
    breadth: facts?.breadth,
    fearGreed: facts?.fear_greed,
    putCall: facts?.put_call,
    aaii: facts?.aaii,
    volatility: latest?.metrics
      .filter((row) => ["vix9d", "vix", "vix3m"].includes(row.metric_key))
      .map((row) => ({ key: row.metric_key, value: row.value, previous: row.previous_value })),
  });
  useEffect(() => {
    setContext(summary);
    return () => setContext("");
  }, [summary, setContext]);

  return (
    <div className="min-w-0 space-y-12 max-md:space-y-10">
      <MarketBackdrop
        context={facts ?? null}
        error={Boolean(backdrop.error)}
        onRetry={backdrop.refresh}
        asOf={latest?.as_of ?? ""}
        index={index}
        onIndex={setIndex}
      />
      {latest ? (
        <TermStructure latest={latest} />
      ) : risk.error ? (
        <Card className="space-y-4 p-6" role="alert">
          <p className="text-sm text-muted-foreground">
            {c("The volatility curve failed to load.", "波动率期限结构加载失败。")}
          </p>
          <Button variant="outline" size="sm" onClick={risk.refresh}>
            {c("Retry", "重试")}
          </Button>
        </Card>
      ) : (
        <ContentLoading label={c("Loading the volatility curve", "正在加载波动率期限结构")}>
          <Skeleton className="h-96 w-full rounded-3xl" />
        </ContentLoading>
      )}
      <footer className="figure flex flex-wrap gap-x-4 text-xs leading-5 text-muted-foreground">
        <span>
          {c(
            "Sources: Yahoo Finance, CNN, Cboe, AAII. Not investment advice.",
            "来源：Yahoo Finance、CNN、Cboe、AAII。不构成投资建议。",
          )}
        </span>
        {latest && (
          <span>
            {c("Data through", "数据截至")} {date(latest.as_of)}
          </span>
        )}
      </footer>
    </div>
  );
}
