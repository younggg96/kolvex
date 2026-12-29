"use client";
import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { DecisionBadge } from "@/components/trading-analysis/badges";
import { useCopy } from "@/components/decision/shared";
import { useTranslation } from "@/lib/i18n";
import type { PerformanceData } from "@/lib/researchDiscovery";
import { signedPercent, withSign } from "@/lib/format";
import { publicResearchPath } from "@/lib/publicRoutes";
import { ReadingDate } from "./ReadingElements";

export function PerformanceTable({ data }: { data: PerformanceData }) {
  const c = useCopy(),
    { t } = useTranslation();
  const [n, setN] = useState(7);
  const eligible = data.items.filter((r) => r.windows[n]?.hit != null);
  const hits = eligible.filter((r) => r.windows[n]?.hit).length;

  const labels = [
    c("Stock", "股票"),
    c("Change", "涨跌幅"),
    "SPY",
    c("Excess (pp)", "超额 (百分点)"),
    c("Drawdown", "最大回撤"),
    c("Direction", "方向判断"),
  ];
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {[1, 7, 30, 90].map((k) => (
          <Button
            key={k}
            size="sm"
            variant={n === k ? "secondary" : "ghost"}
            aria-pressed={n === k}
            onClick={() => setN(k)}
          >
            {k} {c(k === 1 ? "session" : "sessions", "交易日")}
          </Button>
        ))}
      </div>
      <div className="my-6 flex flex-wrap items-baseline gap-3">
        <span className="text-5xl font-bold tabular-nums leading-none tracking-tight">
          {eligible.length ? ((100 * hits) / eligible.length).toFixed(1) + "%" : "—"}
        </span>
        <span className="text-sm">
          {c("Direction hit rate", "方向命中率")} · {hits}/{eligible.length}
        </span>
        <span className="text-sm text-muted-foreground">
          {c(`${data.items.length} public reports`, `共 ${data.items.length} 篇公开报告`)}
        </span>
      </div>
      <p className="mb-5 max-w-3xl text-sm leading-6 text-muted-foreground">
        {c(
          "Bullish calls require a gain and bearish calls a decline. Flat prices count as misses. Neutral, incomplete and missing observations are excluded. Drawdown uses the entry open and subsequent closes. The reference is the last close at publication.",
          "看多后上涨、看空后下跌为命中，持平计未命中。中性、未到期和缺数据的样本不计入命中率。回撤按入场开盘价与其后每日收盘价计算。参考价为发布时最近收盘价。",
        )}
      </p>
      <div className="hidden grid-cols-[2fr_repeat(5,1fr)] gap-3 px-3 py-2 text-xs text-muted-foreground md:grid">
        {labels.map((l) => (
          <span key={l}>{l}</span>
        ))}
      </div>
      {data.items.map((r) => {
        const w = r.windows[n];
        const price = (p: number | null) =>
          p == null
            ? "—"
            : (r.ticker === "SPX" || r.ticker.startsWith("^") ? "" : "$") + p.toFixed(2);
        const fields = [
          signedPercent(w?.change),
          signedPercent(w?.spy),
          w?.excess == null ? "—" : withSign(w.excess, (v) => v.toFixed(2)),
          signedPercent(w?.drawdown),
          !r.published_at
            ? c("No date", "缺发布日期")
            : !w
              ? c("Pending", "未到期")
              : w.change == null
                ? c("No data", "缺数据")
                : w.hit == null
                  ? "—"
                  : w.hit
                    ? c("Hit", "命中")
                    : c("Miss", "未命中"),
        ];
        return (
          <article
            id={"report-" + r.id}
            key={r.id}
            className="scroll-mt-56 rounded-2xl px-3 py-4 hover:bg-muted target:bg-muted"
          >
            <div className="grid grid-cols-3 gap-3 text-sm tabular-nums md:grid-cols-[2fr_repeat(5,1fr)] md:items-center">
              <Link
                href={c("/en", "") + publicResearchPath(r.id)}
                className="col-span-3 flex items-center gap-2 font-semibold hover:underline md:col-span-1"
              >
                {r.ticker}
                <DecisionBadge decision={r.final_decision} t={t} />
              </Link>
              {fields.map((v, i) => (
                <div key={i}>
                  <span className="block text-xs text-muted-foreground md:hidden">
                    {labels[i + 1]}
                  </span>
                  {v}
                </div>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span>
                {c("Published", "发布")} {r.published_at && <ReadingDate value={r.published_at} />}
              </span>
              <span>
                {c("Reference", "参考")} {price(r.reference)}
              </span>
              <span>
                {c("Open", "开盘")} {r.entry_day} {price(r.entry)}
              </span>
              {w && (
                <span>
                  {c("Through", "截至")} {w.end}
                </span>
              )}
            </div>
          </article>
        );
      })}
    </>
  );
}
