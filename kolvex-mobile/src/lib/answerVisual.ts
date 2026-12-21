// Copied from the Web (components/chat/parseAnswerVisual.ts); tests/answer-visual.test.ts keeps
// the two identical. Change the Web first.
type Row = { label: string; value: number; display: string };
export type AnswerVisual =
  | {
      kind: "score";
      label: string;
      display: string;
      value: number;
      previous?: string;
    }
  | { kind: "mentions" | "earnings" | "sentiment"; label: string; rows: Row[] };

function row(label: string, raw: string, unit = ""): Row {
  return { label, value: Number(raw.replaceAll(",", "")), display: raw + unit };
}

// Accept only adjacent, explicitly labelled numbers. Never compare across paragraphs.
export function answerVisual(text: string): AnswerVisual | undefined {
  if (text.length > 1200 || /\d{16}/.test(text)) return;
  const score = text.match(
    /(CNN Fear & Greed(?: Index)?|Fear & Greed Index|恐慌与贪婪指数|Kolvex 市场风险模型|市场风险评分)(?:[（(][^()（）]{1,45}[）)])?\s*[:：]\s*(?:(?:\d{4}-)?\d{1,2}-\d{1,2}\s+)?(?:为\s*)?(\d{1,3}(?:\.\d+)?)(?=\s*(?:分|[（(，,。]|$))/i,
  );
  if (score && Number(score[2]) <= 100) {
    const previous = text
      .slice((score.index ?? 0) + score[0].length)
      .match(
        /^\s*分?\s*(?:[（(][^()（）]{1,12}[）)])?[，,]\s*(?:前一日|昨日|previous day)\s*[:：]?\s*(\d+(?:\.\d+)?)(?=\s*(?:分|[，,。]|$))/i,
      );
    return {
      kind: "score",
      ...row(score[1], score[2]),
      previous:
        previous && Number(previous[1]) <= 100 ? previous[1] : undefined,
    };
  }

  const mentions = text.match(
    /(24\s*小时)\s*提及\s*(\d{1,3}(?:,\d{3})+|\d+)\s*次[，,]\s*(前一日|昨日)\s*(\d{1,3}(?:,\d{3})+|\d+)\s*次/,
  );
  if (mentions) {
    return {
      kind: "mentions",
      label: "",
      rows: [row(mentions[1], mentions[2]), row(mentions[3], mentions[4])],
    };
  }

  const earnings = text.match(
    /(营收|营业收入|每股收益|EPS|Revenue)\s*[:：]?\s*(?:实际(?:值)?\s*)?(\$?)\s*(\d+(?:\.\d+)?)\s*(亿美元|万美元|美元|[BM])?\s*[，,（(]\s*((?:市场|分析师|一致)?预期|consensus|estimate)\s*[:：]?\s*(\$?)\s*(\d+(?:\.\d+)?)\s*(亿美元|万美元|美元|[BM])?(?=\s*(?:[，。；、)）;]|,(?!\d)|\.(?!\d)|$))/i,
  );
  if (earnings) {
    const [
      ,
      label,
      currency,
      actual,
      unit,
      estimateLabel,
      estimateCurrency,
      estimate,
      estimateUnit,
    ] = earnings;
    if (
      (currency || unit) &&
      currency === estimateCurrency &&
      unit === estimateUnit
    ) {
      const pair = [
        row(label, actual, unit),
        row(estimateLabel, estimate, unit),
      ];
      return {
        kind: "earnings",
        label,
        rows: pair.map((item) => ({
          ...item,
          display: currency + item.display,
        })),
      };
    }
  }

  const shares = Array.from(
    text.matchAll(
      /(谨慎看多|谨慎看空|看多|中性|看空|恐慌|bullish|neutral|bearish)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*%/gi,
    ),
  );
  if (
    shares.length >= 3 &&
    shares.length <= 6 &&
    new Set(shares.map((m) => m[1].toLowerCase())).size === shares.length
  ) {
    if (
      shares.some(
        (match, i) =>
          i > 0 &&
          !/^[\s、，,;；/和及]+$/.test(
            text.slice(
              (shares[i - 1].index ?? 0) + shares[i - 1][0].length,
              match.index,
            ),
          ),
      )
    )
      return;
    const rows = shares.map(([, label, value]) => row(label, value, "%"));
    if (rows.reduce((sum, item) => sum + item.value, 0) <= 100.01)
      return { kind: "sentiment", label: "", rows };
  }
}

/**
 * App only: the Web's textOf(children) for one Markdown block, i.e. the text a reader
 * sees. Like the Web, a block holding inline code draws nothing.
 */
export function visualText(markdown: string): string | undefined {
  if (markdown.includes("`")) return;
  return markdown
    .replace(/\[([^\]]+)\]\([^)\s]+\)/g, "$1")
    .replaceAll("**", "");
}
