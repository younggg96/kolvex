"use client";

import { useCopy } from "@/components/decision/shared";
import type { YouTubeOpinion, YouTubeOpinionSummary } from "@/lib/youtubeOpinionsApi";
import { ReadingBackButton, ReadingDate, ReadingQuotesIcon } from "./ReadingElements";

export function StockReadingHeader({
  directory,
  ticker,
  companyName,
  chineseName,
  summary,
  reports,
  latest,
}: {
  directory: string;
  ticker: string;
  companyName?: string | null;
  chineseName?: string | null;
  summary?: YouTubeOpinionSummary;
  reports: number;
  latest?: Pick<YouTubeOpinion, "channel_title" | "opinion_date" | "sentiment">;
}) {
  const c = useCopy();
  const name = c(companyName || ticker, chineseName || ticker);
  const total = summary?.total_opinions;
  const groups =
    summary && summary.total_opinions > 0
      ? [
          {
            label: c("Bullish", "看多"),
            count: summary.bullish_count,
            text: "text-positive",
            bar: "bg-positive-fill",
          },
          {
            label: c("Neutral / mixed", "中性及混合"),
            count: summary.neutral_count,
            text: "text-muted-foreground",
            bar: "bg-muted-foreground/50",
          },
          {
            label: c("Bearish", "看空"),
            count: summary.bearish_count,
            text: "text-negative",
            bar: "bg-negative-fill",
          },
        ]
      : [];
  const stance = {
    bullish: c("Bullish", "看多"),
    bearish: c("Bearish", "看空"),
    neutral: c("Neutral", "中性"),
    mixed: c("Mixed", "混合"),
  };
  return (
    <div className="mb-6 grid min-w-0 items-center gap-x-12 gap-y-4 md:grid-cols-2">
      <div className="flex min-w-0 items-center gap-3">
        <ReadingBackButton href={directory} en="Back to stock directory" zh="返回股票目录" />
        <ReadingQuotesIcon ticker={ticker} />
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-baseline gap-x-2 break-words text-[1.75rem] font-bold leading-tight tracking-tight md:text-[2rem]">
            <span className="min-w-0">{name}</span>
            {name.toUpperCase() !== ticker && (
              <span className="text-base font-semibold tracking-normal text-muted-foreground">
                {ticker}
              </span>
            )}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] max-[380px]:text-[12px] max-[380px]:gap-x-2 tabular-nums text-muted-foreground">
            {summary && (
              <span>
                {c(
                  `${summary.total_creators} ${summary.total_creators === 1 ? "creator" : "creators"}`,
                  `${summary.total_creators} 位博主`,
                )}
              </span>
            )}
            {total != null && (
              <a className="hover:text-foreground hover:underline" href="#stock-opinions">
                {c(`${total} ${total === 1 ? "opinion" : "opinions"}`, `${total} 条观点`)}
              </a>
            )}
            <a className="hover:text-foreground hover:underline" href="#reports">
              {c(`${reports} ${reports === 1 ? "report" : "reports"}`, `${reports} 篇研究`)}
            </a>
          </div>
        </div>
      </div>
      {total != null && total > 0 && (
        <section aria-label={c("All recorded opinions", "已收录观点分布")} className="min-w-0">
          <div aria-hidden="true" className="mb-2 flex h-1.5 overflow-hidden rounded-full">
            {groups.map((group) => (
              <span key={group.label} className={group.bar} style={{ flex: group.count }} />
            ))}
          </div>
          <dl className="flex justify-between gap-1 text-[13px] tabular-nums">
            {groups.map((group) => (
              <div key={group.label} className="flex flex-wrap items-baseline gap-x-1">
                <dt className={group.text}>{group.label}</dt>
                <dd className="font-semibold">
                  {group.count}{" "}
                  <span className="font-normal text-muted-foreground">
                    {((100 * group.count) / total).toFixed(0)}%
                  </span>
                </dd>
              </div>
            ))}
          </dl>
          {latest?.channel_title && latest.opinion_date && (
            <a
              href="#stock-opinions"
              className="mt-2 flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
              <span className="shrink-0">{c("Latest", "最新")}</span>
              <span className="truncate text-foreground">{latest.channel_title}</span>
              <span className="shrink-0">
                · {stance[latest.sentiment]} · <ReadingDate value={latest.opinion_date} />
              </span>
            </a>
          )}
        </section>
      )}
    </div>
  );
}
