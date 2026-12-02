"use client";

import { useState } from "react";
import { Activity, ArrowUpRight, ChevronDown, Loader2, Play, RefreshCw } from "lucide-react";
import { useCopy } from "@/components/decision/shared";
import { Button } from "@/components/ui/button";
import { ContentLoading } from "@/components/ui/content-loading";
import { InfoTip } from "@/components/ui/info-tip";
import { ListCard, ListEmptyState } from "@/components/ui/list-card";
import { Skeleton } from "@/components/ui/skeleton";
import { useCachedResource } from "@/hooks/useCachedResource";
import { cn } from "@/lib/utils";

const jobs = [
  ["x", "X collection", "X 内容采集"],
  ["xhs", "RedNote digest", "小红书日报"],
  ["person-updates", "Updates", "动态"],
  ["youtube", "YouTube import", "YouTube 自动导入"],
  ["fear-greed", "Fear & Greed sync", "恐慌与贪婪同步"],
  ["options", "Options activity", "期权异动"],
] as const;

const labels = {
  idle: ["Scheduled", "已排程"],
  running: ["Running", "运行中"],
  disabled: ["Disabled", "已停用"],
  not_loaded: ["Not loaded", "调度未加载"],
  unknown: ["Scheduler unknown", "调度状态未知"],
  external: ["External scheduler", "外部调度"],
  waiting: ["Awaiting reports", "等待上报"],
  offline: ["Worker offline", "采集端离线"],
  online: ["Worker online", "采集端在线"],
  unavailable: ["Unavailable", "暂不可用"],
  stale: ["Reports delayed", "上报已中断"],
  complete: ["Complete", "完成"],
  partial: ["Partial", "部分完成"],
  failed: ["Failed", "失败"],
  skipped: ["Skipped", "跳过"],
  test: ["Test run", "试跑"],
  queued: ["Queued", "排队中"],
} as const;

type Status = keyof typeof labels;
type Copy = ReturnType<typeof useCopy>;
type Run = {
  id: string;
  status: Status;
  started_at?: string | null;
  finished_at?: string | null;
  events: { code: string; count?: number | null; subject?: string | null }[];
};
type Job = {
  state: Status;
  stale?: boolean;
  run_requested_at?: string | null;
  reported_at?: string | null;
  exit_code?: number | null;
  schedule?: {
    interval_minutes?: number | null;
    times?: string[];
    timezone?: string | null;
    next_run_at?: string | null;
  };
  runs: Run[];
};
type Summary = { jobs: Record<(typeof jobs)[number][0], Job> };

