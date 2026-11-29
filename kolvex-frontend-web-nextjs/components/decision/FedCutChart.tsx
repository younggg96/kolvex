"use client";

import { useState } from "react";
import { ArrowUpRight, ChevronDown, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ContentLoading } from "@/components/ui/content-loading";
import { useCachedResource } from "@/hooks/useCachedResource";
import { useVisiblePolling } from "@/hooks/useVisiblePolling";
import { getFedWatch } from "@/lib/fedwatch";
import { useCopy } from "./shared";

const SOURCE_URL = "https://www.cmegroup.com/markets/interest-rates/cme-fedwatch-tool.html";

export default function FedCutChart() {
  const c = useCopy();
  const [open, setOpen] = useState(true);
  const resource = useCachedResource("/api/market/fedwatch", getFedWatch, {
    enabled: open,
    ttl: 60_000,
    timeout: 35_000,
  });
  useVisiblePolling(resource.refresh, 60_000, open);
  const data = resource.data;
  const probabilities = data?.probabilities;
  const stale = data?.status === "stale" || !!resource.error;
  const locale = c("en-US", "zh-CN");
  const percent = (value: number) =>
    new Intl.NumberFormat(locale, {
      style: "percent",
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(value / 100);
  const groups = probabilities
    ? [
        { label: c("Cut", "降息"), value: probabilities.cut },
        { label: c("No change", "维持不变"), value: probabilities.unchanged },
        { label: c("Hike", "加息"), value: probabilities.hike },
      ]
    : [];

  return (
    <details
      className="group mt-4 rounded-3xl border border-foreground/10 glass-card bg-card-glass px-3 md:px-4"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-3 py-2 focus-visible:outline-none focus-visible:underline [&::-webkit-details-marker]:hidden">
        <span>
          <span className="block text-sm font-semibold">
            {c("Interest rate outlook", "利率走势")}
          </span>
          <span className="mt-0.5 block text-xs text-muted-foreground">CME FedWatch</span>
        </span>
        <ChevronDown
          className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none"
          aria-hidden
        />
      </summary>
      {open && (
        <div className="min-h-40 border-t border-border/60 pb-3 pt-3">
          {resource.loading ? (
            <ContentLoading
              label={c("Loading FedWatch", "正在获取 FedWatch 数据")}
              className="min-h-32 justify-center"
            >
              <span className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                {c("Loading FedWatch", "正在获取 FedWatch 数据")}
              </span>
            </ContentLoading>
          ) : (
            <>
              <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <p className="figure text-xs text-muted-foreground">
                  {data?.meeting_date
                    ? c(`Decision: ${data.meeting_date}`, `议息决议：${data.meeting_date}`)
                    : c("Next FOMC meeting", "下次议息会议")}
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={resource.refreshing}
                  onClick={resource.refresh}
                >
                  {resource.refreshing ? c("Refreshing…", "刷新中…") : c("Refresh", "刷新")}
                </Button>
              </div>
              {stale && probabilities && (
                <p role="status" className="mb-3 text-xs text-muted-foreground">
                  {c("Data is stale. Check the source timestamp.", "数据已过期，请核对来源时间。")}
                </p>
              )}
              {probabilities && data ? (
                <>
                  <dl className="grid grid-cols-3 gap-3 py-3">
                    {groups.map(({ label, value }) => (
                      <div key={label}>
                        <dt className="text-xs text-muted-foreground">{label}</dt>
                        <dd className="figure mt-1 text-xl font-semibold md:text-2xl">
                          {percent(value)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <p className="mb-4 text-xs leading-5 text-muted-foreground">
                    {c(
                      `25 bp cut: ${percent(probabilities.cut_25)} · 50+ bp cut: ${percent(probabilities.cut_50_plus)}`,
                      `降息 25 基点：${percent(probabilities.cut_25)} · 降息 50+ 基点：${percent(probabilities.cut_50_plus)}`,
                    )}
                  </p>
                  <table className="w-full table-fixed text-xs">
                    <caption className="sr-only">
                      {c("Target rate distribution", "目标利率分布")}
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col" className="pb-2 text-left font-medium">
                          {c("Target rate", "目标利率")}
                        </th>
                        <th scope="col" className="pb-2 text-right font-medium">
                          {c("Probability", "概率")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.outcomes
                        .filter(
                          (item) =>
                            item.probability > 0 || item.lower_bp === data.current_target?.lower_bp,
                        )
                        .map((item) => (
                          <tr key={item.lower_bp} className="border-t border-border/60">
                            <th scope="row" className="figure py-2 text-left font-normal">
                              {(item.lower_bp / 100).toFixed(2)}–{(item.upper_bp / 100).toFixed(2)}%
                              {item.lower_bp === data.current_target?.lower_bp && (
                                <span className="ml-1 text-muted-foreground">
                                  {c("(current)", "（当前）")}
                                </span>
                              )}
                            </th>
                            <td className="figure py-2 text-right">{percent(item.probability)}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </>
              ) : (
                <p role="status" className="py-4 text-xs text-muted-foreground">
                  {resource.error && (resource.error as { status?: number }).status === 401
                    ? c("Sign in to view FedWatch data.", "请登录后查看 FedWatch 数据。")
                    : c(
                        "FedWatch data is unavailable. Try refreshing.",
                        "FedWatch 数据暂不可用，请重试刷新。",
                      )}
                </p>
              )}
            </>
          )}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <a
              href={SOURCE_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center gap-1 hover:text-foreground focus-visible:underline"
            >
              CME FedWatch
              <ArrowUpRight className="h-3 w-3 shrink-0" aria-hidden />
            </a>
            {data?.as_of && (
              <p className="figure">
                {c("Source time: ", "来源时间：")}
                {new Intl.DateTimeFormat(locale, {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: "America/Chicago",
                }).format(new Date(data.as_of))}{" "}
                CT
              </p>
            )}
          </div>
        </div>
      )}
    </details>
  );
}
