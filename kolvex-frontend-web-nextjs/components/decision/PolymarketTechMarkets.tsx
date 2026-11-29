"use client";

import { useState } from "react";
import { ArrowUpRight, ChevronDown, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ContentLoading } from "@/components/ui/content-loading";
import {
  ListCard,
  ListEmptyState,
  ListLoadMore,
  ListRows,
  listFeedStaticRowClass,
} from "@/components/ui/list-card";
import { useCachedResource } from "@/hooks/useCachedResource";
import { useVisiblePolling } from "@/hooks/useVisiblePolling";
import { getPolymarketTech, type TechPredictionMarket } from "@/lib/polymarketTech";
import { useCopy } from "./shared";
import { MarketInfoButton } from "./MarketToolbar";

function PredictionRow({ market, delayed }: { market: TechPredictionMarket; delayed: boolean }) {
  const c = useCopy();
  const locale = c("en-US", "zh-CN");
  const money =
    market.volume_24h_usd === null
      ? "—"
      : new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(market.volume_24h_usd);
  const date = (value: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "America/New_York",
    }).format(new Date(value));
  return (
    <li className={listFeedStaticRowClass}>
      <p className="figure mb-1 text-xs text-muted-foreground">
        {market.symbols.join(" · ")}
        {(delayed || market.status === "stale") && <span> · {c("Stale data", "数据已过期")}</span>}
      </p>
      <a
        href={market.source_url}
        target="_blank"
        rel="noreferrer"
        className="inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-medium leading-6 hover:underline focus-visible:outline-2 focus-visible:outline-primary"
      >
        <span>{market.question}</span>
        <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
      </a>
      <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-2 text-sm">
        {market.outcomes.map((outcome) => (
          <div key={outcome.label} className="flex items-baseline gap-2">
            <dt className="text-xs text-muted-foreground">
              {outcome.label === "Yes"
                ? c("Yes", "是")
                : outcome.label === "No"
                  ? c("No", "否")
                  : outcome.label}
            </dt>
            <dd className="figure font-semibold">
              {outcome.probability === null
                ? c("Unavailable", "暂无概率")
                : new Intl.NumberFormat(locale, {
                    style: "percent",
                    minimumFractionDigits: 1,
                    maximumFractionDigits: 1,
                  }).format(outcome.probability / 100)}
            </dd>
          </div>
        ))}
      </dl>
      <p className="figure mt-2 text-xs leading-5 text-muted-foreground">
        {c("24h volume", "24小时成交量")} · USD {money}
        {market.ends_at && (
          <>
            {" "}
            · {c("Ends", "截止")} {date(market.ends_at)} ET
          </>
        )}
      </p>
      <details className="mt-1 text-xs text-muted-foreground">
        <summary className="min-h-11 cursor-pointer py-2 focus-visible:underline">
          {c("Source details", "来源详情")}
        </summary>
        <p className="pb-2 leading-5">
          {market.event_title}
          <br />
          {c("Provider record updated: ", "来源记录更新：")}
          {market.source_updated_at ? `${date(market.source_updated_at)} ET` : c("Unknown", "未知")}
        </p>
      </details>
    </li>
  );
}

export default function PolymarketTechMarkets() {
  const c = useCopy();
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(10);
  const resource = useCachedResource("/api/market/polymarket-tech", getPolymarketTech, {
    enabled: open,
    ttl: 60_000,
    timeout: 60_000,
  });
  useVisiblePolling(resource.refresh, 60_000, open);
  const data = resource.data;
  const markets = data?.markets ?? [];
  const delayed = !!resource.error || data?.status === "stale";
  const partial = data?.status === "partial";
  const failed = !!resource.error || data?.status === "unavailable" || data?.status === "stale";
  return (
    <details className="mt-4" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-1 py-2 focus-visible:underline [&::-webkit-details-marker]:hidden">
        <span className="text-sm font-semibold">
          {c("Tech stock prediction markets", "科技股预测事件")}
          <span className="ml-2 text-xs font-normal text-muted-foreground">Polymarket</span>
        </span>
        <ChevronDown
          aria-hidden
          className={`h-3.5 w-3.5 shrink-0 text-muted-foreground ${open ? "rotate-180" : ""}`}
        />
      </summary>
      {open && (
        <ListCard>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <p>{c("By 24h volume", "按24小时成交量排序")}</p>
            <div className="flex items-center gap-2">
              <MarketInfoButton label={c("About prediction markets", "预测事件说明")} wide>
                <p>
                  {c(
                    "Market prices imply event probabilities, not investment returns or company forecasts. Original questions are shown in their source language.",
                    "市场价格反映事件的隐含概率，不代表投资收益或公司预测。问题保留来源原文。",
                  )}
                </p>
                <p>
                  {c("Coverage: ", "覆盖股票：")}
                  {data?.tracked_symbols.join(" · ")}
                </p>
                <p>
                  {c(
                    "A bounded search sample, up to 50 markets. Not all Polymarket events are covered.",
                    "有限搜索样本，最多展示50个市场，不代表 Polymarket 全部事件。",
                  )}
                </p>
              </MarketInfoButton>
              <Button
                variant="ghost"
                size="sm"
                onClick={resource.refresh}
                disabled={resource.refreshing}
              >
                {resource.refreshing ? c("Refreshing…", "刷新中…") : c("Refresh", "刷新")}
              </Button>
            </div>
          </div>
          {(delayed || partial) && markets.length > 0 && (
            <p role="status" className="mb-2 text-xs leading-5 text-muted-foreground">
              {delayed
                ? c("Data is stale. Check the source times.", "数据已过期，请核对来源时间。")
                : c(
                    `Some sources failed: ${data?.failed_symbols.join(", ")}. Retained rows are labelled stale.`,
                    `部分数据源失败：${data?.failed_symbols.join("、")}。保留的旧条目已标注过期。`,
                  )}
            </p>
          )}
          {resource.loading ? (
            <ContentLoading
              label={c("Loading prediction markets", "正在获取预测事件")}
              className="min-h-32 justify-center"
            >
              <span className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                {c("Loading prediction markets", "正在获取预测事件")}
              </span>
            </ContentLoading>
          ) : markets.length ? (
            <>
              <ListRows>
                {markets.slice(0, count).map((market) => (
                  <PredictionRow key={market.id} market={market} delayed={delayed} />
                ))}
              </ListRows>
              {markets.length > count && (
                <ListLoadMore onClick={() => setCount((value) => value + 10)}>
                  {c("Load more", "加载更多")}
                </ListLoadMore>
              )}
            </>
          ) : (
            <ListEmptyState
              title={
                failed || partial
                  ? c(
                      "Prediction markets are unavailable. Try refreshing.",
                      "预测事件暂不可用，请重试刷新。",
                    )
                  : data?.status === "pending"
                    ? c("The first snapshot is being collected.", "正在准备首份预测事件数据。")
                    : c(
                        "No matching active events found in this search.",
                        "本次搜索没有找到匹配的进行中事件。",
                      )
              }
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={resource.refresh}
                  disabled={resource.refreshing}
                >
                  {c("Retry", "重试")}
                </Button>
              }
              alert={failed}
            />
          )}
          {data?.fetched_at && (
            <p className="figure mt-3 border-t border-border/60 pt-3 text-xs leading-5 text-muted-foreground">
              Polymarket · {c("Collected: ", "采集时间：")}
              {new Intl.DateTimeFormat(c("en-US", "zh-CN"), {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone: "America/New_York",
              }).format(new Date(data.fetched_at))}{" "}
              ET
            </p>
          )}
        </ListCard>
      )}
    </details>
  );
}
