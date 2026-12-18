"use client";
import { useState } from "react";
import { useCachedResource } from "@/hooks/useCachedResource";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { useCopy } from "@/components/decision/shared";
import { signedPercent } from "@/lib/format";
import { comparisonPairs, excerpt } from "@/lib/researchDiscovery";
import { seriesPath, type Equity } from "@/lib/publicEquity";
import type { RedditStock } from "@/lib/redditOpinions";
import type { TradingAnalysis } from "@/lib/tradingAnalysisApi";
import { publicResearchPath } from "@/lib/publicRoutes";
import { ReadingDate } from "./ReadingElements";

function Line({ points, label }: { points: Equity["series"]; label: string }) {
  const path = seriesPath(points);
  if (!path) return <span>—</span>;
  return (
    <figure>
      <svg
        viewBox="0 0 400 90"
        role="img"
        aria-label={label}
        className="w-full h-24 text-foreground"
        preserveAspectRatio="none"
      >
        <path
          d={path}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          vectorEffect="non-scaling-stroke"
          strokeLinejoin="round"
        />
      </svg>
      <figcaption className="flex justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {points[0].day} · {points[0].value ?? "—"}
        </span>
        <span>
          {points.at(-1)?.day} · {points.at(-1)?.value ?? "—"}
        </span>
      </figcaption>
    </figure>
  );
}

export function NextEarnings({ data }: { data: Equity }) {
  const c = useCopy();
  const scheduled = data.next_event;
  const label = scheduled ? c("Calendar", "已列入日历") : c("Estimated", "预计");
  const day = scheduled?.event_date ?? data.next_estimate;
  return (
    <span>
      {c("Next earnings", "下次财报")} ·{" "}
      {day ? (
        <>
          {day} ({label})
        </>
      ) : (
        "—"
      )}
    </span>
  );
}

