"use client";
import Link from "next/link";
import { useState } from "react";
import { Share2 } from "lucide-react";
import CompanyLogo from "@/components/ui/company-logo";
import { DecisionBadge } from "@/components/trading-analysis/badges";
import { useTranslation } from "@/lib/i18n";
import { useCopy } from "@/components/decision/shared";
import { chineseName } from "@/lib/publicDiscovery";
import { excerpt } from "@/lib/researchDiscovery";
import { publicStockPath } from "@/lib/publicRoutes";
import { recordGrowth } from "@/lib/growth";
import type { TradingAnalysis } from "@/lib/tradingAnalysisApi";

export function ReportCard({
  report: r,
  href,
  latest,
  displayDate,
}: {
  report: TradingAnalysis;
  href: string;
  latest?: boolean;
  displayDate?: string;
}) {
  const c = useCopy();
  const { t } = useTranslation();
  const [message, setMessage] = useState("");
  const text = excerpt(c(r.excerpt ?? "", r.excerpt_zh || r.excerpt || ""));
  const title = c(r.ticker + " stock research", (chineseName(r.ticker) ?? r.ticker) + "股票研究");
  async function share() {
    const url = new URL(href, location.origin);
    url.searchParams.set("utm_source", "share");
    try {
      if (navigator.share) {
        await navigator.share({ title, url: url.href });
        setMessage(c("Shared", "已分享"));
      } else {
        await navigator.clipboard.writeText(url.href);
        setMessage(c("Link copied", "链接已复制"));
      }
      recordGrowth("share");
    } catch (error) {
      if ((error as Error).name !== "AbortError") setMessage(c("Could not share", "分享失败"));
    }
  }
  return (
    <article className="flex h-full min-w-0 flex-col rounded-3xl border border-foreground/10 bg-card-glass p-5 transition-colors hover:border-foreground/25">
      <Link href={href} className="block flex-1">
        <div className="flex items-center gap-3">
          <CompanyLogo symbol={r.ticker} size="md" />
          <h3 className="min-w-0 flex-1 truncate text-lg font-semibold">{r.ticker}</h3>
          {latest && <span className="text-xs text-muted-foreground">{c("Latest", "最新")}</span>}
          <DecisionBadge decision={r.final_decision} t={t} />
        </div>
        <p className="mt-4 text-sm font-semibold">{title}</p>
        <p className="mt-1 line-clamp-3 break-words text-sm leading-6 text-muted-foreground">
          {text ||
            c("Read the full report and its supporting evidence.", "查看研究全文及分析依据。")}
        </p>
        <div className="mt-4 flex flex-wrap gap-2 text-xs text-muted-foreground">
          <time dateTime={r.published_at || r.trade_date}>
            {r.published_at && c("Published ", "发布于 ")}
            {displayDate}
          </time>
          <span className="capitalize">{r.llm_provider}</span>
          <span className="truncate">{r.author?.full_name || r.author?.username}</span>
        </div>
      </Link>
      <div className="mt-3 flex items-center gap-3 text-xs">
        <Link href={href} className="py-2 font-medium text-positive hover:underline">
          {c("Read report", "阅读全文")} →
        </Link>
        <Link href={c("/en", "") + publicStockPath(r.ticker) + "#reports"} className="py-2 hover:underline">
          {c("History", "历史研究")}
        </Link>
        <button
          className="ml-auto inline-flex min-h-10 min-w-10 items-center justify-center gap-1 rounded-full hover:bg-muted"
          onClick={share}
          aria-label={c("Share report", "分享报告")}
        >
          <Share2 size={16} />
          <span role="status">{message}</span>
        </button>
      </div>
    </article>
  );
}
