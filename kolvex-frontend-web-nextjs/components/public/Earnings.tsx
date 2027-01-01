"use client";
import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useCopy } from "@/components/decision/shared";
import { calendarDays, eventTime, eventOrder } from "@/lib/marketEvents";
import { companyTicker, type Calendar, type Equity, type Voice } from "@/lib/publicEquity";
import {
  reportDays,
  weekLabel,
  type EarningsCalendar,
  type ReportDay,
} from "@/lib/earningsCalendar";
import { signedPercent, withSign } from "@/lib/format";
import { NextEarnings } from "./EquityOverview";
import { sourceVideoUrl } from "@/lib/creatorSharing";

/** Event tickers may be written BRK.B where Yahoo writes BRK-B. */
const yahoo = (ticker: string) => ticker.toUpperCase().replace(".", "-");
/** A busy day has dozens of companies; the largest come first. */
const SHOWN = 12;

export function EarningsAgenda({
  data,
  upcoming,
}: {
  data: Calendar;
  /** Dates read from Yahoo; null when they could not be loaded. */
  upcoming: EarningsCalendar | null;
}) {
  const c = useCopy();
  // Last, this and next week of published events, then the rest of the dated reports.
  const weeks = [0, 1, 2, 3, 4].map((index) => calendarDays(data.start_date, index * 7));
  // Open on the next week with something ahead: on a Friday this one is often over.
  const [week, setWeek] = useState(() => {
    const ahead = [
      ...data.events.map((event) => event.event_date),
      ...(upcoming?.reports ?? []).map((report) => report.date),
    ].filter((day) => day >= data.today);
    return Math.max(
      1,
      weeks.findIndex((days) => days.some((day) => ahead.includes(day))),
    );
  });
  const days = weeks[week];
  const events = data.events.filter((e) => days.includes(e.event_date));
  const published = new Set(events.flatMap((e) => e.tickers.map(yahoo)));
  const reports = reportDays(
    (upcoming?.reports ?? []).filter((report) => !published.has(report.symbol)),
    days,
  );
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 mb-6">
        {weeks.map(([monday], i) => (
          <Button
            key={monday}
            size="sm"
            variant={week === i ? "secondary" : "ghost"}
            aria-pressed={week === i}
            onClick={() => setWeek(i)}
          >
            {c(...weekLabel(monday, data.today))}
          </Button>
        ))}
        <span className="ml-auto text-sm tabular-nums text-muted-foreground">
          {days[0]} – {days[6]}
        </span>
      </div>
      {!upcoming && (
        <p role="status" className="mb-6 text-sm text-muted-foreground">
          {c(
            "The full schedule could not be loaded. Only events published on Kolvex are shown.",
            "完整日程暂时无法加载，目前只显示 Kolvex 已发布的日程。",
          )}
        </p>
      )}
      {!events.length && !reports.length && (
        <p>{c("No earnings listed for this week.", "这一周暂无财报日程。")}</p>
      )}
      {days.map((day) => {
        const rows = events
          .filter((e) => e.event_date === day)
          .sort((a, b) => eventOrder(a) - eventOrder(b));
        const dated = reports.find((report) => report.day === day);
        if (!rows.length && !dated) return null;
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
              {dated && <DatedReports key={`${week}-${day}`} day={dated} />}
            </div>
          </section>
        );
      })}
    </>
  );
}

function DatedReports({ day }: { day: ReportDay }) {
  const c = useCopy();
  const [open, setOpen] = useState(false);
  const sessions = {
    pre: c("Before open", "盘前"),
    post: c("After close", "盘后"),
    unknown: c("Time not known", "时间待定"),
  };
  let left = open ? Infinity : SHOWN;
  return (
    <div className="space-y-5">
      {day.groups.map(({ session, reports }) => {
        const shown = reports.slice(0, left);
        left -= shown.length;
        if (!shown.length) return null;
        return (
          <div key={session}>
            <h3 className="text-xs text-muted-foreground">
              {sessions[session ?? "unknown"]} · {reports.length}
            </h3>
            <ul className="mt-2 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
              {shown.map((report) => (
                <li key={report.symbol} className="min-w-0 truncate">
                  {/* Only stocks Kolvex covers have a history page. */}
                  {report.creators && /^[A-Z]{1,5}$/.test(report.symbol) ? (
                    <Link
                      prefetch={false}
                      className="font-bold hover:underline"
                      href={"/earnings/" + report.symbol}
                    >
                      {report.symbol} →
                    </Link>
                  ) : (
                    <span className="font-bold">{report.symbol}</span>
                  )}{" "}
                  <span className="text-muted-foreground" title={report.name}>
                    {report.estimated && c("Estimated date · ", "日期为预计 · ")}
                    {report.name}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {day.count > SHOWN && (
        <Button
          variant="text"
          className="text-xs"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          {open
            ? c("Show less", "收起")
            : c(`Show all ${day.count}`, `显示全部 ${day.count} 家`)}
        </Button>
      )}
    </div>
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
