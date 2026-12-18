"use client";
import { useCopy } from "@/components/decision/shared";
import { withSign } from "@/lib/format";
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
  return (
    <>
      <section className="space-y-3">
        <h2 className="font-semibold text-lg">
          {c("Daily research · 19:00 ET", "每日研究 · 美东 19:00")}
        </h2>
        {!editorial ? (
          <p>{c("Publication records unavailable.", "发布记录加载失败。")}</p>
        ) : (
          <>
            {editorial.latest && (
              <p>
                {c("Latest public report", "研究库最新发布")} · {editorial.latest.ticker} ·{" "}
                {stamp(editorial.latest.published_at)} ·{" "}
                <a
                  className="underline underline-offset-4"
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
              </p>
            )}
            <p>
              {c("Last scheduled publication", "自动任务最近发布")} ·{" "}
              {editorial.last ? stamp(editorial.last) : c("None in window", "观察期内无记录")}　
              {c("Consecutive days without publication through yesterday", "截至昨天连续未发布")}{" "}
              <strong>{editorial.missed === 30 ? "30+" : (editorial.missed ?? "—")}</strong>{" "}
              {c("days", "天")}
            </p>
            <p className="text-xs text-muted-foreground">
              {c(
                "Up to 30 completed dates since the first observed run. Checks reflect worker observations, not a live connectivity test.",
                "自首次可查的任务记录起计算，最多统计 30 个完整美东日期。数据源状态来自任务执行时的记录。",
              )}
            </p>
            {editorial.days.map((day) => (
              <div key={day.day} className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <span className="tabular-nums">{day.day}</span>
                <strong>{states[day.state] ?? day.state}</strong>
                {day.ticker && <span>{day.ticker}</span>}
                {day.reason && <span className="text-negative">{states[day.reason]}</span>}
                {!!day.check?.unavailable.length && (
                  <span>
                    {c("Unavailable", "数据源异常")} · {day.check.unavailable.join(" / ")}
                  </span>
                )}
                {day.check && (
                  <span className="ml-auto text-xs text-muted-foreground">
                    {c("Checked", "检查于")} {stamp(day.check.at)}
                  </span>
                )}
              </div>
            ))}
          </>
        )}
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold text-lg">Google Search Console</h2>
        {search.status === "ready" ? (
          <>
            <p className="text-muted-foreground">
              {search.start} – {search.end} ·{" "}
              {c(
                "Pacific dates · clicks, impressions and CTR. Growth compares clicks for the same URL across consecutive 28-day periods with data in both.",
                "太平洋日期 · 点击、曝光及点击率。增长按连续两个 28 天都有数据的同一网址对比点击量。",
              )}
            </p>
            <div className="grid gap-6 lg:grid-cols-2">
              {(["queries", "pages", "low", "growth"] as const).map((key, i) => (
                <div className="min-w-0" key={key}>
                  <h3 className="font-semibold mb-2">
                    {
                      [
                        c("Queries", "搜索词"),
                        c("Landing pages", "着陆页"),
                        c("100+ impressions · CTR below 2%", "曝光至少 100，点击率低于 2%"),
                        c("Stock pages gaining clicks", "点击增长靠前的个股页"),
                      ][i]
                    }
                  </h3>
                  {search[key].length
                    ? search[key].map((row) => (
                        <div
                          key={row.name}
                          className="flex flex-wrap items-baseline gap-x-3 py-1 text-xs"
                        >
                          <span className="min-w-0 flex-1 truncate" title={row.name}>
                            {row.name.replace(/^https?:\/\/[^/]+/, "") || "/"}
                          </span>
                          <span className="tabular-nums">
                            {row.clicks} / {row.impressions} · {row.ctr}%{" "}
                            {row.gain != null && withSign(row.gain, (n) => String(n))}
                          </span>
                        </div>
                      ))
                    : "—"}
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="text-muted-foreground">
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
        )}
      </section>
    </>
  );
}
