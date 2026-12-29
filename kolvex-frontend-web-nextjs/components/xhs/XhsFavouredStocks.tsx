"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Change, useCopy } from "@/components/decision/shared";
import { Button } from "@/components/ui/button";
import { ListRowsSkeleton, PendingValue } from "@/components/ui/content-loading";
import { InfoTip } from "@/components/ui/info-tip";
import { ListCard, ListEmptyState } from "@/components/ui/list-card";
import StockBadge from "@/components/ui/stock-badge";
import { useCachedResource } from "@/hooks/useCachedResource";
import { useMarketQuotes } from "@/hooks/useMarketQuotes";
import { useTranslation } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { readXhsStocks, xhsStocksPath, type XhsStock } from "@/lib/xhsStocks";
import { SourceLink, formatPtDate } from "./XhsDayView";

function StockRow({
  stock,
  change,
  pending,
}: {
  stock: XhsStock;
  change: number | null | undefined;
  pending: boolean;
}) {
  const c = useCopy();
  const { locale } = useTranslation();
  const lang = locale === "zh" ? "zh" : "en";
  const [open, setOpen] = useState(false);
  const panelId = `xhs-stock-${stock.ticker}`;

  return (
    <li className="border-b border-border py-2 last:border-b-0">
      <div className="flex min-w-0 items-center gap-3">
        <span className="w-5 shrink-0 text-center text-xs tabular-nums text-muted-foreground">
          {stock.rank}
        </span>
        <span className="min-w-[7rem] shrink-0">
          <StockBadge symbol={stock.ticker} />
        </span>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={c(`${stock.ticker}: show posts`, `${stock.ticker}：查看出处帖子`)}
          onClick={() => setOpen((value) => !value)}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/25"
        >
          <span className="flex min-w-0 flex-1 flex-wrap gap-x-2 tabular-nums">
            <span className="whitespace-nowrap font-medium text-positive">
              {c(`${stock.bullish} bullish`, `${stock.bullish} 人看多`)}
            </span>
            <span className="whitespace-nowrap text-muted-foreground">
              {c(`${stock.bearish} bearish`, `${stock.bearish} 人看空`)}
            </span>
          </span>
          {pending ? (
            <PendingValue className="h-4 w-14" />
          ) : (
            <span className="shrink-0 text-right">
              <span className="block text-xs text-muted-foreground">{c("Day move", "日涨跌")}</span>
              <Change value={change} />
            </span>
          )}
          <ChevronDown
            className={cn(
              "h-4 w-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none",
              open && "rotate-180",
            )}
            aria-hidden
          />
        </button>
      </div>
      <ul id={panelId} hidden={!open} className="mt-1 pl-8" aria-label={c("Sources", "出处")}>
        {stock.sources.map((source) => (
          <SourceLink
            key={source.note_id}
            platform="xhs"
            source={{
              ...source,
              published_at: null,
              published_raw: formatPtDate(source.published_on, lang, false),
              comments: null,
            }}
          />
        ))}
      </ul>
    </li>
  );
}

/** Top stocks by how many distinct authors were bullish, in the week up to the selected day. */
export default function XhsFavouredStocks({ date }: { date: string }) {
  const c = useCopy();
  const { locale } = useTranslation();
  const lang = locale === "zh" ? "zh" : "en";
  const { data, error, refreshing, refresh } = useCachedResource(
    xhsStocksPath(date),
    readXhsStocks(date),
    { ttl: 60_000, maxAge: 10 * 60_000, timeout: 20_000 },
  );
  const stocks = data?.stocks ?? [];
  const { quotes, loading } = useMarketQuotes(
    stocks.map((stock) => stock.ticker),
    stocks.length > 0,
    0,
    60_000,
  );

  return (
    <section aria-labelledby="xhs-stocks-title" className="space-y-3">
      <h2 id="xhs-stocks-title" className="text-lg font-semibold">
        {c("Most favoured stocks", "看好的股票")}
        <span className="ml-2 text-sm font-normal text-muted-foreground">
          {c("7 days", "近 7 天")}
        </span>
        <InfoTip label={c("How stocks are ranked", "排名口径")} className="ml-1">
          {data && (
            <p>
              {c(
                `${data.posts} posts naming a stock, ${formatPtDate(data.from, lang, false)} – ${formatPtDate(data.to, lang, false)} (Beijing time).`,
                `${formatPtDate(data.from, lang, false)}至${formatPtDate(data.to, lang, false)}（北京时间）点名个股的 ${data.posts} 条帖子。`,
              )}
            </p>
          )}
          <p className="mt-1">
            {c(
              "Ranked by bullish minus bearish authors. Each author counts once per stock, and a stock needs at least 2 bullish authors. AI labels the posts and can be wrong; this is a sample, not all of Xiaohongshu.",
              "按看多人数减看空人数排序。每位作者对同一只股票只算一次，至少 2 人看多才上榜。多空由 AI 判断，可能有误；样本不代表小红书全部内容。",
            )}
          </p>
        </InfoTip>
      </h2>
      <ListCard>
        {data ? (
          stocks.length ? (
            <ol aria-label={c("Most favoured stocks", "看好的股票")}>
              {stocks.map((stock) => (
                <StockRow
                  key={stock.ticker}
                  stock={stock}
                  change={quotes[stock.ticker]?.changePercent}
                  pending={loading && !quotes[stock.ticker]}
                />
              ))}
            </ol>
          ) : (
            <ListEmptyState
              title={c(
                "No stock had 2 or more bullish authors in these 7 days.",
                "这 7 天没有 2 人以上共同看多的股票。",
              )}
            />
          )
        ) : error ? (
          <ListEmptyState
            alert
            title={c("Could not load the stock ranking.", "暂时无法加载股票排行。")}
            action={
              <Button variant="outline" size="sm" onClick={refresh} disabled={refreshing}>
                {c("Retry", "重试")}
              </Button>
            }
          />
        ) : (
          <ListRowsSkeleton label={c("Loading the stock ranking", "正在加载股票排行")} rows={3} />
        )}
      </ListCard>
    </section>
  );
}
