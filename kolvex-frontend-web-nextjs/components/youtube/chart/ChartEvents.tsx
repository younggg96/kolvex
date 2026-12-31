"use client";

import type { BarEvents, EventBadgeSpec, RatingChange, ReportDate } from "@/lib/chart/events";
import { signedPercent } from "@/lib/format";
import { cn } from "@/lib/utils";
import { toneText, type StrengthTone } from "../strength";

type Translate = (key: string, params?: Record<string, string>) => string;

const KEY = "youtubeOpinions.marketEvents";
const badgeTone: Record<EventBadgeSpec["kind"], StrengthTone> = {
  earnings: "neutral",
  up: "positive",
  down: "negative",
  mixed: "neutral",
};
const badgeClass =
  "inline-flex h-4 min-w-4 items-center justify-center rounded border border-current bg-background px-0.5 text-[0.625rem] font-semibold leading-none tabular-nums";

/** A lettered box on the plot's bottom edge: earnings on the lower row, ratings above it. */
export function EventBadge({
  kind,
  count = 1,
  t,
  className,
  style,
}: {
  kind: EventBadgeSpec["kind"];
  count?: number;
  t: Translate;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <span
      aria-hidden="true"
      data-chart-event={kind}
      className={cn(badgeClass, toneText[badgeTone[kind]], className)}
      style={style}
    >
      {t(`${KEY}.badge.${kind}`)}
      {count > 1 && count}
    </span>
  );
}

function reportText(
  { session, eps_estimate, reported_eps, surprise_percent }: ReportDate,
  t: Translate,
) {
  const eps = (value: number) => value.toFixed(2);
  return {
    title: [t(`${KEY}.earnings`), session && t(`${KEY}.session.${session}`)]
      .filter(Boolean)
      .join(" · "),
    detail: [
      reported_eps !== null && t(`${KEY}.eps`, { value: eps(reported_eps) }),
      eps_estimate !== null && t(`${KEY}.estimate`, { value: eps(eps_estimate) }),
      surprise_percent !== null &&
        t(`${KEY}.surprise`, { value: signedPercent(surprise_percent, 1) }),
    ]
      .filter(Boolean)
      .join(" · "),
  };
}

function ratingText({ firm, action, from_grade, to_grade }: RatingChange, t: Translate) {
  return {
    title: firm,
    action: t(`${KEY}.${action}`),
    detail: [from_grade, to_grade].filter(Boolean).join(" → "),
  };
}

/** The same content as the popover, for the chart slider's value text. */
export function eventsLabel({ earnings, ratings }: BarEvents, t: Translate) {
  return [
    ...earnings.map((item) => Object.values(reportText(item, t))),
    ...ratings.map((item) => {
      const { title, action, detail } = ratingText(item, t);
      return [title, action, detail];
    }),
  ]
    .map((parts) => parts.filter(Boolean).join(" "))
    .join("; ");
}

/** Items the popover lists; more would not fit a phone's plot. */
const SHOWN = 3;

/** What happened around the hovered bar; the caller positions it. */
export function EventsPopover({
  events: { earnings, ratings },
  formatDate,
  t,
  style,
}: {
  events: BarEvents;
  formatDate: (date: string) => string;
  t: Translate;
  style: React.CSSProperties;
}) {
  const shownReports = earnings.slice(0, SHOWN - Math.min(ratings.length, 1));
  const shownRatings = ratings.slice(0, SHOWN - shownReports.length);
  const more = earnings.length + ratings.length - shownReports.length - shownRatings.length;
  return (
    <div
      aria-hidden="true"
      data-chart-events-popover
      className="pointer-events-none absolute z-20 w-60 max-w-[calc(100%-1rem)] rounded-2xl border border-border bg-background/95 p-2.5 text-xs leading-4 shadow-lg backdrop-blur"
      style={style}
    >
      <ul className="space-y-1.5">
        {shownReports.map((item) => {
          const { title, detail } = reportText(item, t);
          return (
            <li key={item.date}>
              <span className="flex justify-between gap-2">
                <span className="font-semibold text-foreground">{title}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {formatDate(item.date)}
                </span>
              </span>
              {detail && <span className="block tabular-nums text-muted-foreground">{detail}</span>}
            </li>
          );
        })}
        {shownRatings.map((item, index) => {
          const { title, action, detail } = ratingText(item, t);
          return (
            <li key={`${item.date}-${item.firm}-${index}`}>
              <span className="flex justify-between gap-2">
                <span className="flex min-w-0 gap-1 font-semibold text-foreground">
                  <span className="truncate">{title}</span>
                  <span className={cn("shrink-0", toneText[badgeTone[item.action]])}>{action}</span>
                </span>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {formatDate(item.date)}
                </span>
              </span>
              {detail && <span className="block text-muted-foreground">{detail}</span>}
            </li>
          );
        })}
      </ul>
      {more > 0 && (
        <p className="mt-1.5 text-muted-foreground">{t(`${KEY}.more`, { count: String(more) })}</p>
      )}
    </div>
  );
}
