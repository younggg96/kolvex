"use client";
import { CircleCheck, CircleX, Clock, Minus, TriangleAlert, type LucideIcon } from "lucide-react";
import { RankedBars, ReportSection, type RankedRow } from "./GrowthBlocks";
import { useCopy } from "@/components/decision/shared";
import { withSign } from "@/lib/format";
import { cn } from "@/lib/utils";
type Day = {
  day: string;
  state: string;
  reason: string | null;
  ticker: string | null;
  published: string | null;
  check: { at: string; unavailable: string[] } | null;
};
type Result = { name: string; clicks: number; impressions: number; ctr: number; gain?: number };
export type DiscoveryMetrics = {
  editorial: {
    last: string | null;
    days: Day[];
    missed: number | null;
    latest: { id: string; ticker: string; published_at: string; visible: boolean | null } | null;
  } | null;
  search:
    | {
        status: "ready";
        start: string;
        end: string;
        queries: Result[];
        pages: Result[];
        low: Result[];
        growth: Result[];
      }
    | { status: "unconfigured" | "unavailable" };
};
const pending = { icon: Clock, tone: "text-muted-foreground" };
const attention = { icon: TriangleAlert, tone: "text-warning" };
/** Icon and colour per publication state; the state is always written out beside them. */
const stateLooks: Record<string, { icon: LucideIcon; tone: string }> = {
  unknown: { icon: Minus, tone: "text-muted-foreground" },
  scheduled: pending,
  waiting: pending,
  running: pending,
  pending,
  published: { icon: CircleCheck, tone: "text-positive" },
  failed: { icon: CircleX, tone: "text-negative" },
  missed: attention,
  withdrawn: attention,
  unconfirmed: attention,
};

