"use client";
import { useEffect, useState } from "react";
import { DiscoveryHealth, type DiscoveryMetrics } from "./DiscoveryHealth";
import { BarTrack, RankedBars, ReportSection, type RankedRow } from "./GrowthBlocks";
import { GrowthTrend } from "./GrowthTrend";
import { useCopy } from "@/components/decision/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import CompanyLogo from "@/components/ui/company-logo";
import { ContentLoading } from "@/components/ui/content-loading";
import { ListCard, ListEmptyState } from "@/components/ui/list-card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  barWidth,
  channelRows,
  type GrowthConversion,
  type GrowthDay,
  type GrowthMetric,
  type GrowthStat,
} from "@/lib/growthReport";

type Data = DiscoveryMetrics & {
  trafficUnavailable?: boolean;
  days: GrowthDay[];
  labels: Record<string, string>;
  channels: GrowthStat[];
  conversion: GrowthConversion[];
  stocks: GrowthStat[];
  reports: GrowthStat[];
  signups: GrowthStat[];
  retention: Record<string, { cohort: number; returned: number }>;
  costs: { id: string; reads: number; yuan: number }[];
};

/** Three traffic tiles and two retention tiles: 3 + 2 on phones, one row from lg. */
const tileGrid = "grid grid-cols-6 gap-3 lg:grid-cols-5 lg:gap-4";
const trafficTile = "col-span-2 lg:col-span-1";
const retentionTile = "col-span-3 lg:col-span-1";

export default function GrowthPanel() {
  const c = useCopy();
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const ac = new AbortController();
    setFailed(false);
    fetch("/api/admin/growth", { signal: ac.signal, cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error();
        setData(await r.json());
      })
      .catch(() => {
        if (!ac.signal.aborted) setFailed(true);
      });
    return () => ac.abort();
  }, [reload]);
  if (failed)
    return (
      <ListCard>
        <ListEmptyState
          alert
          title={c("Growth metrics failed to load.", "增长统计加载失败。")}
          action={
            <Button variant="outline" size="sm" onClick={() => setReload(reload + 1)}>
              {c("Retry", "重试")}
            </Button>
          }
        />
      </ListCard>
    );
  if (!data)
    return (
      <ContentLoading label={c("Loading metrics…", "正在读取统计…")} className="gap-8">
        <div className={tileGrid}>
          {[trafficTile, trafficTile, trafficTile, retentionTile, retentionTile].map((span, i) => (
            <Skeleton key={i} className={`h-32 rounded-3xl ${span}`} />
          ))}
        </div>
        <Skeleton className="mt-8 h-96 rounded-3xl" />
      </ContentLoading>
    );
  return <GrowthReport data={data} />;
}

/** Daily columns for the whole window, today in full colour. Gaps are days with no record. */
function Sparkline({ days, metric }: { days: GrowthDay[]; metric: GrowthMetric }) {
  const max = Math.max(0, ...days.map((day) => day[metric] ?? 0));
  return (
    <div aria-hidden="true" className="mt-3 flex h-8 items-end gap-px sm:gap-0.5">
      {[...days].reverse().map((day) => (
        <span
          key={day.date}
          className="min-w-0 flex-1 rounded-t-sm bg-[rgb(var(--compare-1)/0.4)] last:bg-[rgb(var(--compare-1))]"
          style={{ height: `${barWidth(day[metric] ?? 0, max)}%` }}
        />
      ))}
    </div>
  );
}

