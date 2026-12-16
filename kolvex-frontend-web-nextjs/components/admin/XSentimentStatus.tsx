"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Loader2, Play } from "lucide-react";
import { AdminRowsSkeleton } from "@/components/admin/AdminSkeletons";
import { fetchRuns, runErrors, startRun } from "@/components/admin/AutomationRunsPanel";
import { useCopy } from "@/components/decision/shared";
import { X_SENTIMENT_HREF } from "@/components/x/XViewTabs";
import { formatPtDate, STANCE_TEXT } from "@/components/xhs/XhsDayView";
import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/info-tip";
import { SettingsGroup, SettingsRow } from "@/components/ui/settings-group";
import { useCachedResource } from "@/hooks/useCachedResource";
import { readFreshXDays, settledXDays } from "@/lib/xSentiment";
import { countsTotal, dominantStance, stanceLabel } from "@/lib/xhsSentiment";
import { cn } from "@/lib/utils";

// Also the range the manual run covers (SENTIMENT_RECENT_DAYS in x-posts/workflow.py).
const DAYS = 7;

/**
 * Which of the last finished days have an X sentiment digest and how each one leaned,
 * with a button that builds the missing ones on the Mac.
 */
export default function XSentimentStatus({ adminId }: { adminId: string }) {
  const c = useCopy();
  const locale = c("en", "zh") as "en" | "zh";
  const { data, loading, error, refresh } = useCachedResource(
    "admin:x-sentiment-days",
    readFreshXDays,
    { ttl: 60_000, maxAge: 30 * 60_000 },
  );
  // Shared with the auto collection panel above, which polls while the X worker is busy.
  const runs = useCachedResource(`admin:automation-runs:${adminId}`, fetchRuns, {
    ttl: 15_000,
    maxAge: 120_000,
  });
  const job = runs.data?.jobs.x;
  const requested = Boolean(job?.sentiment_requested_at);
  // Also true for a build started from the Mac's terminal, when the scheduler stays idle.
  const building = Boolean(
    job?.runs[0]?.status === "running" &&
    job.runs[0].events.some((event) => event.code === "sentiment_backfill"),
  );
  const busy = building || requested || job?.state === "running" || Boolean(job?.run_requested_at);
  const [starting, setStarting] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const number = new Intl.NumberFormat(c("en-US", "zh-CN"));
  const dates = settledXDays(DAYS);
  const missing = data ? dates.filter((date) => !data.some((day) => day.date_pt === date)) : [];

  // Each reported step may have written a day; read again whenever the run record changes.
  const progress = JSON.stringify([job?.state, job?.runs[0]]);
  const lastProgress = useRef<string | null>(null);
  useEffect(() => {
    if (!job) return;
    if (lastProgress.current !== null && lastProgress.current !== progress) {
      setMessage(null);
      refresh();
    }
    lastProgress.current = progress;
  }, [job, progress, refresh]);

  async function build() {
    setStarting(true);
    setMessage(null);
    try {
      await startRun("x-sentiment");
      setMessage({
        text: c("Requested. The Mac starts it within a minute.", "已请求，本机一分钟内启动。"),
        error: false,
      });
      runs.refresh();
    } catch (failure) {
      const detail = (failure as { detail?: string }).detail;
      setMessage({
        text:
          detail && Object.prototype.hasOwnProperty.call(runErrors, detail)
            ? c(...runErrors[detail])
            : c("Could not start. Try again.", "无法启动，请重试。"),
        error: true,
      });
    } finally {
      setStarting(false);
    }
  }

  return (
    <section className="space-y-4" aria-labelledby="x-sentiment-status">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="x-sentiment-status" className="flex items-center gap-1.5 text-xl font-semibold">
          {c("Daily sentiment", "每日情绪")}
          <InfoTip label={c("About daily sentiment", "每日情绪说明")}>
            {c(
              "Built after collection, once every post of the day is analyzed. Only the last 3 finished days are built automatically; use Build missing days for older gaps.",
              "采集后自动生成，需等当天推文全部分析完。只自动生成最近 3 个已结束的日期，更早的缺口点「生成缺失日期」。",
            )}
          </InfoTip>
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {missing.length > 0 && (
            <>
              <InfoTip label={c("About building missing days", "生成缺失日期说明")}>
                {c(
                  "Analyzes queued posts and builds the missing days listed here. Calls the AI model and incurs model costs.",
                  "分析排队中的推文，并生成下面缺失的日期。会调用 AI 模型，产生模型费用。",
                )}
              </InfoTip>
              <Button size="sm" disabled={!job || busy || starting} onClick={() => void build()}>
                {starting || building ? (
                  <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden />
                ) : (
                  <Play className="h-4 w-4" aria-hidden />
                )}
                {building
                  ? c("Building…", "正在生成…")
                  : requested
                    ? c("Requested", "已请求生成")
                    : c("Build missing days", "生成缺失日期")}
              </Button>
            </>
          )}
          <Button asChild variant="outline" size="sm">
            <Link href={X_SENTIMENT_HREF}>
              {c("Open digests", "查看日报")}
              <ArrowUpRight className="h-4 w-4" aria-hidden />
            </Link>
          </Button>
        </div>
      </div>
      {message && (
        <p
          role={message.error ? "alert" : "status"}
          className={cn("text-sm", message.error ? "text-negative" : "text-muted-foreground")}
        >
          {message.text}
        </p>
      )}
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
            {dates.map((date, index) => {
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