const eventLabels: Record<string, [string, string]> = {
  preparing: ["Preparing collection", "准备采集"],
  collecting: ["Collecting posts", "采集帖子"],
  summarizing: ["Generating digest", "生成日报"],
  analyzing: ["Analyzing posts", "分析帖子"],
  sentiment_backfill: ["Manual daily sentiment backfill", "手动补生成每日情绪"],
  sentiment_days_written: ["Digests written", "已写入日报"],
  sentiment_days_todo: ["Days to build", "需生成天数"],
  sentiment_days_total: ["Days in range", "区间天数"],
  queued_for_analysis: ["Older posts queued for analysis", "补排队分析的旧帖"],
  imported: ["Imported", "已导入"],
  posts_collected: ["Posts collected", "采集帖数"],
  deep_reads: ["Posts read in full", "深读帖数"],
  topics: ["Topics generated", "生成话题"],
  analyzed: ["Posts analyzed", "分析帖数"],
  days_synced: ["Days synced", "同步天数"],
  relevant_posts: ["Relevant posts", "纳入日报的帖子"],
  pre: ["Pre-market", "盘前"],
  intraday: ["Intraday", "盘中"],
  post: ["After close", "盘后"],
  market_closed: ["Market closed", "市场休市"],
  symbols_scanned: ["Symbols scanned", "扫描标的"],
  symbol_failures: ["Symbols without data", "未取得数据的标的"],
  discover: ["Finding untracked videos", "查找未追踪视频"],
  transcribe: ["Fetching transcripts", "获取字幕"],
  analyze: ["Analyzing transcripts", "分析字幕"],
  video_failures: ["Failed videos", "失败视频"],
  error: ["Worker reported an error", "任务报告出错"],
  analysis_error: ["Post analysis failed", "帖子分析失败"],
  media_error: ["Media archiving failed", "媒体归档失败"],
  profiles_error: ["Profile sync failed", "博主资料同步失败"],
  before_run_hour: ["Outside the collection window", "已错过采集时段"],
  done_today: ["Already completed today", "今日已完成"],
  stopped_today: ["Stopped for today", "今日已停止"],
  attempts_exhausted: ["Daily attempt limit reached", "已达今日尝试上限"],
  manual_exists: ["A manual import already exists", "已有手动导入"],
  blocked: ["Site blocked collection", "站点阻止采集"],
  captcha: ["CAPTCHA required", "出现验证码"],
  security_check: ["Security check required", "需要安全验证"],
  login_required: ["Sign-in required", "需要登录"],
  login_page: ["Sign-in page detected", "遇到登录页"],
  login_wall: ["Sign-in wall detected", "遇到登录限制"],
  not_signed_in: ["Browser session signed out", "浏览器未登录"],
  login_incomplete: ["Sign-in incomplete", "登录未完成"],
  empty: ["No posts collected", "未采到帖子"],
  browser_unavailable: ["Browser unavailable", "浏览器不可用"],
  browser_busy: ["Browser in use", "浏览器正在被其他任务使用"],
  daemon_not_running: ["Chrome connection service is down", "Chrome 连接进程未运行"],
  no_raw_output: ["Collector produced no output", "采集器未生成结果"],
  interrupted: ["Collection interrupted", "采集中断"],
  collection_interrupted: ["Collection interrupted", "采集中断"],
  rate_limited: ["Rate limited", "站点限流"],
  daily_chrome_unavailable: ["Chrome connection unavailable", "Chrome 连接不可用"],
  aside_unavailable: ["Aside browser unavailable", "Aside 浏览器不可用"],
  browser_error: ["Browser error", "浏览器操作失败"],
  limit: ["Run limit reached before checkpoint", "达到本轮采集上限，未到检查点"],
  profile_unavailable: ["Profile unavailable", "博主主页不可用"],
  checkpoint_missing: ["Checkpoint not reached", "未找到上轮检查点"],
  sort_latest_unavailable: ["Searches missing latest sort", "未能按最新排序的搜索数"],
  no_cards: ["Searches with no results", "未采到帖子的搜索数"],
};

async function fetchRuns(signal: AbortSignal): Promise<Summary> {
  const response = await fetch("/api/admin/automation-runs", { signal, cache: "no-store" });
  if (!response.ok) {
    throw Object.assign(new Error("automation_runs_request_failed"), { status: response.status });
  }
  return response.json();
}

function Badge({ status, c }: { status: Status; c: Copy }) {
  const [english, chinese] = labels[status];
  return (
    <span
      className={cn(
        "shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground",
        ["idle", "online", "complete"].includes(status) && "bg-positive/10 text-positive",
        ["running", "queued"].includes(status) && "bg-primary/10 text-primary",
        ["failed", "partial", "offline", "unavailable", "stale", "not_loaded"].includes(status) &&
          "bg-negative/10 text-negative",
      )}
    >
      {c(english, chinese)}
    </span>
  );
}

function scheduleLabel(schedule: Job["schedule"], c: Copy) {
  if (schedule?.times?.length) {
    const zone =
      schedule.timezone === "America/Los_Angeles"
        ? "PT"
        : schedule.timezone === "America/New_York"
          ? "ET"
          : schedule.timezone;
    return [schedule.times.join(" · "), zone].filter(Boolean).join(" ");
  }
  const minutes = schedule?.interval_minutes;
  if (!minutes) return;
  return minutes % 60 === 0
    ? c(`Every ${minutes / 60} hr`, `每 ${minutes / 60} 小时`)
    : c(`Every ${minutes} min`, `每 ${minutes} 分钟`);
}

