"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/info-tip";
import { Skeleton } from "@/components/ui/skeleton";
import CreatorAvatar from "@/components/youtube/CreatorAvatar";
import { useCachedResource } from "@/hooks/useCachedResource";
import { youtubeStockHref } from "@/lib/briefCreatorViews";
import type { HeatmapIndustry } from "@/lib/marketHeatmap";
import { formatOpinionDate } from "@/lib/opinionDates";
import type { ThemeOpinionStock, ThemeOpinionView } from "@/lib/themeOpinions";
import { youtubeVideoHref } from "@/lib/topicTrending";
import { cn } from "@/lib/utils";
import { getThemeOpinions } from "@/lib/youtubeOpinionsApi";
import { DirectionBadge, useCopy } from "./shared";

function View({ view }: { view: ThemeOpinionView }) {
  const c = useCopy();
  const name = view.channel_title || view.channel_id;
  return (
    <li className="flex gap-3 py-2">
      <CreatorAvatar
        name={name}
        avatarUrl={view.channel_avatar_url}
        size="sm"
        className="mt-0.5 shrink-0"
      />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{name}</span>
          <DirectionBadge direction={view.sentiment} className="text-xs" />
          <time dateTime={view.video_published_at} className="tabular-nums">
            {formatOpinionDate(view.video_published_at, c("en-US", "zh-CN"))}
          </time>
          {view.video_id && (
            <a
              href={youtubeVideoHref(view.video_id)}
              target="_blank"
              rel="noreferrer"
              className="py-1 hover:text-foreground hover:underline"
            >
              {c("Watch video", "看原视频")}
            </a>
          )}
        </p>
        {view.summary && (
          <p className="mt-0.5 max-w-3xl text-sm leading-6">
            <span lang="zh">{view.summary}</span>
            {c(" (Chinese original)", "")}
          </p>
        )}
      </div>
    </li>
  );
}

function Stock({ stock, name }: { stock: ThemeOpinionStock; name?: string }) {
  const c = useCopy();
  const [open, setOpen] = useState(false);
  const { bullish, bearish, neutral } = stock.distribution;
  const counts = [
    bullish > 0 && c(`${bullish} bullish`, `看多 ${bullish}`),
    bearish > 0 && c(`${bearish} bearish`, `看空 ${bearish}`),
    neutral > 0 && c(`${neutral} neutral`, `中性 ${neutral}`),
  ].filter(Boolean);
  const listId = `theme-opinions-${stock.ticker}`;
  return (
    <li className="min-w-0 border-t border-border py-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
        <h4 className="min-w-0">
          <Link href={youtubeStockHref(stock.ticker)} className="font-semibold hover:underline">
            {stock.ticker}
            {name && <span className="ml-2 font-normal text-muted-foreground">{name}</span>}
          </Link>
        </h4>
        <span className="tabular-nums">
          {c(
            `${stock.creators} creator${stock.creators === 1 ? "" : "s"}`,
            `${stock.creators} 位博主`,
          )}
        </span>
        <span className="text-xs tabular-nums text-muted-foreground">{counts.join(" · ")}</span>
      </div>
      <ul id={listId} className={cn("mt-1 grid gap-x-10", open && "lg:grid-cols-2")}>
        {(open ? stock.views : stock.views.slice(0, 1)).map((view) => (
          <View key={view.id} view={view} />
        ))}
      </ul>
      {stock.views.length > 1 && (
        <Button
          variant="text"
          className="ml-10 mt-1 gap-1 text-xs text-muted-foreground"
          aria-expanded={open}
          aria-controls={listId}
          aria-label={
            open
              ? c(`Show only the latest view on ${stock.ticker}`, `收起 ${stock.ticker} 的观点`)
              : c(
                  `Show all ${stock.creators} creators on ${stock.ticker}`,
                  `查看 ${stock.ticker} 的全部 ${stock.creators} 位博主`,
                )
          }
          onClick={() => setOpen((value) => !value)}
        >
          {open
            ? c("Show latest only", "收起")
            : c(`Show all ${stock.creators} creators`, `查看全部 ${stock.creators} 位博主`)}
          <ChevronDown
            className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")}
            aria-hidden
          />
        </Button>
      )}
    </li>
  );
}

/** What creators said about the opened theme's stocks; see docs/market-heatmap.md. */
export default function ThemeOpinions({ theme }: { theme: HeatmapIndustry }) {
  const c = useCopy();
  const { data, loading, refresh } = useCachedResource(
    `/api/youtube-opinions/themes/${theme.key}`,
    (signal) => getThemeOpinions(theme.key, signal),
    { ttl: 60_000 },
  );
  const names = new Map(theme.stocks.map((stock) => [stock.symbol, stock.name]));
  return (
    <section className="mt-8" aria-labelledby="theme-opinions-heading" aria-busy={loading}>
      <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3
          id="theme-opinions-heading"
          className="inline-flex items-center gap-1 text-lg font-semibold"
        >
          {c("Creator views", "博主观点")}
          <InfoTip label={c("How creator views are counted", "博主观点统计说明")}>
            {c(
              "YouTube videos published in the last 30 days. For each stock, every creator counts once with their newest view, and mixed counts as neutral. Stocks no creator discussed are not listed.",
              "统计近 30 天发布的 YouTube 视频。每只股票每位博主只算一票，取最新一条观点；分歧计入中性。没有博主谈过的股票不列出。",
            )}
          </InfoTip>
        </h3>
        {data && data.stocks.length > 0 && (
          <p className="text-xs tabular-nums text-muted-foreground">
            {c(
              `Last 30 days · ${data.creators} creator${data.creators === 1 ? "" : "s"} · ${data.stocks.length} of ${theme.stocks.length} stocks`,
              `近 30 天 · ${data.creators} 位博主 · 谈到 ${data.stocks.length} / ${theme.stocks.length} 只`,
            )}
          </p>
        )}
      </div>
      {data ? (
        data.stocks.length ? (
          <ul>
            {data.stocks.map((stock) => (
              <Stock key={stock.ticker} stock={stock} name={names.get(stock.ticker)} />
            ))}
          </ul>
        ) : (
          <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <p>
              {c(
                "No creator discussed this theme's stocks in the last 30 days.",
                "近 30 天没有博主谈过这个主题的股票。",
              )}
            </p>
            <Button asChild size="sm" variant="outline">
              <Link href="/dashboard/youtube-opinions">
                {c("View all creator views", "看全部博主观点")}
              </Link>
            </Button>
          </div>
        )
      ) : loading ? (
        <div className="space-y-3">
          <span className="sr-only">{c("Loading creator views", "正在加载博主观点")}</span>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16 w-full rounded-lg" aria-hidden="true" />
          ))}
        </div>
      ) : (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
          <p>{c("Creator views unavailable.", "暂时无法加载博主观点。")}</p>
          <Button size="sm" variant="outline" onClick={refresh}>
            {c("Retry", "重试")}
          </Button>
        </div>
      )}
    </section>
  );
}
