"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { AdminRowsSkeleton } from "@/components/admin/AdminSkeletons";
import { useCopy } from "@/components/decision/shared";
import { X_SENTIMENT_HREF } from "@/components/x/XViewTabs";
import { formatPtDate, STANCE_TEXT } from "@/components/xhs/XhsDayView";
import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/info-tip";
import { SettingsGroup, SettingsRow } from "@/components/ui/settings-group";
import { useCachedResource } from "@/hooks/useCachedResource";
import { readXDays, settledXDays, X_DAYS_PATH } from "@/lib/xSentiment";
import { countsTotal, dominantStance, stanceLabel } from "@/lib/xhsSentiment";
import { cn } from "@/lib/utils";

const DAYS = 7;

/** Which of the last finished days have an X sentiment digest, and how each one leaned. */
export default function XSentimentStatus() {
  const c = useCopy();
  const locale = c("en", "zh") as "en" | "zh";
  const { data, loading, error, refresh } = useCachedResource(X_DAYS_PATH, readXDays, {
    ttl: 5 * 60_000,
    maxAge: 30 * 60_000,
  });
  const number = new Intl.NumberFormat(c("en-US", "zh-CN"));

  return (
    <section className="space-y-4" aria-labelledby="x-sentiment-status">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="x-sentiment-status" className="flex items-center gap-1.5 text-xl font-semibold">
          {c("Daily sentiment", "每日情绪")}
          <InfoTip label={c("About daily sentiment", "每日情绪说明")}>
            {c(
              "Built after collection, once every post of the day is analyzed. Only the last 3 finished days are built automatically; older gaps need a manual backfill on the Mac.",
              "采集后自动生成，需等当天推文全部分析完。只自动生成最近 3 个已结束的日期，更早的缺口要在本机手动补。",
            )}
          </InfoTip>
        </h2>
        <Button asChild variant="outline" size="sm">
          <Link href={X_SENTIMENT_HREF}>
            {c("Open digests", "查看日报")}
            <ArrowUpRight className="h-4 w-4" aria-hidden />
          </Link>
        </Button>
      </div>
      {!!error && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-3xl bg-negative/10 px-4 py-3 text-sm text-foreground"
        >
          {data
            ? c(
                "Refresh failed. Showing the last loaded results.",
                "刷新失败，正在显示上次读取的记录。",
              )
            : c("Could not load daily sentiment.", "无法读取每日情绪。")}
          <Button variant="outline" size="sm" onClick={refresh}>
            {c("Retry", "重试")}
          </Button>
        </div>
      )}
      {loading && !data ? (
        <AdminRowsSkeleton
          label={c("Loading daily sentiment", "正在读取每日情绪")}
          rows={3}
          actions={0}
        />
      ) : (
        data && (
          <SettingsGroup>
            {settledXDays(DAYS).map((date, index) => {
              const counts = data.find((day) => day.date_pt === date)?.sentiment.all;
              const stance = counts && dominantStance(counts);
              return (
                <SettingsRow key={date} label={formatPtDate(date, locale)}>
                  {counts ? (
                    <span className="flex flex-wrap justify-end gap-x-2 text-sm">
                      <span className={cn("font-medium", stance && STANCE_TEXT[stance])}>
                        {stance ? stanceLabel(stance, locale) : c("No single lead", "无单一多数")}
                      </span>
                      <span className="tabular-nums">
                        {c(
                          `${number.format(countsTotal(counts))} posts`,
                          `${number.format(countsTotal(counts))} 条推文`,
                        )}
                      </span>
                    </span>
                  ) : (
                    // The newest day is normally written by the first run after it settles.
                    <span className={cn("text-sm", index > 0 && "text-negative")}>
                      {index > 0 ? c("Not built", "未生成") : c("Not built yet", "尚未生成")}
                    </span>
                  )}
                </SettingsRow>
              );
            })}
          </SettingsGroup>
        )
      )}
    </section>
  );
}
