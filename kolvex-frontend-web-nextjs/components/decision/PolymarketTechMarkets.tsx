"use client";

import { useState } from "react";
import { ArrowUpRight, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import CompanyLogo from "@/components/ui/company-logo";
import { ContentLoading } from "@/components/ui/content-loading";
import {
  ListEmptyState,
  ListLoadMore,
  ListRows,
  listFeedStaticRowClass,
} from "@/components/ui/list-card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useCachedResource } from "@/hooks/useCachedResource";
import { useVisiblePolling } from "@/hooks/useVisiblePolling";
import { getPolymarketTech, yesLikelihood, type TechPredictionMarket } from "@/lib/polymarketTech";
import MarketOddsPanel, { OddsTile } from "./MarketOddsPanel";
import { useCopy } from "./shared";

const MARKET_BATCH_SIZE = 10;

/** Two-way odds as one split bar, with a plain-language reading for Yes/No questions. */
function OutcomeOdds({ outcomes }: { outcomes: TechPredictionMarket["outcomes"] }) {
  const c = useCopy();
  const percent = new Intl.NumberFormat(c("en-US", "zh-CN"), {
    style: "percent",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const name = (label: string) =>
    label === "Yes" ? c("Yes", "是") : label === "No" ? c("No", "否") : label;
  const heading = c("Implied probabilities", "隐含概率");
  const [first, second] = outcomes;

  // Missing prices cannot be drawn to scale, so they stay as labelled values.
  if (outcomes.length !== 2 || first.probability === null || second.probability === null)
    return (
      <dl aria-label={heading} className="grid min-w-0 grid-cols-2 gap-1.5">
        {outcomes.map((outcome) => (
          <OddsTile
            key={outcome.label}
            label={name(outcome.label)}
            value={
              outcome.probability === null
                ? c("Unavailable", "暂无概率")
                : percent.format(outcome.probability / 100)
            }
          />
        ))}
      </dl>
    );

  const yes = outcomes.find((outcome) => outcome.label === "Yes")?.probability;
  const likelihood = yes == null ? null : yesLikelihood(yes);
  const leading = Math.max(first.probability, second.probability);
  const reading =
    likelihood &&
    {
      "very-unlikely": c("Very unlikely", "几乎不会发生"),
      unlikely: c("Unlikely", "不太可能"),
      even: c("Could go either way", "难分胜负"),
      likely: c("Likely", "较有可能"),
      "very-likely": c("Very likely", "几乎会发生"),
    }[likelihood];

  return (
    <div className="min-w-0">
      {reading && (
        <p className="mb-1.5 text-xs text-muted-foreground">
          {c("Market view: ", "市场认为：")}
          <span className="font-semibold text-foreground">{reading}</span>
        </p>
      )}
      <div className="flex h-2.5 gap-0.5" aria-hidden>
        {outcomes.map((outcome, index) =>
          outcome.probability ? (
            <span
              key={outcome.label}
              className={`min-w-1 rounded-full ${index === 0 ? "bg-[rgb(var(--primary))]" : "bg-foreground/25"}`}
              style={{ flex: `${outcome.probability} 1 0%` }}
            />
          ) : null,
        )}
      </div>
      <dl aria-label={heading} className="mt-1.5 flex items-start justify-between gap-3">
        {outcomes.map((outcome, index) => {
          const Icon = outcome.label === "Yes" ? Check : outcome.label === "No" ? X : null;
          return (
            <div
              key={outcome.label}
              className={`flex min-w-0 flex-wrap items-center gap-x-1.5 ${index === 1 ? "justify-end text-right" : ""}`}
            >
              <dt className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${index === 0 ? "bg-[rgb(var(--primary)/0.18)] text-primary" : "bg-foreground/10 text-foreground"}`}
                  aria-hidden
                >
                  {Icon && <Icon className="h-3 w-3" strokeWidth={3} />}
                </span>
                {name(outcome.label)}
              </dt>
              <dd
                className={`figure text-base font-semibold leading-tight ${outcome.probability === leading ? "" : "text-muted-foreground"}`}
              >
                {percent.format((outcome.probability ?? 0) / 100)}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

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
      <div className="grid items-center gap-x-5 gap-y-2 lg:grid-cols-[minmax(0,1fr)_minmax(14rem,0.45fr)_12rem]">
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
              <span className="text-warning">{c("Stale data", "数据已过期")}</span>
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
        <OutcomeOdds outcomes={market.outcomes} />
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
    </li>
  );
}

export default function PolymarketTechMarkets({ toolbar }: { toolbar: HTMLElement | null }) {
  const c = useCopy();
  const [count, setCount] = useState(MARKET_BATCH_SIZE);
  const [symbol, setSymbol] = useState("all");
  const resource = useCachedResource("/api/market/polymarket-tech", getPolymarketTech, {
    ttl: 60_000,
    timeout: 60_000,
  });
  useVisiblePolling(resource.refresh, 60_000);
  const data = resource.data;
  const markets = data?.markets ?? [];
  const visibleMarkets =
    symbol === "all" ? markets : markets.filter((market) => market.symbols.includes(symbol));
  const delayed = !!resource.error || data?.status === "stale";
  const partial = data?.status === "partial";
  const failed = !!resource.error || data?.status === "unavailable" || data?.status === "stale";
  return (
    <MarketOddsPanel
      toolbar={toolbar}
      title={c("Prediction markets", "市场预测")}
      summary={c("Tech stock events by 24h volume", "科技股事件，按24小时成交量排序")}
      controls={
        data?.tracked_symbols.length && markets.length ? (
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
        ) : null
      }
      info={
        <>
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
        </>
      }
      notice={
        !markets.length
          ? null
          : delayed
            ? c("Data is stale. Check the collection time.", "数据已过期，请核对采集时间。")
            : partial
              ? c(
                  `Some sources failed: ${data?.failed_symbols.join(", ")}. Retained rows are labelled stale.`,
                  `部分数据源失败：${data?.failed_symbols.join("、")}。保留的旧条目已标注过期。`,
                )
              : null
      }
      refreshing={resource.refreshing}
      onRefresh={resource.refresh}
      source={{
        name: "Polymarket",
        href: "https://polymarket.com",
        time: data?.fetched_at
          ? `${c("Collected: ", "采集时间：")}${new Intl.DateTimeFormat(c("en-US", "zh-CN"), {
              dateStyle: "medium",
              timeStyle: "short",
              timeZone: "America/New_York",
            }).format(new Date(data.fetched_at))} ET`
          : null,
      }}
    >
      {resource.loading ? (
        <ContentLoading label={c("Loading prediction markets", "正在获取预测事件")}>
          <div className="space-y-3">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-24 w-full rounded-xl" />
            ))}
          </div>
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
    </MarketOddsPanel>
  );
}
