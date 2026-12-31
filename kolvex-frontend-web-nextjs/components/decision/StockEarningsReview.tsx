"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/info-tip";
import { ListRowsSkeleton } from "@/components/ui/content-loading";
import { ListCard, ListLoadMore, ListRow, ListRows } from "@/components/ui/list-card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCachedResource } from "@/hooks/useCachedResource";
import {
  datedEarnings,
  earningsCloseReaction,
  earningsOpinionPairs,
  reportSession,
} from "@/lib/earningsReview";
import { signedPercent } from "@/lib/format";
import { calendarDays } from "@/lib/marketEvents";
import {
  loadOpinionActivity,
  opinionActivityKey,
  opinionVideoUrl,
  type ActivityOpinion,
} from "@/lib/opinionActivity";
import { opinionDay } from "@/lib/opinionDates";
import { getStockHistory, stockHistoryKey } from "@/lib/stockApi";
import type { EarningsData } from "@/lib/stockFundamentals";
import { cn } from "@/lib/utils";
import { useFinancialFormat } from "./StockFinancialData";
import { DirectionBadge, useCopy } from "./shared";

export default function StockEarningsReview({
  symbol,
  data,
  currency,
}: {
  symbol: string;
  data: EarningsData;
  currency: string;
}) {
  const c = useCopy();
  const f = useFinancialFormat();
  const params = useSearchParams();
  const today = opinionDay(new Date().toISOString());
  const reports = datedEarnings(data, today);
  const selection = reports.find(([day]) => day === params.get("earningsReport")) ?? reports[0];
  return (
    <section aria-labelledby="earnings-review" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <h2 id="earnings-review" className="text-xl font-semibold">
            {c("Before and after earnings", "财报前后对照")}
          </h2>
          <InfoTip label={c("Comparison method", "对照口径")}>
            {c(
              "Opinions are from seven calendar days on either side of the report date (ET). The price move runs from the last close before the report to the first close after it: the same day for a pre-market report, the next session for an after-hours one. EPS estimates are the historical estimates supplied by Yahoo Finance.",
              "观点取财报日（美东时间）前后各 7 个自然日。股价对比财报发布前最后一次收盘和发布后第一次收盘：盘前发布看当天，盘后发布看下一个交易日。EPS 预期来自 Yahoo Finance 提供的历史记录。",
            )}
          </InfoTip>
        </div>
        {selection && (
          <Select
            value={selection[0]}
            onValueChange={(day) => {
              const query = new URLSearchParams(window.location.search);
              query.set("tab", "earnings");
              query.set("earningsReport", day);
              window.history.replaceState(null, "", `${window.location.pathname}?${query}`);
            }}
          >
            <SelectTrigger
              className="min-w-40 sm:!w-auto"
              aria-label={c("Earnings release date", "财报发布日期")}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              {reports.map(([day]) => (
                <SelectItem key={day} value={day}>
                  {f.date(day)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
      {selection ? (
        <EarningsRelease
          key={selection[0]}
          day={selection[0]}
          report={selection[1]}
          symbol={symbol}
          today={today}
          currency={currency}
        />
      ) : (
        <ListCard>
          <p className="p-3 text-sm text-muted-foreground">
            {c(
              "No reported EPS with a release date is available.",
              "暂无带明确发布日期的已公布 EPS。",
            )}
          </p>
        </ListCard>
      )}
    </section>
  );
}

function EarningsRelease({
  day,
  report,
  symbol,
  today,
  currency,
}: {
  day: string;
  report: EarningsData["earnings_dates"][number];
  symbol: string;
  today: string;
  currency: string;
}) {
  const c = useCopy();
  const f = useFinancialFormat();
  const [limit, setLimit] = useState(3);
  const [start] = calendarDays(day, -7, 1);
  const [end] = calendarDays(day, 8, 1);
  const [opinionEnd] = calendarDays(day, 7, 1);
  const historyParams = { start, end: end > today ? today : end, interval: "1d" };
  const historyKey = stockHistoryKey(symbol, historyParams);
  const opinionKey = opinionActivityKey(start, opinionEnd > today ? today : opinionEnd, symbol);
  const history = useCachedResource(
    `earnings-review:${historyKey}`,
    (signal) => getStockHistory(symbol, historyParams, signal),
    { ttl: 60_000 },
  );
  const opinions = useCachedResource(
    opinionKey,
    (signal) => loadOpinionActivity(opinionKey, signal),
    { ttl: 60_000 },
  );
  const reaction = earningsCloseReaction(
    history.data ?? [],
    day,
    today,
    reportSession(report.date ?? ""),
  );
  const comparisons = earningsOpinionPairs(opinions.data ?? [], day);
  const sourcesFailed = Boolean(history.error || opinions.error);
  return (
    <ListCard className="space-y-3">
      <dl className="grid grid-cols-2 gap-3 p-2 pb-3 sm:grid-cols-3">
        <div>
          <dt className="text-xs text-muted-foreground">{c("EPS estimate", "EPS 预期")}</dt>
          <dd className="figure mt-1 font-semibold">
            {report.eps_estimate == null
              ? c("Unavailable", "暂无")
              : `${f.number(report.eps_estimate, false)} ${currency}`}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">{c("Reported EPS", "实际 EPS")}</dt>
          <dd className="figure mt-1 font-semibold">
            {f.number(report.reported_eps, false)} {currency}
          </dd>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <dt className="text-xs text-muted-foreground">
            {c("Close-to-close move", "前后收盘涨跌")}
          </dt>
          <dd
            className={cn(
              "figure mt-1 font-semibold",
              reaction &&
                (reaction.percent > 0
                  ? "text-positive"
                  : reaction.percent < 0
                    ? "text-negative"
                    : ""),
            )}
          >
            {reaction
              ? signedPercent(reaction.percent)
              : history.loading
                ? c("Loading…", "加载中…")
                : c("Unavailable", "暂无")}
          </dd>
          {reaction && (
            <dd className="mt-0.5 text-xs text-muted-foreground">
              {f.date(reaction.before.day)} → {f.date(reaction.after.day)}
            </dd>
          )}
        </div>
      </dl>
      {sourcesFailed && (
        <div role="alert" className="flex flex-wrap items-center gap-2 px-2 text-sm text-warning">
          {!!history.error && c("Closing prices could not be refreshed.", "收盘价刷新失败。")}{" "}
          {!!opinions.error && c("Opinions could not be refreshed.", "博主观点刷新失败。")}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              if (history.error) history.refresh();
              if (opinions.error) opinions.refresh();
            }}
          >
            {c("Retry", "重试")}
          </Button>
        </div>
      )}
      {opinions.loading && <ListRowsSkeleton rows={2} />}
      {!opinions.loading && !opinions.error && !comparisons.length && (
        <p className="p-2 text-sm text-muted-foreground">
          {c(
            "No covered creator opinions in the comparison window.",
            "财报前后这段时间暂无已收录的博主观点。",
          )}
        </p>
      )}
      {!!comparisons.length && (
        <ListRows>
          {comparisons.slice(0, limit).map(([creator, pair]) => (
            <ListRow key={creator} className="!block px-2 py-3">
              <h3 className="mb-2 font-semibold">
                {pair.after?.channel_title || pair.before?.channel_title || creator}
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <EarningsOpinion title={c("Before release", "财报前")} opinion={pair.before} />
                <EarningsOpinion title={c("After release", "财报后")} opinion={pair.after} />
              </div>
            </ListRow>
          ))}
        </ListRows>
      )}
      {comparisons.length > limit && (
        <ListLoadMore onClick={() => setLimit((value) => value + 3)}>
          {c("More creators", "查看更多博主")}
        </ListLoadMore>
      )}
    </ListCard>
  );
}

function EarningsOpinion({ title, opinion }: { title: string; opinion?: ActivityOpinion }) {
  const c = useCopy();
  const f = useFinancialFormat();
  const url = opinion && opinionVideoUrl(opinion);
  return (
    <div className="min-w-0 space-y-1">
      <p className="text-xs font-medium text-muted-foreground">{title}</p>
      {opinion ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <DirectionBadge direction={opinion.sentiment} />
            <time dateTime={opinion.opinion_date} className="text-xs text-muted-foreground">
              {f.date(opinion.opinion_date)}
            </time>
          </div>
          {(opinion.thesis || opinion.summary) && (
            <p className="break-words text-sm">{opinion.thesis || opinion.summary}</p>
          )}
          {url && (
            <a
              className="inline-flex min-h-9 items-center text-xs underline"
              href={url}
              target="_blank"
              rel="noreferrer"
            >
              {c("Source video", "原视频")}
            </a>
          )}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">{c("No recorded opinion", "暂无收录观点")}</p>
      )}
    </div>
  );
}