// Why a day got no X sentiment digest; reported as skip_<reason> with a day count.
const skipLabels: Record<string, [string, string]> = {
  analysis_pending: ["posts still being analyzed", "帖子仍在分析"],
  analysis_missing: ["posts without analysis", "有帖子缺少分析"],
  no_related_posts: ["no stock-related posts", "没有股票相关帖子"],
  deepseek_unavailable: ["DeepSeek unreachable", "无法连接 DeepSeek"],
  invalid_model_response: ["invalid model response", "模型返回无效"],
  incomplete_classification: ["incomplete classification", "情绪标注不完整"],
  no_traceable_topics: ["no traceable topics", "没有可溯源的话题"],
  validation_failed: ["digest failed validation", "日报未通过校验"],
};

function eventLabel(code: string, c: Copy): string {
  if (Object.prototype.hasOwnProperty.call(eventLabels, code)) return c(...eventLabels[code]);
  const skip = /^skip_(.+)$/.exec(code)?.[1];
  if (skip) {
    const reason = Object.prototype.hasOwnProperty.call(skipLabels, skip)
      ? c(...skipLabels[skip])
      : eventLabel(skip, c);
    return c(`Days skipped: ${reason}`, `跳过天数：${reason}`);
  }
  const http = /^model_http_(\d{3})$/.exec(code)?.[1];
  return http
    ? c(`DeepSeek request failed (HTTP ${http})`, `DeepSeek 请求失败（HTTP ${http}）`)
    : c("Worker reported an error", "任务报告出错");
}

type JobId = (typeof jobs)[number][0];

/** Jobs that can be started from here; 动态 runs on an external scheduler. */
const runnable = new Set<string>(["x", "xhs", "fear-greed", "youtube", "options"]);
/** Jobs whose run calls a paid model. */
const usesModel = new Set<string>(["x", "xhs", "youtube", "options"]);

const runErrors: Record<string, [string, string]> = {
  reporter_offline: [
    "The Mac reporter is offline, so this Mac job cannot be started.",
    "本机上报器离线，无法启动这台 Mac 上的任务。",
  ],
  run_in_progress: ["This job is already running.", "这个任务正在运行。"],
  run_requested: [
    "Already requested. The Mac starts it within a minute.",
    "已请求运行，本机一分钟内会启动。",
  ],
  worker_not_configured: [
    "The YouTube worker token is not configured.",
    "后端没有配置 YouTube worker 凭证。",
  ],
  options_data_not_configured: ["Options data is not configured.", "后端没有配置期权数据源。"],
};

async function startRun(job: string): Promise<void> {
  const response = await fetch(`/api/admin/automation-runs/${job}/run`, { method: "POST" });
  if (response.ok) return;
  const data = await response.json().catch(() => ({}));
  throw Object.assign(new Error("automation_run_failed"), {
    detail: typeof data?.detail === "string" ? data.detail : undefined,
  });
}

function RunNowButton({
  id,
  job,
  c,
  onStarted,
}: {
  id: JobId;
  job: Job;
  c: Copy;
  onStarted: () => void;
}) {
  const [starting, setStarting] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const requested = Boolean(job.run_requested_at);
  const machine = id === "x" || id === "xhs" || id === "fear-greed";

  const run = async () => {
    setStarting(true);
    setMessage(null);
    try {
      await startRun(id);
      setMessage({
        text: machine
          ? c("Requested. The Mac starts it within a minute.", "已请求，本机一分钟内启动。")
          : c("Started.", "已开始运行。"),
        error: false,
      });
      onStarted();
    } catch (error) {
      const detail = (error as { detail?: string }).detail;
      setMessage({
        text:
          detail && Object.prototype.hasOwnProperty.call(runErrors, detail)
            ? c(...runErrors[detail])
            : c("Could not start the job. Try again.", "无法启动任务，请重试。"),
        error: true,
      });
    } finally {
      setStarting(false);
    }
  };

  return (
    <span className="flex flex-wrap items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        disabled={starting || requested || job.state === "running"}
        onClick={() => void run()}
      >
        {starting ? (
          <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden />
        ) : (
          <Play className="h-4 w-4" aria-hidden />
        )}
        {requested ? c("Requested", "已请求运行") : c("Run now", "立即运行")}
      </Button>
      {(usesModel.has(id) || id === "xhs") && (
        <InfoTip label={c("About running now", "立即运行说明")}>
          {[
            usesModel.has(id) &&
              c(
                "Running now calls the AI model and incurs model costs.",
                "立即运行会调用 AI 模型分析，产生模型费用。",
              ),
            id === "xhs" &&
              c(
                "The digest only runs after 21:00 PT and once per day; earlier requests are skipped.",
                "日报只在太平洋时间 21:00 后生成、每天一次，之前请求会被跳过。",
              ),
          ]
            .filter(Boolean)
            .join(" ")}
        </InfoTip>
      )}
      {message && (
        <span
          role={message.error ? "alert" : "status"}
          className={cn("text-xs", message.error ? "text-negative" : "text-muted-foreground")}
        >
          {message.text}
        </span>
      )}
    </span>
  );
}

