"use client";

import { useEffect } from "react";
import { RefreshCw } from "lucide-react";
import {
  Badge,
  fetchRuns,
  RecentRuns,
  RunNowButton,
  scheduleLabel,
  useRunFormat,
  type Copy,
} from "@/components/admin/AutomationRunsPanel";
import { AdminRowsSkeleton } from "@/components/admin/AdminSkeletons";
import { useCopy } from "@/components/decision/shared";
import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/info-tip";
import { useCachedResource } from "@/hooks/useCachedResource";
import { cn } from "@/lib/utils";

/** Mac jobs that crawl in the Aside browser and can be started from their admin tab. */
export type BrowserJob = "x" | "xhs" | "fear-greed";

const POLL_MS = 10_000;

const about: Record<BrowserJob, [string, string]> = {
  x: [
    "This Mac collects the enabled accounts in the Aside browser. Nothing runs while the Mac sleeps or Aside is closed.",
    "本机 Mac 在 Aside 浏览器里采集已开启的账号。电脑休眠或 Aside 未运行时不会执行。",
  ],
  xhs: [
    "This Mac searches RedNote in the Aside browser. Nothing runs while the Mac sleeps or Aside is closed.",
    "本机 Mac 在 Aside 浏览器里搜索小红书。电脑休眠或 Aside 未运行时不会执行。",
  ],
  "fear-greed": [
    "This Mac reads CNN's Fear & Greed data in the Aside browser and saves it. Nothing runs while the Mac sleeps or Aside is closed.",
    "本机 Mac 在 Aside 浏览器里读取 CNN 恐慌与贪婪数据并保存。电脑休眠或 Aside 未运行时不会执行。",
  ],
};

function Pill({ tone, children }: { tone: "ok" | "bad" | "muted"; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "rounded-full px-2.5 py-1 text-xs font-medium",
        tone === "ok" && "bg-positive/10 text-positive",
        tone === "bad" && "bg-negative/10 text-negative",
        tone === "muted" && "bg-muted text-muted-foreground",
      )}
    >
      {children}
    </span>
  );
}

function ReporterPill({
  reportedAt,
  stale,
  c,
}: {
  reportedAt?: string | null;
  stale?: boolean;
  c: Copy;
}) {
  const { time } = useRunFormat(c);
  if (!reportedAt) return <Pill tone="bad">{c("Mac offline", "本机离线")}</Pill>;
  return stale ? (
    <Pill tone="bad">
      {c(`Mac offline · last seen ${time(reportedAt)}`, `本机离线 · 最后在线 ${time(reportedAt)}`)}
    </Pill>
  ) : (
    <Pill tone="ok">{c("Mac online", "本机在线")}</Pill>
  );
}

/**
 * Scheduled collection for one Aside browser job: status, run now and recent runs.
 * Shares the automation summary cache with the overview's job list.
 */
export default function AutomationJobPanel({
  adminId,
  job: id,
  active = true,
}: {
  adminId: string;
  job: BrowserJob;
  /** False while the tab is hidden, so a mounted but hidden tab does not poll. */
  active?: boolean;
}) {
  const c = useCopy();
  const { time } = useRunFormat(c);
  const { data, loading, refreshing, error, refresh } = useCachedResource(
    `admin:automation-runs:${adminId}`,
    fetchRuns,
    { ttl: 15_000, maxAge: 120_000, enabled: active },
  );
  const job = data?.jobs[id];
  const busy = Boolean(
    job && (job.state === "running" || job.run_requested_at || job.sentiment_requested_at),
  );

  useEffect(() => {
    if (!active || !busy) return;
    const timer = window.setInterval(refresh, POLL_MS);
    return () => window.clearInterval(timer);
  }, [active, busy, refresh]);

  const headingId = `automation-job-${id}`;
  const schedule = job && scheduleLabel(job.schedule, c);
  return (
    <section className="space-y-4" aria-labelledby={headingId}>
      <h2 id={headingId} className="flex items-center gap-1.5 text-xl font-semibold">
        {c("Auto collection", "自动采集")}
        <InfoTip label={c("About auto collection", "自动采集说明")}>{c(...about[id])}</InfoTip>
      </h2>

      {job && (
        <div className="flex flex-wrap gap-2">
          {schedule && (
            <Pill tone="muted">
              {schedule}
              {job.schedule?.next_run_at &&
                c(
                  ` · next ${time(job.schedule.next_run_at)}`,
                  ` · 下次 ${time(job.schedule.next_run_at)}`,
                )}
            </Pill>
          )}
          <ReporterPill reportedAt={job.reported_at} stale={job.stale} c={c} />
          {job.state !== "idle" && <Badge status={job.state} c={c} />}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {job ? (
          <RunNowButton id={id} job={job} c={c} onStarted={refresh} prominent />
        ) : (
          !loading && <Button disabled>{c("Run now", "立即运行")}</Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          aria-label={c("Refresh status", "刷新状态")}
          onClick={refresh}
          disabled={loading || refreshing}
        >
          <RefreshCw
            className={cn("h-4 w-4", refreshing && "motion-safe:animate-spin")}
            aria-hidden
          />
        </Button>
      </div>

      {!!error && (
        <p role="alert" className="rounded-3xl bg-negative/10 px-4 py-3 text-sm text-foreground">
          {data
            ? c(
                "Refresh failed. Showing the last loaded results.",
                "刷新失败，正在显示上次读取的记录。",
              )
            : c("Could not load automation records.", "无法读取自动任务记录。")}
        </p>
      )}

      {loading ? (
        <AdminRowsSkeleton
          label={c("Loading runs", "正在读取运行记录")}
          rows={2}
          actions={0}
          lines={2}
        />
      ) : (
        job && (
          <div className="rounded-2xl border border-border bg-card px-2 py-2">
            <RecentRuns job={job} c={c} />
          </div>
        )
      )}
    </section>
  );
}
