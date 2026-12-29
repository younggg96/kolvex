"use client";
import Link from "next/link";
import { useCachedResource } from "@/hooks/useCachedResource";
import { useVisiblePolling } from "@/hooks/useVisiblePolling";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useCopy } from "@/components/decision/shared";
import { creatorSharePath, sourceVideoUrl } from "@/lib/creatorSharing";
import { signedPercent, withSign } from "@/lib/format";
import type { Rankings } from "@/lib/publicEquity";
const sectors: Record<string, [string, string]> = {
  financials: ["Financials", "金融"],
  healthcare: ["Healthcare", "医疗"],
  consumer: ["Consumer", "消费"],
  industrials: ["Industrials", "工业"],
  energy: ["Energy", "能源"],
  materials: ["Materials", "材料"],
  utilities: ["Utilities", "公用事业"],
  real_estate: ["Real estate", "房地产"],
  communication: ["Communication", "通信"],
  tech_other: ["Technology", "科技"],
  autos: ["Autos", "汽车"],
};
export function PublicRankings({ data }: { data: Rankings }) {
  const c = useCopy();
  const [days, setDays] = useState(30);
  const rows = data.boards[days];
  const labels = [
    c("Creator", "博主"),
    c("Hit rate", "命中率"),
    c("Hits / calls", "命中 / 样本"),
    c("vs SPY (pp)", "相对 SPY (百分点)"),
    c("Worst drawdown", "最大回撤"),
  ];
  return (
    <>
      <div className="flex gap-2 flex-wrap items-center mb-4">
        {[7, 30, 90].map((n) => (
          <Button
            key={n}
            size="sm"
            variant={days === n ? "secondary" : "ghost"}
            aria-pressed={days === n}
            onClick={() => setDays(n)}
          >
            {n} {c("sessions", "交易日")}
          </Button>
        ))}
        <span className="ml-auto text-sm text-muted-foreground">
          {c("Through", "截至")} {data.as_of} {data.refreshing && c("· refreshing", "· 更新中")}
        </span>
      </div>
      <p className="text-sm text-muted-foreground">
        {c("Minimum", "至少")} {data.minimum}{" "}
        {c(
          "settled calls per creator. Flat moves count in the denominator.",
          "条已到期的明确观点才入榜。持平计入分母。",
        )}
      </p>
      <details className="mt-2 mb-5 text-sm leading-6">
        <summary className="cursor-pointer font-medium">
          {c("Method and limitations", "统计方法与限制")}
        </summary>
        <p className="mt-2 text-muted-foreground max-w-3xl">
          {c(
            "Repeated calls from one creator in the same direction on the same stock count once within seven days. From the first open after publication to the selected close, absolute changes below 0.05% are flat. Directional excess is the mean stock return less SPY, sign reversed for bearish calls. Drawdown is the largest underlying decline from entry or a subsequent closing high across samples. Adjusted Yahoo Finance bars. Excludes missing data and calls without source videos. Selected videos only, not portfolio returns.",
            "同一博主对同一股票在 7 天内重复表达同一方向只计首次。以发布后首次开盘至所选交易日收盘为准，涨跌不足 0.05% 计持平。相对 SPY 为标的涨跌幅减同期 SPY，看空时取反，再按样本平均。最大回撤取各样本中标的从开盘入场或后续收盘高点的最大跌幅。采用 Yahoo Finance 复权日线，缺行情或原视频的观点不计入。仅覆盖收录视频，不能代表实际投资组合收益。",
          )}
        </p>
      </details>
      {!rows.length && (
        <p role="status" className="py-6">
          {c(
            "No creator has enough settled observations for this period.",
            "这个周期暂时没有博主达到样本门槛。",
          )}
        </p>
      )}
      {!!rows.length && (
        <div className="hidden md:grid grid-cols-[2fr_1fr_1fr_1.2fr_1fr] gap-3 px-3 py-2 text-xs text-muted-foreground">
          {labels.map((l) => (
            <span key={l}>{l}</span>
          ))}
        </div>
      )}
      {rows.map((r, i) => {
        const rate = (100 * r.hits) / r.count;
        const sector = r.sector && sectors[r.sector.name];
        return (
          <details key={days + r.channel} className="group rounded-2xl open:bg-muted/50">
            <summary className="list-none cursor-pointer hover:bg-muted rounded-2xl p-3">
              <div className="grid grid-cols-2 md:grid-cols-[2fr_1fr_1fr_1.2fr_1fr] gap-3 items-center tabular-nums text-sm">
                <strong className="flex gap-3 items-center col-span-2 md:col-span-1 min-w-0">
                  <span className="text-muted-foreground w-5">{i + 1}</span>
                  <span className="truncate">{r.name}</span>
                  <span className="group-open:rotate-90">›</span>
                </strong>
                {[
                  rate.toFixed(1) + "%",
                  r.hits + " / " + r.count,
                  withSign(r.excess, (v) => v.toFixed(2)),
                  signedPercent(r.drawdown),
                ].map((v, j) => (
                  <div key={j}>
                    <span className="block text-xs text-muted-foreground md:hidden">
                      {labels[j + 1]}
                    </span>
                    {v}
                    {!j && (
                      <div className="mt-1 h-1 w-20 rounded-full bg-foreground/10">
                        <div
                          className="h-full rounded-full bg-foreground/60"
                          style={{ width: rate + "%" }}
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </summary>
            <div className="px-4 pb-5 space-y-3 text-sm">
              <Link className="text-foreground underline-offset-4 hover:underline" href={creatorSharePath(r.channel)}>
                {c("Creator page", "博主主页")} →
              </Link>
              <p>
                {c("Bullish / bearish", "看多 / 看空")} {r.bulls} / {r.count - r.bulls} ·{" "}
                {c("Flat", "持平")} {r.flat}
              </p>
              {(r.stock || sector) && (
                <p>
                  {c(
                    "Highest hit rates (3+ calls, mapped sectors only)",
                    "命中率最高的分组（至少 3 条，仅含已分类行业）",
                  )}{" "}
                  · {r.stock && r.stock.name + " " + r.stock.hits + "/" + r.stock.count}{" "}
                  {sector && r.sector && c(...sector) + " " + r.sector.hits + "/" + r.sector.count}
                </p>
              )}
              <p className="font-semibold">{c("Latest settled calls", "最近到期的观点")}</p>
              {r.examples.map((e) => (
                <a
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1 hover:underline"
                  key={e.video + e.ticker}
                  target="_blank"
                  rel="noreferrer"
                  href={sourceVideoUrl({ video_id: e.video })}
                >
                  <span className="text-muted-foreground">{e.day}</span>
                  <strong>{e.ticker}</strong>
                  {e.direction === 1 ? c("Bullish", "看多") : c("Bearish", "看空")}{" "}
                  {signedPercent(e.move)} ·{" "}
                  {e.flat ? c("Flat", "持平") : e.hit ? c("Hit", "命中") : c("Miss", "反向")}{" "}
                  <span className="ml-auto text-xs">{c("Video", "原视频")} ↗</span>
                </a>
              ))}
            </div>
          </details>
        );
      })}
    </>
  );
}

export function PendingRankings() {
  const c = useCopy();
  const { data, refresh, refreshing } = useCachedResource<Rankings>(
    "public:creator-rankings",
    async (signal) => {
      const response = await fetch("/api/public-rankings", { signal });
      if (!response.ok) throw new Error("Rankings unavailable");
      return response.json();
    },
    { ttl: 600000 },
  );
  useVisiblePolling(refresh, 20000, !data);
  if (data) return <PublicRankings data={data} />;
  return (
    <div className="space-y-3">
      <p role="status">
        {c("Rankings are not ready yet. This page will retry.", "排行暂未就绪，页面会自动重试。")}
      </p>
      <Button variant="outline" disabled={refreshing} onClick={refresh}>
        {c("Retry", "重新加载")}
      </Button>
    </div>
  );
}