const disclosureClass =
  "min-h-11 cursor-pointer list-none rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden";

export default function AutomationRunsPanel({
  adminId,
  onOpen,
}: {
  adminId: string;
  /** Opens the admin section that manages this job (settings, manual run, imports). */
  onOpen?: (job: JobId) => void;
}) {
  const c = useCopy();
  const { data, loading, refreshing, error, refresh } = useCachedResource(
    `admin:automation-runs:${adminId}`,
    fetchRuns,
    { ttl: 15_000, maxAge: 120_000 },
  );
  const format = new Intl.DateTimeFormat(c("en-US", "zh-CN"), {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "America/Los_Angeles",
  });
  const time = (iso: string) => `${format.format(new Date(iso))} PT`;
  const count = new Intl.NumberFormat(c("en-US", "zh-CN"));

  return (
    <section aria-label={c("Scheduled jobs", "自动任务")} className="space-y-3">
      <header className="flex items-center justify-end gap-3">
        <Button variant="outline" size="sm" onClick={refresh} disabled={loading || refreshing}>
          <RefreshCw
            className={cn("h-4 w-4", refreshing && "motion-safe:animate-spin")}
            aria-hidden
          />
          {c("Refresh", "刷新")}
        </Button>
      </header>
      <ListCard>
        {loading && (
          <ContentLoading label={c("Loading jobs", "正在加载自动任务")}>
            <div className="divide-y divide-border">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="flex items-center gap-3 p-3">
                  <Skeleton className="h-4 w-4 shrink-0 rounded-full" />
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <Skeleton className="h-4 w-1/2 rounded-md" />
                    <Skeleton className="h-3 w-1/3 rounded-md" />
                  </div>
                  <Skeleton className="h-6 w-16 shrink-0 rounded-full" />
                </div>
              ))}
            </div>
          </ContentLoading>
        )}
        {!!error && (
          <ListEmptyState
            alert
            title={
              data
                ? c(
                    "Refresh failed. Showing the last loaded results.",
                    "刷新失败，正在显示上次读取的记录。",
                  )
                : c("Could not load automation records.", "无法读取自动任务记录。")
            }
          />
        )}
        {data && (
          <ul className="divide-y divide-border">
            {jobs.map(([id, en, zh]) => {
              const job = data.jobs[id];
              const latest = job.runs[0];
              const lastTime = latest?.finished_at ?? latest?.started_at;
              return (
                <li key={id} className="py-1">
                  <details className="group/job">
                    <summary
                      className={cn(disclosureClass, "flex items-center gap-3 px-2 py-3 sm:px-3")}
                    >
                      <Activity
                        className="hidden h-4 w-4 shrink-0 text-muted-foreground sm:block"
                        aria-hidden
                      />
                      <span className="min-w-0 flex-1 space-y-1">
                        <span className="block text-sm font-semibold">{c(en, zh)}</span>
                        <span className="block break-words text-xs text-muted-foreground">
                          {scheduleLabel(job.schedule, c) ??
                            c("Schedule unavailable", "暂无调度信息")}
                          {lastTime && (
                            <>
                              {" · "}
                              <span className="inline-block whitespace-nowrap">
                                {time(lastTime)}
                              </span>
                            </>
                          )}
                        </span>
                      </span>
                      <span className="flex flex-wrap justify-end gap-1">
                        <Badge status={job.stale ? "stale" : job.state} c={c} />
                        {latest && latest.status !== job.state && (
                          <Badge status={latest.status} c={c} />
                        )}
                      </span>
                      <ChevronDown
                        className="h-4 w-4 shrink-0 text-muted-foreground group-open/job:rotate-180"
                        aria-hidden
                      />
                    </summary>

                    <div className="space-y-2 pb-3 pl-2 pr-2 sm:pl-10">
                      {runnable.has(id) && (
                        <RunNowButton id={id} job={job} c={c} onStarted={refresh} />
                      )}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        {job.reported_at && (
                          <span>
                            {c("Last report", "最近上报")} · {time(job.reported_at)}
                          </span>
                        )}
                        {job.schedule?.next_run_at && (
                          <span>
                            {c("Next run", "下一轮")} · {time(job.schedule.next_run_at)}
                          </span>
                        )}
                        {job.exit_code != null && job.exit_code !== 0 && (
                          <span>
                            {c("Last exit code", "最近退出码")} · {job.exit_code}
                          </span>
                        )}
                        {onOpen && (
                          <Button
                            variant="text"
                            className="ms-auto gap-1 text-xs font-semibold"
                            onClick={() => onOpen(id)}
                          >
                            {c("Manage", "去管理")}
                            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                          </Button>
                        )}
                      </div>
                      {job.runs.length === 0 ? (
                        <p className="pb-1 text-sm text-muted-foreground">
                          {job.state === "waiting"
                            ? c("No reports received yet.", "还没有收到这个任务的运行记录。")
                            : job.state === "unavailable"
                              ? c("The log source is unavailable.", "暂时无法读取日志来源。")
                              : c("No recent runs.", "暂无执行记录。")}
                        </p>
                      ) : (
                        <ul
                          aria-label={c("Recent runs", "最近执行")}
                          className="divide-y divide-border border-t border-border"
                        >
                          {job.runs.map((run) => {
                            const at = run.started_at ?? run.finished_at;
                            const duration =
                              run.started_at && run.finished_at
                                ? Math.max(
                                    0,
                                    Math.round(
                                      (Date.parse(run.finished_at) - Date.parse(run.started_at)) /
                                        1000,
                                    ),
                                  )
                                : null;
                            const minutes = duration == null ? 0 : Math.floor(duration / 60);
                            const seconds = duration == null ? 0 : duration % 60;
                            const elapsed =
                              minutes > 0
                                ? c(`${minutes}m ${seconds}s`, `${minutes} 分 ${seconds} 秒`)
                                : c(`${seconds}s`, `${seconds} 秒`);
                            const metric = run.events.find((event) => event.count != null);
                            return (
                              <li key={run.id}>
                                <details className="group/run">
                                  <summary
                                    className={cn(
                                      disclosureClass,
                                      "flex flex-wrap items-center gap-x-2 gap-y-1 px-2 py-2 text-xs",
                                    )}
                                  >
                                    <ChevronDown
                                      className="h-3.5 w-3.5 shrink-0 text-muted-foreground group-open/run:rotate-180"
                                      aria-hidden
                                    />
                                    {at && (
                                      <time dateTime={at} className="font-medium tabular-nums">
                                        {time(at)}
                                      </time>
                                    )}
                                    <Badge status={run.status} c={c} />
                                    <span className="ms-auto text-muted-foreground">
                                      {metric &&
                                        `${eventLabel(metric.code, c)} ${count.format(metric.count!)}`}
                                      {metric && duration != null && " · "}
                                      {duration != null && elapsed}
                                    </span>
                                  </summary>
                                  {run.events.length ? (
                                    <ul className="space-y-1.5 border-l border-border pb-2 pl-3 text-xs">
                                      {run.events.map((event, index) => (
                                        <li
                                          key={index}
                                          className="flex flex-wrap gap-x-2 text-muted-foreground"
                                        >
                                          {event.subject && (
                                            <span className="font-mono text-foreground">
                                              @{event.subject}
                                            </span>
                                          )}
                                          <span>{eventLabel(event.code, c)}</span>
                                          {event.count != null && (
                                            <span className="font-medium tabular-nums text-foreground">
                                              {count.format(event.count)}
                                            </span>
                                          )}
                                        </li>
                                      ))}
                                    </ul>
                                  ) : (
                                    <p className="px-2 pb-2 text-xs text-muted-foreground">
                                      {c("No additional details.", "没有更多日志。")}
                                    </p>
                                  )}
                                </details>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </ListCard>
    </section>
  );
}