export function EquityOverview({
  ticker,
  data,
  reddit,
  heat,
  report,
}: {
  ticker: string;
  data: Equity | null;
  reddit?: RedditStock;
  heat?: { recent: number; previous: number };
  report?: TradingAnalysis;
}) {
  const c = useCopy();
  const multiple = (n?: number | null) => (n == null ? "—" : n.toFixed(2) + "×");
  const activity = (v?: number | null, old?: number | null) =>
    v == null ? "—" : v + " / " + (old ?? "—");
  const balance = (v: Equity["youtube"]) =>
    !v?.total
      ? "—"
      : [v.bullish, v.bearish].map((n) => ((100 * n) / v.total).toFixed(0) + "%").join(" / ");
  const pairs = comparisonPairs.filter((p) => p.split("-vs-").includes(ticker));
  return (
    <section className="mb-10 space-y-6" aria-label={c("Stock overview", "个股概览")}>
      {data ? (
        <div className="grid gap-x-12 gap-y-6 md:grid-cols-2">
          <div>
            <div className="flex items-baseline flex-wrap gap-3 tabular-nums">
              <strong className="text-3xl">{data.price?.toFixed(2) ?? "—"}</strong>
              <span>{data.currency}</span>
              <span
                className={
                  (data.daily ?? 0) < 0
                    ? "text-negative"
                    : (data.daily ?? 0) > 0
                      ? "text-positive"
                      : ""
                }
              >
                {signedPercent(data.daily)}
              </span>
            </div>
            <p className="mb-3 mt-1 text-xs text-muted-foreground">
              {c("Regular close", "常规收盘")} · {data.as_of} · Yahoo Finance
            </p>
            <Line points={data.series} label={c("Last 63 sessions", "近 63 个交易日收盘价")} />
            <div className="my-4 flex flex-wrap gap-x-6 gap-y-2 text-sm tabular-nums">
              {[
                ["PE", multiple(data.pe)],
                ["PEG", multiple(data.peg)],
                ["PS", multiple(data.ps)],
              ].map(([k, v]) => (
                <span key={k}>
                  {k} <strong>{v}</strong>
                </span>
              ))}
            </div>
            {data.pe_status !== "unsupported" && (
              <HistoricalPE data={data} ticker={ticker} key={ticker} />
            )}
          </div>
          <div className="space-y-3 text-sm">
            <h2 className="font-semibold text-base">
              {c("Discussion and positioning", "讨论热度与博主立场")}
            </h2>
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>{c("Source", "来源")}</span>
              <span>{c("Current / previous", "本期 / 上期")}</span>
            </div>
            {[
              [
                c("YouTube calls · 7d", "YouTube 观点 · 7 天"),
                activity(heat?.recent, heat?.previous),
              ],
              [c("X posts · 7d", "X 帖子 · 7 天"), activity(data.x?.posts, data.x?.previous)],
              [
                c("Reddit mentions · 24h", "Reddit 提及 · 24 小时"),
                activity(reddit?.mentions, reddit?.previousMentions),
              ],
            ].map(([k, v]) => (
              <div className="flex justify-between gap-3" key={k}>
                <span>{k}</span>
                <strong className="tabular-nums">{v}</strong>
              </div>
            ))}
            <p className="pt-1">
              {c("Bullish / bearish creators · 7d", "近 7 天看多 / 看空博主")}{" "}
              <strong>{balance(data.youtube)}</strong>
            </p>
            <p className="text-xs leading-5 text-muted-foreground">
              {c("Previous 7 days", "前 7 天")} {balance(data.previous)} ·{" "}
              {c(
                "Latest stance per creator, including neutral in the total. Dash means unavailable or unranked.",
                "每人取最新观点，分母含中性。— 表示缺数据或未上榜。",
              )}
            </p>
            <Link href={"/earnings/" + ticker} className="inline-block font-medium hover:underline">
              <NextEarnings data={data} /> →
            </Link>
          </div>
        </div>
      ) : (
        <p>{c("Market snapshot unavailable.", "行情暂时无法加载。")}</p>
      )}
      {report && (
        <Link
          className="block rounded-2xl bg-muted/50 px-4 py-3 text-sm leading-6"
          href={publicResearchPath(report.id)}
        >
          <strong>
            {c("Latest AI research", "最新 AI 研究")} ·{" "}
            <ReadingDate value={report.published_at || report.trade_date} /> →
          </strong>
          <span className="line-clamp-2 break-words text-muted-foreground">
            {excerpt(c(report.excerpt ?? "", report.excerpt_zh || report.excerpt || ""))}
          </span>
        </Link>
      )}
      <div className="flex flex-wrap gap-x-6 gap-y-3 text-sm text-primary font-semibold">
        <Link href={"/earnings/" + ticker}>{c("Earnings history", "历次财报")}</Link>
        <Link href="/valuation">{c("Free valuation calculator", "免费估值计算器")}</Link>
        {pairs.map((p) => (
          <Link key={p} href={"/compare/" + p}>
            {p.replace("-vs-", " vs ")}
          </Link>
        ))}
        <Link href="/creators/rankings">{c("Creator rankings", "博主排行")}</Link>
      </div>
    </section>
  );
}

function HistoricalPE({ data, ticker }: { data: Equity; ticker: string }) {
  const c = useCopy();
  const [opened, setOpened] = useState(false);
  const lookup = useCachedResource<Pick<Equity, "pe_status" | "pe_series">>(
    "public-pe:" + ticker,
    async (signal) => {
      const response = await fetch("/api/public-pe/" + encodeURIComponent(ticker), { signal });
      if (!response.ok) throw new Error("P/E history unavailable");
      return response.json();
    },
    { enabled: opened && data.pe_status === "building", ttl: 3000 },
  );
  const snapshot = lookup.data ?? data;
  return (
    <details onToggle={(e) => setOpened(e.currentTarget.open)}>
      <summary className="cursor-pointer text-sm">
        {c("Historical P/E · SEC filings", "历史市盈率 · SEC 申报口径")}
      </summary>
      {snapshot.pe_series.filter((p) => p.value != null).length > 1 ? (
        <Line points={snapshot.pe_series} label={c("Historical P/E", "历史市盈率")} />
      ) : (
        <div className="flex items-center gap-3 pt-2">
          <span className="text-xs text-muted-foreground">
            {!lookup.error && snapshot.pe_status === "building"
              ? c("Preparing P/E history", "历史市盈率准备中")
              : c("P/E history unavailable", "暂无历史市盈率")}
          </span>
          {data.pe_status === "building" && (
            <Button size="sm" variant="ghost" disabled={lookup.refreshing} onClick={lookup.refresh}>
              {c("Check again", "重新查询")}
            </Button>
          )}
        </div>
      )}
    </details>
  );
}
