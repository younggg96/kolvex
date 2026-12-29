"use client";

import { useState } from "react";
import { ArrowUpRight, ChevronDown, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import CompanyLogo from "@/components/ui/company-logo";
import { ContentLoading } from "@/components/ui/content-loading";
import {
  ListCard,
  ListEmptyState,
  ListLoadMore,
  ListRows,
  ListToolbar,
  listFeedStaticRowClass,
} from "@/components/ui/list-card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCachedResource } from "@/hooks/useCachedResource";
import { useVisiblePolling } from "@/hooks/useVisiblePolling";
import { getPolymarketTech, type TechPredictionMarket } from "@/lib/polymarketTech";
import { useCopy } from "./shared";
import { MarketInfoButton, MarketRefreshButton } from "./MarketToolbar";

const MARKET_BATCH_SIZE = 10;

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
  const percent = new Intl.NumberFormat(locale, {
    style: "percent",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return (
    <li className={listFeedStaticRowClass}>
      <div className="grid items-center gap-x-5 gap-y-2 lg:grid-cols-[minmax(0,1fr)_minmax(10rem,0.36fr)_12rem]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            {market.symbols.map((symbol) => (
              <div key={symbol} className="flex items-center gap-1.5 font-semibold">
                <div aria-hidden="true">
                  <CompanyLogo symbol={symbol} customSize={24} />
                </div>
                {symbol}
              </div>
            ))}
            {(delayed || market.status === "stale") && (
              <span className="rounded-full bg-warning/10 px-2 py-0.5 text-warning">
                {c("Stale data", "数据已过期")}
              </span>
            )}
          </div>
          <a
            href={market.source_url}
            target="_blank"
            rel="noreferrer"
            className="group/link flex min-h-[44px] items-center gap-2 rounded-lg text-sm font-semibold leading-snug focus-visible:outline-2 focus-visible:outline-primary"
          >
            <span className="group-hover/link:underline">{market.question}</span>
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
          </a>
        </div>
        <dl
          aria-label={c("Implied probabilities", "隐含概率")}
          className="grid min-w-0 grid-cols-2 gap-1.5"
        >
          {market.outcomes.map((outcome) => (
            <div
              key={outcome.label}
              className="min-w-0 rounded-xl bg-foreground/[0.06] px-2.5 py-1.5"
            >
              <dt className="text-xs leading-tight text-muted-on-tint">
                {outcome.label === "Yes"
                  ? c("Yes", "是")
                  : outcome.label === "No"
                    ? c("No", "否")
                    : outcome.label}
              </dt>
              <dd className="figure mt-0.5 text-base font-semibold leading-tight">
                {outcome.probability === null
                  ? c("Unavailable", "暂无概率")
                  : percent.format(outcome.probability / 100)}
              </dd>
            </div>
          ))}
        </dl>
        <dl className="figure flex flex-wrap gap-x-4 gap-y-1 text-xs leading-5 lg:flex-col lg:gap-y-0.5">
          <div>
            <dt className="mr-1 inline text-muted-foreground">{c("24h volume", "24小时成交量")}</dt>
            <dd className="inline font-medium">USD {money}</dd>
          </div>
          {market.ends_at && (
            <div>
              <dt className="mr-1 inline text-muted-foreground">{c("Ends", "截止")}</dt>
              <dd className="inline">
                <time className="whitespace-nowrap" dateTime={market.ends_at}>
                  {date(market.ends_at)} ET
                </time>
              </dd>
            </div>
          )}
        </dl>
      </div>
      <details className="group/source text-xs text-muted-foreground">
        <summary className="inline-flex min-h-[44px] cursor-pointer list-none items-center gap-1.5 rounded-lg hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
          <ChevronDown className="h-3.5 w-3.5 group-open/source:rotate-180" aria-hidden />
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
  const [open, setOpen] = useState(true);
  const [count, setCount] = useState(MARKET_BATCH_SIZE);
  const [symbol, setSymbol] = useState("all");
  const resource = useCachedResource("/api/market/polymarket-tech", getPolymarketTech, {
    enabled: open,
    ttl: 60_000,
    timeout: 60_000,
  });
  useVisiblePolling(resource.refresh, 60_000, open);
  const data = resource.data;
  const markets = data?.markets ?? [];
  const visibleMarkets =
    symbol === "all" ? markets : markets.filter((market) => market.symbols.includes(symbol));
  const delayed = !!resource.error || data?.status === "stale";
  const partial = data?.status === "partial";
  const failed = !!resource.error || data?.status === "unavailable" || data?.status === "stale";
  return (
    <details
      className="group/markets mt-4"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-3 py-2 hover:bg-foreground/[0.06] focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
        <span className="text-sm font-semibold">
          {c("Tech stock prediction markets", "科技股预测事件")}
          <span className="ml-2 text-xs font-normal text-muted-foreground">Polymarket</span>
        </span>
        <ChevronDown
          aria-hidden
          className="h-4 w-4 shrink-0 text-muted-foreground group-open/markets:rotate-180"
        />
      </summary>
      {open && (
        <ListCard className="mt-2">
          <ListToolbar className="mb-2 border-b border-border pb-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              {data?.tracked_symbols.length && markets.length ? (
                <Select
                  value={symbol}
                  onValueChange={(value) => {
                    setSymbol(value);
                    setCount(MARKET_BATCH_SIZE);
                  }}
                >
                  <SelectTrigger
                    className="min-h-[44px] !w-32 shrink-0"
                    aria-label={c("Filter by stock", "按股票筛选")}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{c("All stocks", "全部股票")}</SelectItem>
                    {data.tracked_symbols.map((ticker) => (
                      <SelectItem key={ticker} value={ticker}>
                        {ticker}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}
              <p className="text-xs text-muted-foreground">
                {c("By 24h volume", "按24小时成交量排序")}
              </p>
            </div>
            <div className="ml-auto flex items-center gap-1.5">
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
              <MarketRefreshButton refreshing={resource.refreshing} onClick={resource.refresh} />
            </div>
          </ListToolbar>
          {(delayed || partial) && markets.length > 0 && (
            <p
              role="status"
              className="mb-2 rounded-xl bg-warning/10 px-3 py-2 text-xs leading-5 text-warning"
            >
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
          ) : visibleMarkets.length ? (
            <>
              <ListRows>
                {visibleMarkets.slice(0, count).map((market) => (
                  <PredictionRow key={market.id} market={market} delayed={delayed} />
                ))}
              </ListRows>
              {visibleMarkets.length > count && (
                <ListLoadMore onClick={() => setCount((value) => value + MARKET_BATCH_SIZE)}>
                  {c("Load more", "加载更多")}
                </ListLoadMore>
              )}
            </>
          ) : markets.length ? (
            <ListEmptyState
              title={c(
                `No active events for ${symbol} in the current snapshot.`,
                `当前快照没有 ${symbol} 的进行中事件。`,
              )}
              action={
                <Button variant="outline" size="sm" onClick={() => setSymbol("all")}>
                  {c("Show all stocks", "查看全部股票")}
                </Button>
              }
            />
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
