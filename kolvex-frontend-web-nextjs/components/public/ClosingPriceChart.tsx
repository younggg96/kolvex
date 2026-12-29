"use client";

import { useState } from "react";
import { useCopy } from "@/components/decision/shared";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { signedPercent } from "@/lib/format";
import {
  chartPoints,
  latestClose,
  seriesPath,
  sessionWindow,
  type Equity,
} from "@/lib/publicEquity";

const periods = [5, 21, 63] as const;

export function ClosingPriceChart({ data }: { data: Equity }) {
  const c = useCopy();
  const [period, setPeriod] = useState<(typeof periods)[number]>(63);
  const [cursor, setCursor] = useState<number | null>(null);
  const points = sessionWindow(data.series, period);
  const current = latestClose(data);
  const selected = cursor == null ? undefined : points[cursor];
  const close = selected ?? current;
  const daily = selected ? null : current?.daily;
  const stale = current && current.day !== data.as_of;
  const path = seriesPath(points);
  const coords = chartPoints(points);
  const last = points.length - 1;
  const marker = cursor == null ? null : coords[cursor];
  const activeIndex = cursor ?? (stale ? points.findIndex((p) => p.day === current.day) : last);
  const active = points[activeIndex] ?? points[last];
  const missing = c("No close available", "暂无收盘价");
  const caption = selected
    ? c("Historical close", "历史收盘")
    : stale
      ? c("Last available close", "最近可用收盘")
      : c("Regular close", "常规收盘");
  const inspect = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const index = Math.round(((event.clientX - rect.left) / rect.width) * last);
    setCursor(Math.max(0, Math.min(last, index)));
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-h-10 flex-wrap items-baseline gap-2 tabular-nums">
          {close?.value != null ? (
            <>
              <strong className="text-5xl font-semibold leading-none tracking-tight">{close.value.toFixed(2)}</strong>
              <span className="text-xs text-muted-foreground">{data.currency}</span>
              {daily != null && (
                <span className={daily < 0 ? "text-negative" : daily > 0 ? "text-positive" : ""}>
                  {signedPercent(daily)}
                </span>
              )}
            </>
          ) : (
            <strong className="text-base text-muted-foreground">{missing}</strong>
          )}
        </div>
        {data.series.some((p) => p.value != null) && (
          <SegmentedControl
            label={c("Chart range in trading sessions", "走势图交易日范围")}
            size="sm"
            className="!p-0.5"
            itemClassName="!px-2"
            options={periods.map((n) => ({
              value: String(n),
              label: c(`${n}D`, `${n}日`),
              ariaLabel: c(`${n} sessions`, `${n} 个交易日`),
            }))}
            value={String(period)}
            onChange={(value) => {
              setCursor(null);
              setPeriod(Number(value) as (typeof periods)[number]);
            }}
          />
        )}
      </div>
      <p className="mt-1 mb-3 text-xs tabular-nums text-muted-foreground">
        {caption} · {close?.day ?? data.as_of} · Yahoo Finance
      </p>
      {stale && (
        <p className="mb-2 text-xs text-muted-foreground">
          {c(`No close available for ${data.as_of}.`, `${data.as_of} 暂无收盘数据。`)}
        </p>
      )}
      {path ? (
        <figure>
          <div
            className="relative cursor-crosshair touch-pan-y select-none rounded-md"
            role="slider"
            tabIndex={0}
            aria-label={c("Inspect closing prices", "查看各交易日收盘价")}
            aria-valuemin={0}
            aria-valuemax={last}
            aria-valuenow={activeIndex < 0 ? last : activeIndex}
            aria-valuetext={`${active.day} · ${active.value?.toFixed(2) ?? missing}`}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              inspect(e);
            }}
            onPointerMove={(e) => {
              if (e.pointerType === "mouse" || e.currentTarget.hasPointerCapture(e.pointerId))
                inspect(e);
            }}
            onPointerLeave={() => setCursor(null)}
            onPointerUp={(e) => {
              if (e.pointerType !== "mouse") setCursor(null);
            }}
            onPointerCancel={() => setCursor(null)}
            onBlur={() => setCursor(null)}
            onKeyDown={(e) => {
              const index = activeIndex < 0 ? last : activeIndex;
              switch (e.key) {
                case "ArrowLeft":
                case "ArrowDown":
                  setCursor(Math.max(0, index - 1));
                  break;
                case "ArrowRight":
                case "ArrowUp":
                  setCursor(Math.min(last, index + 1));
                  break;
                case "Home":
                  setCursor(0);
                  break;
                case "End":
                  setCursor(last);
                  break;
                case "Escape":
                  setCursor(null);
                  break;
                default:
                  return;
              }
              e.preventDefault();
            }}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 400 90"
              preserveAspectRatio="none"
              className="h-28 w-full text-foreground"
            >
              <path
                d={path}
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            {cursor != null && (
              <span
                className="pointer-events-none absolute inset-y-0 w-px bg-muted-foreground/60"
                style={{ left: (100 * cursor) / last + "%" }}
              >
                {marker && (
                  <span
                    className="absolute left-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground"
                    style={{ top: (100 * marker.y) / 90 + "%" }}
                  />
                )}
              </span>
            )}
          </div>
          <figcaption className="mt-1 flex justify-between text-xs tabular-nums text-muted-foreground">
            <span>{points[0].day}</span>
            <span>{points[last].day}</span>
          </figcaption>
        </figure>
      ) : (
        <p className="py-4 text-sm text-muted-foreground">
          {c("Not enough closes for this range.", "此区间收盘数据不足。")}
        </p>
      )}
    </>
  );
}
