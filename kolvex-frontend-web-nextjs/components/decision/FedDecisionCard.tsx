"use client";

import { ArrowRight } from "lucide-react";
import { daysUntilMeeting, mostLikely, type FedWatchSnapshot } from "@/lib/fedwatch";
import { cn } from "@/lib/utils";
import { useCopy } from "./shared";

/**
 * The next FOMC decision as a picture: a Federal Reserve facade whose three columns are
 * cut / hold / hike, each filled to its probability, beside the most likely rate move.
 */
export default function FedDecisionCard({
  snapshot,
  probabilities,
}: {
  snapshot: FedWatchSnapshot;
  probabilities: NonNullable<FedWatchSnapshot["probabilities"]>;
}) {
  const c = useCopy();
  const percent = (value: number) => `${value.toFixed(1)}%`;
  const range = (target: { lower_bp: number; upper_bp: number }) =>
    `${(target.lower_bp / 100).toFixed(2)}–${(target.upper_bp / 100).toFixed(2)}%`;
  const columns = [
    { label: c("Cut", "降息"), value: probabilities.cut },
    { label: c("No change", "维持不变"), value: probabilities.unchanged },
    { label: c("Hike", "加息"), value: probabilities.hike },
  ];
  const highest = Math.max(...columns.map((column) => column.value));
  const current = snapshot.current_target;
  const likely = mostLikely(snapshot.outcomes);
  const move = current && likely ? likely.lower_bp - current.lower_bp : null;
  const days = snapshot.meeting_date ? daysUntilMeeting(snapshot.meeting_date) : null;
  const countdown =
    days === null || days < 0
      ? null
      : days === 0
        ? c("Today", "今天公布")
        : c(`In ${days} ${days === 1 ? "day" : "days"}`, `还有 ${days} 天`);

  return (
    <section className="mb-6 grid items-center gap-x-10 gap-y-5 md:grid-cols-2">
      <div className="min-w-0">
        <h2 className="flex flex-wrap items-center gap-2 text-sm font-semibold">
          {c("Next Fed decision", "下次美联储利率决议")}
          {countdown && (
            <span className="figure rounded-full bg-foreground/[0.06] px-2 py-0.5 text-xs font-medium text-muted-on-tint">
              {countdown}
            </span>
          )}
        </h2>
        {likely && move !== null && (
          <>
            <p className="mt-3 text-xs text-muted-foreground">
              {c("Most likely outcome", "市场认为最可能")}
            </p>
            <p className="figure mt-1 text-2xl font-semibold leading-tight md:text-3xl">
              {move === 0
                ? c("No change", "维持不变")
                : move > 0
                  ? c(`Hike ${move} bp`, `加息 ${move} 基点`)
                  : c(`Cut ${-move} bp`, `降息 ${-move} 基点`)}
              <span className="ml-3 text-primary">{percent(likely.probability)}</span>
            </p>
            <dl className="mt-4 flex flex-wrap items-end gap-x-3 gap-y-2">
              <div>
                <dt className="text-xs text-muted-foreground">
                  {c("Current target range", "当前利率区间")}
                </dt>
                <dd className="figure mt-0.5 text-base font-semibold">
                  {current && range(current)}
                </dd>
              </div>
              <ArrowRight className="mb-1 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <div>
                <dt className="text-xs text-muted-foreground">
                  {c("After the meeting", "会后最可能")}
                </dt>
                <dd className="figure mt-0.5 text-base font-semibold">{range(likely)}</dd>
              </div>
            </dl>
          </>
        )}
        <p className="figure mt-4 text-xs leading-5 text-muted-foreground">
          {c(
            `25 bp cut: ${percent(probabilities.cut_25)} · 50+ bp cut: ${percent(probabilities.cut_50_plus)}`,
            `降息 25 基点：${percent(probabilities.cut_25)} · 降息 50+ 基点：${percent(probabilities.cut_50_plus)}`,
          )}
        </p>
      </div>

      <div className="mx-auto w-full min-w-0 max-w-md">
        <div aria-hidden>
          <svg
            viewBox="0 0 400 44"
            preserveAspectRatio="none"
            className="block h-9 w-full fill-foreground/[0.14]"
          >
            <path d="M200 0 392 44H8Z" />
          </svg>
          <div className="mx-[2%] mt-0.5 bg-foreground/[0.14] py-1.5 text-center text-[0.625rem] font-semibold leading-none tracking-[0.3em] text-muted-on-tint">
            FEDERAL RESERVE
          </div>
          <div className="mx-[4%] grid grid-cols-3">
            {columns.map(({ label, value }) => (
              <div key={label} className="flex flex-col items-center">
                <span className="h-1.5 w-[66%] rounded-b-sm bg-foreground/[0.14]" />
                <span className="relative h-28 w-[52%] overflow-hidden bg-foreground/[0.06] md:h-32">
                  <span
                    className={cn(
                      "absolute inset-x-0 bottom-0 transition-[height] duration-300 motion-reduce:transition-none",
                      value === highest ? "bg-[rgb(var(--primary))]" : "bg-foreground/30",
                    )}
                    style={{ height: `${value}%` }}
                  />
                  {/* Fluting: thin grooves in the card colour. */}
                  <span className="absolute inset-0 grid grid-cols-5 divide-x-2 divide-card/50">
                    {[0, 1, 2, 3, 4].map((i) => (
                      <span key={i} />
                    ))}
                  </span>
                </span>
                <span className="h-1.5 w-[66%] rounded-t-sm bg-foreground/[0.14]" />
              </div>
            ))}
          </div>
          <div className="mx-[2%] h-1.5 bg-foreground/[0.14]" />
          <div className="mt-0.5 h-1.5 bg-foreground/[0.1]" />
        </div>
        <dl className="mx-[4%] mt-2 grid grid-cols-3 text-center">
          {columns.map(({ label, value }) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd
                className={cn(
                  "figure mt-0.5 text-lg font-semibold leading-tight",
                  value === highest && "text-primary",
                )}
              >
                {percent(value)}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
