"use client";
import { useEffect, useState } from "react";
import { DiscoveryHealth, type DiscoveryMetrics } from "./DiscoveryHealth";
import { useCopy } from "@/components/decision/shared";
import { Button } from "@/components/ui/button";
type Stat = { name: string; count: number };
type Day = {
  date: string;
  view?: number;
  visitors?: number;
  new?: number;
  signup?: number;
  download?: number;
  share?: number;
};
type Data = DiscoveryMetrics & {
  trafficUnavailable?: boolean;
  days: Day[];
  labels: Record<string, string>;
  channels: Stat[];
  conversion: (Stat & { signups: number })[];
  stocks: Stat[];
  reports: Stat[];
  signups: Stat[];
  retention: Record<string, { cohort: number; returned: number }>;
  costs: { id: string; reads: number; yuan: number }[];
};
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
      <Button variant="outline" onClick={() => setReload(reload + 1)}>
        {c("Load failed · retry", "加载失败，重试")}
      </Button>
    );
  if (!data) return <p>{c("Loading metrics…", "正在读取统计…")}</p>;
  return <GrowthReport data={data} />;
}

export function GrowthReport({ data }: { data: Data }) {
  const c = useCopy();
  if (data.trafficUnavailable)
    return (
      <div className="space-y-8">
        <p>{c("Traffic counters unavailable.", "访问统计暂不可用。")}</p>
        <DiscoveryHealth editorial={data.editorial} search={data.search} />
      </div>
    );
  const today = data.days[0];
  const metrics: Array<[keyof Day, string]> = [
    ["date", c("Date", "日期")],
    ["visitors", c("Visitors", "访客")],
    ["new", c("New", "新访")],
    ["view", c("Views", "浏览")],
    ["signup", c("Email signups", "邮箱注册")],
    ["download", c("PNG downloads", "分享图下载")],
    ["share", c("Shares", "分享")],
  ];
  const lists: Array<[string, Stat[]]> = [
    [c("Channels", "渠道浏览量"), data.channels],
    [c("Stock page views", "个股浏览量"), data.stocks],
    [c("Report views", "研究阅读量"), data.reports],
    [c("Email signups by entry page", "邮箱注册入口"), data.signups],
  ];
  return (
    <div className="min-w-0 space-y-7 text-sm">
      <p className="text-muted-foreground">
        {c(
          "Last 30 Eastern dates. Visitors are counted by browser. A dash means no data was recorded. Signups reflect successful email registration requests.",
          "最近 30 个美东日期，按浏览器去重。— 表示无记录。注册按邮箱注册请求成功统计。",
        )}
      </p>
      <div className="flex flex-wrap gap-8">
        {metrics.slice(1, 4).map(([key, label]) => (
          <div key={key}>
            <p>
              {c("Today", "今日")} · {label}
            </p>
            <strong className="text-2xl">{today?.[key] ?? "—"}</strong>
          </div>
        ))}
        {[7, 30].map((n) => {
          const { cohort, returned } = data.retention[n];
          return (
            <div key={n}>
              <p>{c(`Day ${n} retention`, `第 ${n} 天回访率`)}</p>
              <strong className="text-2xl">
                {cohort ? ((100 * returned) / cohort).toFixed(1) + "%" : "—"}
              </strong>{" "}
              {returned}/{cohort}
            </div>
          );
        })}
      </div>
      <section>
        <h3 className="mb-1 font-semibold">
          {c("Email signup conversion by channel", "各渠道邮箱注册转化率")}
        </h3>
        <p className="mb-3 text-xs text-muted-foreground">
          {c(
            "Signups / visitors, each deduplicated by browser per channel per day.",
            "注册访客数 ÷ 访客数。各渠道按浏览器每天去重，再汇总。",
          )}
        </p>
        {data.conversion.length
          ? data.conversion.map(({ name, count, signups }) => (
              <div key={name} className="flex items-center gap-4 py-1 tabular-nums">
                <span className="w-24">{name}</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-positive"
                    style={{ width: (100 * signups) / count + "%" }}
                  />
                </div>
                <span>
                  {signups}/{count} · {((100 * signups) / count).toFixed(1)}%
                </span>
              </div>
            ))
          : "—"}
      </section>
      <div className="grid gap-6 md:grid-cols-2">
        {lists.map(([title, rows]) => (
          <section key={title} className="min-w-0">
            <h3 className="mb-3 font-semibold">{title}</h3>
            {rows.length
              ? rows.map((row) => (
                  <div className="flex justify-between gap-3 py-1 tabular-nums" key={row.name}>
                    {row.name.startsWith("/") ? (
                      <a href={row.name} className="truncate hover:underline">
                        {data.labels[row.name] ?? row.name}
                      </a>
                    ) : (
                      <span>{row.name}</span>
                    )}
                    <span>{row.count}</span>
                  </div>
                ))
              : "—"}
          </section>
        ))}
      </div>
      <DiscoveryHealth editorial={data.editorial} search={data.search} />
      <div className="max-h-96 overflow-auto">
        <table className="w-full whitespace-nowrap text-right tabular-nums">
          <thead className="sticky top-0 bg-background">
            <tr>
              {metrics.map(([key, label]) => (
                <th key={key} className="p-2 first:text-left">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.days.map((row) => (
              <tr key={row.date} className="hover:bg-muted">
                {metrics.map(([key]) => (
                  <td key={key} className="p-2 first:text-left">
                    {row[key] ?? "—"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3 className="font-semibold">
        {c(
          "Daily AI runs · estimated DeepSeek cost and reads",
          "每日 AI 研究 · DeepSeek 预估费用与阅读量",
        )}
      </h3>
      {data.costs.length ? (
        data.costs.map((row) => (
          <div className="flex justify-between gap-4" key={row.id}>
            <a className="truncate hover:underline" href={"/research/" + row.id}>
              {data.labels["/research/" + row.id] ?? row.id}
            </a>
            <span className="shrink-0">
              ¥{row.yuan.toFixed(4)} · {row.reads} {c("views", "次阅读")}
              {row.reads > 0 && (
                <span className="block text-right text-xs text-muted-foreground">
                  ¥{(row.yuan / row.reads).toFixed(4)} {c("per view", "每次阅读")}
                </span>
              )}
            </span>
          </div>
        ))
      ) : (
        <p>{c("No metered runs yet.", "暂无用量记录。")}</p>
      )}
    </div>
  );
}
