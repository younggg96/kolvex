"use client";
import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useCopy } from "@/components/decision/shared";
import { calendarDays, eventTime, eventOrder } from "@/lib/marketEvents";
import { companyTicker, type Calendar, type Equity, type Voice } from "@/lib/publicEquity";
import { signedPercent, withSign } from "@/lib/format";
import { NextEarnings } from "./EquityOverview";
import { sourceVideoUrl } from "@/lib/creatorSharing";

export function EarningsAgenda({ data }: { data: Calendar }) {
  const c = useCopy();
  const [week, setWeek] = useState(1);
  const days = calendarDays(data.start_date, week * 7);
  const events = data.events.filter((e) => days.includes(e.event_date));
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 mb-6">
        {[c("Last week", "上周"), c("This week", "本周"), c("Next week", "下周")].map(
          (label, i) => (
            <Button
              key={label}
              size="sm"
              variant={week === i ? "secondary" : "ghost"}
              aria-pressed={week === i}
              onClick={() => setWeek(i)}
            >
              {label}
            </Button>
          ),
        )}
        <span className="ml-auto text-sm tabular-nums text-muted-foreground">
          {days[0]} – {days[6]}
        </span>
      </div>
      {events.length === 0 && (
        <p>{c("No published events for this week.", "该周暂无已公开的财报日程。")}</p>
      )}
      {days.map((day) => {
        const rows = events
          .filter((e) => e.event_date === day)
          .sort((a, b) => eventOrder(a) - eventOrder(b));
        if (!rows.length) return null;
        return (
          <section key={day} className="grid gap-4 mb-9 md:grid-cols-[160px_minmax(0,1fr)]">
            <h2 className="font-semibold">
              {day}{" "}
              {day === data.today && <span className="font-semibold">{c("Today", "今天")}</span>}
            </h2>
            <div className="space-y-10">
              {rows.map((e) => (
                <article key={e.id}>
                  <div className="flex flex-wrap items-center gap-3 text-sm">
                    {e.tickers.map((t) =>
                      companyTicker(t) ? (
                        <Link
                          key={t}
                          prefetch={false}
                          className="font-bold hover:underline"
                          href={"/earnings/" + t}
                        >
                          {t} →
                        </Link>
                      ) : (
                        <span key={t}>{t}</span>
                      ),
                    )}
                    <span className="text-muted-foreground">
                      {c(eventTime(e, true), eventTime(e, false))}
                    </span>
                    {e.source_url && /^https?:\/\//.test(e.source_url) && (
                      <a
                        href={e.source_url}
                        target="_blank"
                        rel="noreferrer"
                        className="ml-auto text-xs text-muted-foreground hover:underline"
                      >
                        {e.source_name || c("Source", "来源")} ↗
                      </a>
                    )}
                  </div>
                  <details className="mt-2 text-sm leading-6">
                    <summary className="cursor-pointer">
                      {c(e.title_en || e.title, e.title)}
                    </summary>
                    <p className="my-2 text-muted-foreground">
                      {c(e.summary_en || e.summary, e.summary)}
                    </p>
                  </details>
                </article>
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}

export function Voices({ rows }: { rows: Voice[] | null }) {
  const c = useCopy();
  const labels: Record<string, string> = {
    bullish: c("Bullish", "看多"),
    bearish: c("Bearish", "看空"),
    neutral: c("Neutral", "中性"),
    mixed: c("Mixed", "混合"),
  };
  if (!rows) return <p>{c("Opinions unavailable", "观点加载失败")}</p>;
  return rows.length ? (
    <ul className="space-y-2">
      {rows.map((r, i) => {
        const url = r.video ? sourceVideoUrl({ video_id: r.video }) : "";
        return (
          <li className="text-sm break-words" key={i}>
            {url ? (
              <a className="hover:underline" href={url} target="_blank" rel="noreferrer">
                {r.name} ↗
              </a>
            ) : (
              r.name
            )}{" "}
            · {labels[r.stance] ?? r.stance}{" "}
            <span className="text-xs text-muted-foreground">{r.day}</span>
          </li>
        );
      })}
    </ul>
  ) : (
    <p className="text-sm text-muted-foreground">{c("No calls recorded", "暂无收录观点")}</p>
  );
}
export function EarningsHistory({
  data,
  ticker,
  linked,
}: {
  data: Equity;
  ticker: string;
  linked: boolean;
}) {
  const c = useCopy();
  const amount = (v: number | null) =>
    v == null ? "—" : withSign(v, (n) => n.toFixed(2), { plus: false, digits: 2 });
  return (
    <div className="space-y-12">
      <div className="flex flex-wrap gap-4 justify-between text-sm font-medium">
        <NextEarnings data={data} />
        {linked && (
          <Link className="font-semibold text-foreground underline-offset-4 hover:underline" href={"/stocks/" + ticker}>
            {ticker} · {c("Research", "个股研究")} →
          </Link>
        )}
      </div>
      <section>
        <h2 className="font-semibold text-xl">
          {c("EPS and market reaction", "每股收益与市场反应")}
        </h2>
        <p className="my-3 text-sm leading-6 text-muted-foreground">
          {c(
            "EPS surprise uses the absolute estimate as denominator. Price change runs from the last close before the release to the first close after it: the same day for a pre-market release, the next session for an after-hours one. Expand for each creator’s latest call in each seven-day window, excluding release day.",
            "预期差以预期绝对值为分母。涨跌幅对比发布前最后一次收盘和发布后第一次收盘：盘前发布看当天，盘后发布看下一个交易日。展开查看前后各 7 天每位博主的最新观点，不含发布当天。",
          )}
        </p>
        {!data.earnings.length && (
          <p>{c("No dated EPS releases available.", "暂无有明确发布日期的 EPS 记录。")}</p>
        )}
        {data.earnings.map((r) => (
          <details key={r.day} className="group rounded-2xl open:bg-muted/50">
            <summary className="cursor-pointer list-none py-4 px-3 hover:bg-muted rounded-2xl">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 text-sm tabular-nums">
                <strong className="col-span-2 sm:col-span-1 self-center">
                  {r.day} <span className="inline-block group-open:rotate-90">›</span>
                </strong>
                {[
                  [c("EPS", "实际 EPS"), amount(r.actual)],
                  [c("Estimate", "预期 EPS"), amount(r.estimate)],
                  [c("Surprise", "预期差"), signedPercent(r.surprise)],
                  [c("Price move", "股价涨跌"), signedPercent(r.move)],
                ].map(([k, v]) => (
                  <span key={k}>
                    <span className="block text-xs text-muted-foreground">{k}</span>
                    {v}
                  </span>
                ))}
              </div>
            </summary>
            <div className="px-3 pb-5">
              <p className="text-xs text-muted-foreground mb-4">
                {c("Closing dates", "收盘日期")} · {r.before ?? "—"} → {r.after ?? "—"}
              </p>
              <div className="grid gap-5 md:grid-cols-2">
                {[r.prior, r.later].map((rows, i) => (
                  <div key={i}>
                    <h3 className="font-semibold text-sm mb-3">
                      {i ? c("After release", "财报后") : c("Before release", "财报前")}
                    </h3>
                    <Voices rows={rows} />
                  </div>
                ))}
              </div>
            </div>
          </details>
        ))}
      </section>
      <section>
        <h2 className="font-semibold text-xl">
          {data.revenue[0]?.operating
            ? c("Quarterly operating revenue", "季度营业收入")
            : c("Quarterly revenue", "季度营收")}{" "}
          · {data.financial_currency ?? "—"}
        </h2>
        <p className="my-3 text-sm text-muted-foreground">
          {c(
            "Fiscal period ends are separate from release dates. Historical revenue consensus unavailable.",
            "以下为财季截止日，与发布日期分开列示。暂无历史营收一致预期。",
          )}
        </p>
        {data.revenue.length ? (
          <table className="text-right text-sm tabular-nums w-full">
            <thead>
              <tr>
                <th className="text-left">{c("Quarter ended", "财季截止")}</th>
                <th>{c("Revenue", "收入")}</th>
                <th>{c("YoY", "同比")}</th>
              </tr>
            </thead>
            <tbody>
              {data.revenue.map((r) => (
                <tr key={r.period}>
                  <td className="text-left py-3">{r.period}</td>
                  <td>{r.revenue.toLocaleString("en-US")}</td>
                  <td>{signedPercent(r.yoy)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p>{c("Quarterly statements unavailable.", "暂无季度营收数据。")}</p>
        )}
      </section>
    </div>
  );
}