export function GrowthReport({ data }: { data: Data }) {
  const c = useCopy();
  if (data.trafficUnavailable)
    return (
      <div className="space-y-8">
        <ListCard>
          <ListEmptyState alert title={c("Traffic counters unavailable.", "访问统计暂不可用。")} />
        </ListCard>
        <DiscoveryHealth editorial={data.editorial} search={data.search} />
      </div>
    );

  const [today, yesterday] = data.days;
  const traffic: Array<[GrowthMetric, string]> = [
    ["visitors", c("Visitors today", "今日访客")],
    ["new", c("New today", "今日新访")],
    ["view", c("Views today", "今日浏览")],
  ];
  const window30 = c("Last 30 days", "最近 30 天");
  const channelNames: Record<string, string> = {
    direct: c("Direct", "直接访问"),
    google: "Google",
    bing: "Bing",
    reddit: "Reddit",
    x: "X",
    youtube: "YouTube",
    xiaohongshu: c("RedNote", "小红书"),
    share: c("Share links", "分享链接"),
    other: c("Other", "其他"),
  };
  const channels = channelRows(data.channels, data.conversion);
  const maxViews = Math.max(0, ...channels.map((row) => row.views));
  const pageRows = (stats: GrowthStat[]): RankedRow[] =>
    stats.map(({ name, count }) => ({
      id: name,
      href: name.startsWith("/") ? name : undefined,
      title: name,
      label: <span className="truncate">{data.labels[name] ?? name}</span>,
      value: count,
    }));
  const stockRows = data.stocks.map(({ name, count }): RankedRow => {
    const symbol = name.replace(/^\/stocks\//, "");
    return {
      id: name,
      href: name,
      label: (
        <>
          <CompanyLogo symbol={symbol} size="xs" />
          <span className="truncate">{symbol}</span>
        </>
      ),
      value: count,
    };
  });
  const totalCost = data.costs.reduce((sum, row) => sum + row.yuan, 0);

  return (
    <div className="min-w-0 space-y-8 text-sm">
      <div className={tileGrid}>
        {traffic.map(([key, label]) => (
          <Card key={key} className={`min-w-0 p-3 sm:p-4 ${trafficTile}`}>
            <p className="truncate text-xs text-muted-foreground">{label}</p>
            <p className="mt-1 text-2xl font-semibold sm:text-3xl">
              {today?.[key]?.toLocaleString("en-US") ?? "—"}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {c("Yesterday", "昨日")} {yesterday?.[key]?.toLocaleString("en-US") ?? "—"}
            </p>
            <Sparkline days={data.days} metric={key} />
          </Card>
        ))}
        {[7, 30].map((n) => {
          const { cohort, returned } = data.retention[n];
          const rate = cohort ? (100 * returned) / cohort : null;
          return (
            <Card key={n} className={`flex min-w-0 flex-col p-3 sm:p-4 ${retentionTile}`}>
              <p className="truncate text-xs text-muted-foreground">
                {c(`Day ${n} retention`, `第 ${n} 天回访率`)}
              </p>
              <p className="mt-1 text-2xl font-semibold sm:text-3xl">
                {rate === null ? "—" : `${rate.toFixed(1)}%`}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {cohort
                  ? c(`${returned} of ${cohort} returned`, `${cohort} 位新访中 ${returned} 位回访`)
                  : c("No sample yet", "暂无样本")}
              </p>
              <div
                aria-hidden="true"
                className="mt-auto h-1.5 overflow-hidden rounded-full bg-[rgb(var(--compare-1)/0.2)] max-lg:mt-3"
              >
                <div
                  className="h-full rounded-full bg-[rgb(var(--compare-1))]"
                  style={{ width: `${Math.min(100, rate ?? 0)}%` }}
                />
              </div>
            </Card>
          );
        })}
      </div>

      <GrowthTrend days={data.days} />

      <div className="grid items-start gap-x-6 gap-y-8 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-8">
          <ReportSection
            title={c("Channels", "渠道")}
            meta={window30}
            tip={c(
              "Conversion is signup visitors ÷ visitors, each deduplicated by browser per channel per day, then summed.",
              "转化率 = 注册访客数 ÷ 访客数。各渠道按浏览器每天去重，再汇总。",
            )}
          >
            {channels.length ? (
              <table className="w-full text-right tabular-nums">
                <thead className="text-xs text-muted-foreground">
                  <tr className="[&>th]:pb-2 [&>th]:font-normal">
                    <th scope="col" className="pl-2.5 text-left">
                      {c("Channel", "渠道")}
                    </th>
                    <th scope="col">{c("Views", "浏览")}</th>
                    <th scope="col">{c("Visitors", "访客")}</th>
                    <th scope="col">{c("Signups", "注册")}</th>
                    <th scope="col">{c("Conv.", "转化率")}</th>
                  </tr>
                </thead>
                <tbody>
                  {channels.map((row) => (
                    <tr key={row.name} className="[&>td]:pl-3">
                      <th scope="row" className="w-2/5 py-0.5 text-left font-normal">
                        <BarTrack value={row.views} max={maxViews}>
                          <span className="block truncate">
                            {channelNames[row.name] ?? row.name}
                          </span>
                        </BarTrack>
                      </th>
                      <td className="font-medium">{row.views.toLocaleString("en-US")}</td>
                      <td>{row.visitors.toLocaleString("en-US")}</td>
                      <td>{row.signups.toLocaleString("en-US")}</td>
                      <td>{row.rate === null ? "—" : `${row.rate.toFixed(1)}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="py-2 text-muted-foreground">
                {c("No visits recorded.", "暂无访问记录。")}
              </p>
            )}
          </ReportSection>
          <ReportSection title={c("Stock pages", "个股浏览量")} meta={window30}>
            <RankedBars
              rows={stockRows}
              columns={[c("Stock", "股票"), c("Views", "浏览")]}
              empty={c("No stock page views recorded.", "暂无个股浏览记录。")}
            />
          </ReportSection>
        </div>
        <div className="flex min-w-0 flex-col gap-8">
          <ReportSection title={c("Research reports", "研究阅读量")} meta={window30}>
            <RankedBars
              rows={pageRows(data.reports)}
              columns={[c("Report", "报告"), c("Views", "阅读")]}
              empty={c("No report views recorded.", "暂无研究阅读记录。")}
            />
          </ReportSection>
          <ReportSection title={c("Email signups by entry page", "邮箱注册入口")} meta={window30}>
            <RankedBars
              rows={pageRows(data.signups)}
              columns={[c("Page", "页面"), c("Signups", "注册")]}
              empty={c("No email signups recorded.", "暂无邮箱注册记录。")}
            />
          </ReportSection>
        </div>
      </div>

      <DiscoveryHealth editorial={data.editorial} search={data.search} />

      <ReportSection
        title={c("Daily research cost", "每日研究费用")}
        meta={data.costs.length ? `${window30} · ¥${totalCost.toFixed(4)}` : window30}
        tip={c(
          "Estimated DeepSeek cost of the automatic daily report. Runs without token usage are not included.",
          "每日自动研究的 DeepSeek 预估费用。没有用量记录的任务不计入。",
        )}
      >
        <RankedBars
          className="max-h-96 overflow-y-auto"
          rows={[...data.costs]
            .sort((a, b) => b.yuan - a.yuan)
            .map((row) => ({
              id: row.id,
              href: "/research/" + row.id,
              label: (
                <span className="truncate">{data.labels["/research/" + row.id] ?? row.id}</span>
              ),
              note:
                c(`${row.reads} views`, `${row.reads} 次阅读`) +
                (row.reads > 0
                  ? ` · ${c("per view", "每次")} ¥${(row.yuan / row.reads).toFixed(4)}`
                  : ""),
              value: row.yuan,
              display: `¥${row.yuan.toFixed(4)}`,
            }))}
          columns={[c("Report", "报告"), c("Estimated cost", "预估费用")]}
          empty={c("No metered runs yet.", "暂无用量记录。")}
        />
      </ReportSection>
    </div>
  );
}
