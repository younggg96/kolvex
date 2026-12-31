"use client";

import { useEffect, useMemo, useState } from "react";
import { useDecisionCommand } from "@/components/decision/CommandLayer";
import { MarketToolbarControls } from "@/components/decision/MarketToolbar";
import { useCopy } from "@/components/decision/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ContentLoading } from "@/components/ui/content-loading";
import { Skeleton } from "@/components/ui/skeleton";
import { useCachedResource } from "@/hooks/useCachedResource";
import {
  dailyCounts,
  fetchMarketContext,
  narrowRallies,
  pointsInRange,
  type ChartRange,
  type IndexKey,
} from "@/lib/marketContext";
import { fetchMarketRiskHistory, fetchMarketRiskLatest } from "@/lib/marketRisk";
import { timingDays, timingPoints, timingReady } from "@/lib/marketTiming";

import { MarketBackdrop } from "./MarketBackdrop";
import { RangeSwitch } from "./RangeSwitch";
import { TermStructure } from "./TermStructure";
import { TimingTimeline } from "./TimingTimeline";

// AAII and put/call history is a year at most, so longer ranges would be mostly blank.
const RANGES = ["1W", "1M", "3M", "6M", "1Y"] as const;
const CACHE = { ttl: 5 * 60_000, maxAge: 30 * 60_000 };

/** Markets tab: backdrop, sentiment gauges and the volatility curve. Each part loads on its own. */
export function SentimentView({ toolbar }: { toolbar: HTMLElement | null }) {
  const c = useCopy();
  const { setContext } = useDecisionCommand();
  const [index, setIndex] = useState<IndexKey>("SPX");
  const [range, setRange] = useState<ChartRange>("1Y");
  // One year is loaded once; the switch only changes how much of it the charts draw.
  const backdrop = useCachedResource(
    "market-risk:context:1Y",
    () => fetchMarketContext("1Y"),
    CACHE,
  );
  const risk = useCachedResource("market-risk:latest", () => fetchMarketRiskLatest(), CACHE);
  const volatility = useCachedResource(
    "market-risk:history:1Y",
    () => fetchMarketRiskHistory("1Y"),
    CACHE,
  );
  const facts = backdrop.data;
  const latest = risk.data;
  const points = useMemo(() => pointsInRange(facts?.points ?? [], range), [facts, range]);
  const rallies = useMemo(() => {
    const first = points[0]?.date ?? "";
    return narrowRallies(facts?.points ?? [], index).filter((day) => day >= first);
  }, [facts, points, index]);
  const curve = useMemo(
    () => volatility.data && pointsInRange(volatility.data.points, range),
    [volatility.data, range],
  );

  const timing = useMemo(() => {
    if (!facts || !volatility.data) return null;
    const days = timingDays(facts.points, volatility.data.points, index);
    return { days, points: timingPoints(days), ready: timingReady(days) };
  }, [facts, volatility.data, index]);

  // The averages on screen, so a question about them is answered with the same figures.
  const breadthAverages = useMemo(() => {
    const of = (counts: ReturnType<typeof dailyCounts>) =>
      counts?.average.map((value) => Math.round(value * 10) / 10);
    return {
      range,
      upDown: of(dailyCounts(points, ["up", "down"])),
      highsLows: of(dailyCounts(points, ["new_highs", "new_lows"])),
    };
  }, [points, range]);

  const summary = JSON.stringify({
    workspace: "Markets / Sentiment",
    indexes: facts?.indexes,
    breadth: facts?.breadth,
    breadthDailyAverages: breadthAverages,
    fearGreed: facts?.fear_greed,
    putCall: facts?.put_call,
    aaii: facts?.aaii,
    timingPoints: timing?.ready ? { index, points: timing.points } : undefined,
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
      <MarketToolbarControls toolbar={toolbar}>
        <RangeSwitch range={range} onRange={setRange} ranges={RANGES} fill />
      </MarketToolbarControls>
      <MarketBackdrop
        context={facts ?? null}
        points={points}
        narrowRallies={rallies}
        error={Boolean(backdrop.error)}
        onRetry={backdrop.refresh}
        index={index}
        onIndex={setIndex}
      />
      <TimingTimeline
        days={timing?.ready ? timing.days : null}
        timingPoints={timing?.points ?? []}
        range={range}
        failed={Boolean(backdrop.error || volatility.error) || timing?.ready === false}
        onRetry={() => {
          backdrop.refresh();
          volatility.refresh();
        }}
        index={index}
        onIndex={setIndex}
      />
      {latest ? (
        <TermStructure
          latest={latest}
          history={curve ?? null}
          error={Boolean(volatility.error)}
          onRetry={volatility.refresh}
        />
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
      </footer>
    </div>
  );
}
