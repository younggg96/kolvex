import type { Components } from "react-markdown";
import { Gauge, MessagesSquare, BarChart3, PieChart } from "lucide-react";
import { useCopy } from "@/components/decision/shared";
import { textOf } from "@/components/markdown/rich-markdown";
import { answerVisual } from "./parseAnswerVisual";

const series = [
  "bg-[rgb(var(--compare-1))]",
  "bg-[rgb(var(--compare-4))]",
  "bg-muted-foreground",
  "bg-[rgb(var(--compare-2))]",
  "bg-[rgb(var(--compare-3))]",
  "bg-[rgb(var(--compare-5))]",
];

function Visual({ text }: { text: string }) {
  const copy = useCopy();
  const data = answerVisual(text);
  if (!data) return null;
  const frame =
    "not-prose my-3 select-none rounded-2xl bg-foreground/[0.045] px-4 py-3.5 text-[13px] leading-5 tabular-nums text-foreground";
  if (data.kind === "score")
    return (
      <figure aria-hidden="true" className={frame}>
        <div className="flex flex-wrap items-center gap-2">
          <Gauge size={16} className="text-muted-foreground" />
          <span className="font-medium">{data.label}</span>
          <span className="ml-auto text-xl font-semibold tracking-tight">{data.display}</span>
        </div>
        <div className="relative my-3 flex h-2 gap-1">
          {series.slice(0, 5).map((_, i) => (
            <span
              key={i}
              className="flex-1 rounded-sm bg-[rgb(var(--compare-1))]"
              style={{ opacity: 0.2 + i * 0.2 }}
            />
          ))}
          <span
            className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-foreground"
            style={{ left: data.value + "%" }}
          />
        </div>
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>0</span>
          {data.previous && (
            <span>
              {copy("Previous day", "前一日")} {data.previous}
            </span>
          )}
          <span>100</span>
        </div>
      </figure>
    );
  const split = data.kind === "sentiment";
  const Icon = split ? PieChart : data.kind === "mentions" ? MessagesSquare : BarChart3;
  const peak = split ? 100 : Math.max(...data.rows.map((r) => r.value));
  return (
    <figure aria-hidden="true" className={frame}>
      <figcaption className="mb-2.5 flex items-center gap-2 font-medium">
        <Icon className="text-muted-foreground" size={16} />
        {split
          ? copy("Sentiment breakdown", "情绪占比")
          : data.kind === "mentions"
            ? copy("Mentions", "提及次数")
            : data.label}
      </figcaption>
      {split && (
        <div className="mb-3 flex h-3 overflow-hidden rounded-full bg-foreground/10">
          {data.rows.map((r, i) => (
            <span key={r.label} className={series[i]} style={{ width: r.value + "%" }} />
          ))}
        </div>
      )}
      <div
        className={
          split
            ? "grid grid-cols-2 gap-x-4 gap-y-1.5"
            : "grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-2"
        }
      >
        {data.rows.map((r, i) => (
          <div key={r.label} className={split ? "flex items-center gap-1.5" : "contents"}>
            {split && <span className={"size-2 shrink-0 rounded-full " + series[i]} />}
            <span className="text-muted-foreground">
              {data.kind === "earnings" && !i ? copy("Actual", "实际") : r.label}
            </span>
            {!split && (
              <span className="h-2 rounded-full bg-foreground/[0.07]">
                <span
                  className={
                    "block h-full rounded-full " + (i ? "bg-muted-foreground/60" : series[0])
                  }
                  style={{ width: (peak ? (r.value / peak) * 100 : 0) + "%" }}
                />
              </span>
            )}
            <span className="ml-auto text-right font-medium">{r.display}</span>
          </div>
        ))}
      </div>
    </figure>
  );
}

// Loose Markdown lists already contain paragraphs. Avoid drawing their data twice.
export const visualBlocks: Components = {
  p: ({ children, node, ...props }) => (
    <>
      <p {...props}>{children}</p>
      {!node?.children.some((c) => c.type === "element" && c.tagName === "code") && (
        <Visual text={textOf(children)} />
      )}
    </>
  ),
  li: ({ children, node, ...props }) => (
    <li {...props}>
      {children}
      {!node?.children.some(
        (c) => c.type === "element" && ["p", "ul", "ol", "pre", "code"].includes(c.tagName),
      ) && <Visual text={textOf(children)} />}
    </li>
  ),
};
