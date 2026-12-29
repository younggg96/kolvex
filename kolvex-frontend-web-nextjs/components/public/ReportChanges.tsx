"use client";
import Link from "next/link";
import { useCopy } from "@/components/decision/shared";
import { signedPercent } from "@/lib/format";
import { useTranslation } from "@/lib/i18n";
import { DecisionBadge } from "@/components/trading-analysis/badges";
import { publicResearchPath } from "@/lib/publicRoutes";
import type { ReportComparison } from "@/lib/publicEquity";
import { ReadingDate } from "./ReadingElements";
import { Voices } from "./Earnings";
export function ReportChanges({
  data,
  decision,
}: {
  data: ReportComparison | null;
  decision?: string | null;
}) {
  const c = useCopy();
  const { t, locale } = useTranslation();
  if (!data)
    return (
      <p className="mb-5 text-sm text-muted-foreground">
        {c("Report comparison unavailable.", "暂时无法对比上次研究。")}
      </p>
    );
  const { prior, voices, as_of } = data.context;
  const labels = [
    c("Conclusion", "研究结论"),
    c("Fundamentals", "基本面"),
    c("Risk discussion", "风险讨论"),
  ];
  const direction = decision === "BUY" ? "bullish" : decision === "SELL" ? "bearish" : null;
  const directional = voices?.filter((r) => ["bullish", "bearish"].includes(r.stance));
  return (
    <details className="mb-8 rounded-2xl bg-muted/50 p-4 group">
      <summary className="cursor-pointer list-none">
        <div className="flex items-center flex-wrap gap-3 text-sm">
          <strong>{c("Since the last report", "与上次研究对比")}</strong>
          <DecisionBadge decision={prior.final_decision} t={t} /> →{" "}
          <DecisionBadge decision={decision} t={t} />
          <span className="ml-auto group-open:rotate-90">›</span>
        </div>
      </summary>
      <div className="mt-5 space-y-5 text-sm leading-6">
        <Link className="text-foreground underline-offset-4 hover:underline" href={(locale === "en" ? "/en" : "") + publicResearchPath(prior.id)}>
          {c("Previous report", "上次报告")} · <ReadingDate value={prior.published_at!} /> →
        </Link>
        <p className="text-muted-foreground">
          {c(
            "Price moves after the last publication, from the next open, through ",
            "上次发布后首个开盘起的股价变化，数据截至 ",
          )}
          {as_of}
        </p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[1, 7, 30, 90].map((n) => {
            const w = prior.windows[n];
            return (
              <div key={n}>
                <p>
                  {n} {c("sessions", "交易日")}
                </p>
                <strong>{signedPercent(w?.change)}</strong> ·{" "}
                {!w
                  ? c("Pending", "未到期")
                  : w.change == null
                    ? c("Missing", "缺数据")
                    : w.hit == null
                      ? c("Neutral", "中性")
                      : w.hit
                        ? c("Hit", "命中")
                        : c("Miss", "未命中")}
              </div>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">
          {c(
            "Excerpts from both reports. Text changes can reflect wording alone.",
            "以下为两份报告的原文或已存译文摘录。措辞变化不一定意味着事实发生变化。",
          )}
        </p>
        {(locale === "zh" ? data.zh : data.en).map((row, i) => (
          <section key={i}>
            <h3 className="font-semibold">{labels[i]}</h3>
            <div className="grid md:grid-cols-2 gap-4 mt-1 break-words">
              <p>
                <span className="block text-muted-foreground">{c("Previous", "上次")}</span>
                {row.before ?? "—"}
              </p>
              <p>
                <span className="block text-muted-foreground">
                  {row.changed ? c("New wording", "本次新增表述") : c("Current", "本次")}
                </span>
                {row.after ?? "—"}
              </p>
            </div>
          </section>
        ))}
        <h3 className="font-semibold">
          {c(
            "Latest calls in the seven days before this report",
            "本次发布前 7 天每位博主的最新观点",
          )}
        </h3>
        {direction && directional?.length ? (
          <p>
            {c("Aligned", "同向")} {directional.filter((r) => r.stance === direction).length} ·{" "}
            {c("Opposite", "反向")} {directional.filter((r) => r.stance !== direction).length}
          </p>
        ) : null}
        {direction && directional?.length ? (
          <div className="grid gap-5 sm:grid-cols-2">
            {[true, false].map((aligned) => (
              <div key={String(aligned)}>
                <h4 className="font-semibold mb-2">
                  {aligned ? c("Aligned", "同向博主") : c("Opposite", "反向博主")}
                </h4>
                <Voices
                  rows={directional.filter((row) => (row.stance === direction) === aligned)}
                />
              </div>
            ))}
          </div>
        ) : (
          <Voices rows={voices} />
        )}
      </div>
    </details>
  );
}