export function DiscoveryHealth({ editorial, search }: DiscoveryMetrics) {
  const c = useCopy();
  const states: Record<string, string> = {
    unknown: c("No monitoring history", "暂无监测记录"),
    scheduled: c("Not due", "未到时间"),
    waiting: c("Waiting for a candidate", "等待候选"),
    unconfirmed: c("No worker check recorded", "未收到执行记录"),
    published: c("Published", "已发布"),
    missed: c("No daily publication", "当日未发布"),
    failed: c("Failed", "失败"),
    withdrawn: c("Withdrawn", "已撤回"),
    running: c("Running", "生成中"),
    pending: c("Queued", "排队中"),
    configuration: c("Check worker configuration", "检查任务配置"),
    scheduling: c("Scheduling failed", "调度失败"),
    timeout: c("Timed out", "超时"),
    incomplete: c("Incomplete report", "报告不完整"),
    generation: c("Generation failed", "生成失败"),
    no_candidate: c("No eligible stock", "暂无符合条件的股票"),
  };
  const stamp = (value: string) =>
    new Intl.DateTimeFormat(c("en-US", "zh-CN"), {
      timeZone: "America/New_York",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(new Date(value));
  const weekday = (day: string) =>
    new Intl.DateTimeFormat(c("en-US", "zh-CN"), { timeZone: "UTC", weekday: "short" }).format(
      new Date(`${day}T00:00:00Z`),
    );
  const searchLists = [
    { key: "queries", title: c("Queries", "搜索词"), by: "clicks" },
    { key: "pages", title: c("Landing pages", "着陆页"), by: "clicks" },
    {
      key: "low",
      title: c("100+ impressions · CTR below 2%", "曝光至少 100，点击率低于 2%"),
      by: "impressions",
    },
    { key: "growth", title: c("Stock pages gaining clicks", "点击增长靠前的个股页"), by: "gain" },
  ] as const;
  const searchColumns = {
    clicks: c("Clicks", "点击"),
    impressions: c("Impressions", "曝光"),
    gain: c("Click gain", "点击增长"),
  };
  const searchRow = (row: Result, by: keyof typeof searchColumns): RankedRow => ({
    id: row.name,
    title: row.name,
    label: <span className="truncate">{row.name.replace(/^https?:\/\/[^/]+/, "") || "/"}</span>,
    note: [
      by !== "clicks" && `${searchColumns.clicks} ${row.clicks.toLocaleString("en-US")}`,
      by !== "impressions" &&
        `${searchColumns.impressions} ${row.impressions.toLocaleString("en-US")}`,
      `${c("CTR", "点击率")} ${row.ctr}%`,
    ]
      .filter(Boolean)
      .join(" · "),
    value: row[by] ?? 0,
    display: by === "gain" ? withSign(row.gain ?? 0, (n) => n.toLocaleString("en-US")) : undefined,
  });
  return (
    <>
      <ReportSection
        title={c("Daily research · 19:00 ET", "每日研究 · 美东 19:00")}
        tip={c(
          "Counts up to 30 completed Eastern dates since the first observed run. Source status comes from the worker's own checks, not a live connectivity test.",
          "自首次可查的任务记录起计算，最多统计 30 个完整美东日期。数据源状态来自任务执行时的记录。",
        )}
      >
        {!editorial ? (
          <p role="alert" className="py-2 text-sm">
            {c("Publication records unavailable.", "发布记录加载失败。")}
          </p>
        ) : (
          <>
            <dl className="grid gap-4 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-xs text-muted-foreground">
                  {c("Latest public report", "研究库最新发布")}
                </dt>
                <dd className="mt-1 font-medium">
                  {editorial.latest ? (
                    <>
                      {editorial.latest.ticker} · {stamp(editorial.latest.published_at)}
                      <a
                        className="block w-fit text-xs font-normal text-muted-foreground underline underline-offset-4 hover:text-foreground"
                        href="/research"
                        target="_blank"
                        rel="noreferrer"
                      >
                        {editorial.latest.visible === null
                          ? c("Could not verify live listing", "线上列表未能核实")
                          : editorial.latest.visible
                            ? c("Visible on live list", "线上列表已可见")
                            : c("Not yet visible on live list", "线上列表暂未显示")}
                      </a>
                    </>
                  ) : (
                    "—"
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">
                  {c("Last scheduled publication", "自动任务最近发布")}
                </dt>
                <dd className="mt-1 font-medium">
                  {editorial.last ? stamp(editorial.last) : c("None in window", "观察期内无记录")}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">
                  {c("Days without publication through yesterday", "截至昨天连续未发布")}
                </dt>
                <dd className="mt-1 font-medium">
                  {editorial.missed === 30 ? "30+" : (editorial.missed ?? "—")} {c("days", "天")}
                </dd>
              </div>
            </dl>
            {/* Newest first on phones; oldest to newest from left to right when there is room. */}
            <ol className="mt-4 flex flex-col border-t border-border pt-2 text-sm lg:flex-row-reverse lg:gap-2 lg:pt-4">
              {editorial.days.map((day) => {
                const { icon: Icon, tone } = stateLooks[day.state] ?? stateLooks.unknown;
                return (
                  <li
                    key={day.day}
                    className="flex min-w-0 flex-1 gap-3 py-2 lg:flex-col lg:gap-1.5 lg:rounded-2xl lg:bg-foreground/[0.04] lg:p-3"
                  >
                    <span className="w-20 shrink-0 text-xs leading-5 tabular-nums text-muted-foreground lg:w-auto">
                      {day.day.slice(5)} {weekday(day.day)}
                    </span>
                    <span className="min-w-0 space-y-0.5">
                      <span className="flex items-center gap-1.5 font-medium">
                        <Icon className={cn("h-4 w-4 shrink-0", tone)} aria-hidden="true" />
                        {states[day.state] ?? day.state}
                        {day.ticker && <span className="lg:hidden">· {day.ticker}</span>}
                      </span>
                      {day.ticker && (
                        <span className="hidden font-semibold lg:block">{day.ticker}</span>
                      )}
                      {day.reason && (
                        <span className="block text-xs text-negative">
                          {states[day.reason] ?? day.reason}
                        </span>
                      )}
                      {!!day.check?.unavailable.length && (
                        <span className="block text-xs text-warning">
                          {c("Unavailable", "数据源异常")} · {day.check.unavailable.join(" / ")}
                        </span>
                      )}
                      {day.check && (
                        <span className="block text-xs text-muted-foreground">
                          {c("Checked", "检查于")} {stamp(day.check.at)}
                        </span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </ReportSection>
      {search.status === "ready" ? (
        <div className="grid gap-x-6 gap-y-8 lg:grid-cols-2">
          {searchLists.map(({ key, title, by }) => (
            <ReportSection
              key={key}
              title={title}
              meta={`Search Console · ${search.start} – ${search.end}`}
              tip={
                key === "growth"
                  ? c(
                      "Compares clicks for the same URL across consecutive 28-day periods with data in both. Pacific dates.",
                      "按连续两个 28 天都有数据的同一网址对比点击量，太平洋日期。",
                    )
                  : undefined
              }
            >
              <RankedBars
                rows={search[key].map((row) => searchRow(row, by))}
                columns={[
                  key === "queries" ? c("Query", "搜索词") : c("Page", "页面"),
                  searchColumns[by],
                ]}
                empty={c("No matching rows.", "暂无符合条件的数据。")}
              />
            </ReportSection>
          ))}
        </div>
      ) : (
        <ReportSection title="Google Search Console">
          <p className="py-2 text-sm text-muted-foreground">
            {search.status === "unconfigured"
              ? c(
                  "Search Console is not connected. Configure GSC_SITE_URL and GSC_SERVICE_ACCOUNT_FILE on the server.",
                  "尚未连接 Search Console。需在后端设置 GSC_SITE_URL 和 GSC_SERVICE_ACCOUNT_FILE。",
                )
              : c(
                  "Search data unavailable. Check site permissions and credentials.",
                  "搜索数据加载失败，请检查站点权限与凭据。",
                )}
          </p>
        </ReportSection>
      )}
    </>
  );
}
