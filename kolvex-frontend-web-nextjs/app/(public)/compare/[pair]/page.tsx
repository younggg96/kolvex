import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { comparisonPairs } from "@/lib/researchDiscovery";
import {
  ReadingHeading,
  ReadingText,
  ReadingBackButton,
  ReadingSectionHeading,
  ResearchList,
} from "@/components/public/ReadingElements";
import { readingMetadata } from "@/lib/publicSeo";
import { chineseName } from "@/lib/publicDiscovery";
import { signedPercent, withSign } from "@/lib/format";
import {
  getComparison,
  getPublicOpinions,
  getPublicReddit,
  getPublicResearchList,
} from "@/lib/publicContent";
import { publicStockPath } from "@/lib/publicRoutes";

type Props = { params: { pair: string } };
export async function generateStaticParams() {
  return [];
}
function parse({ params: { pair } }: Props) {
  const [a, b, ...rest] = pair.toUpperCase().split("-VS-");
  const found = comparisonPairs.find((p) => p === a + "-vs-" + b || p === b + "-vs-" + a);
  if (!found || rest.length) notFound();
  if (found !== pair) permanentRedirect("/compare/" + found);
  return [a, b];
}
export function generateMetadata(props: Props) {
  const [a, b] = parse(props);
  const title = [a, b].map((t) => [chineseName(t), t].filter(Boolean).join(" ")).join(" vs ");
  return readingMetadata(
    title + " 对比 · 股价、估值与博主观点 | Kolvex",
    `对比 ${title} 的一个月、半年和一年股价变化、PE、PEG、PS、盈利能力及社交平台讨论热度。`,
    "/compare/" + props.params.pair,
  );
}

export default async function Comparison(props: Props) {
  const symbols = parse(props);
  const [market, opinions, reddit, reports] = await Promise.all([
    getComparison(props.params.pair).catch(() => null),
    getPublicOpinions().catch(() => null),
    getPublicReddit("all-stocks").catch(() => null),
    Promise.all(symbols.map((t) => getPublicResearchList(0, 1, t).catch(() => null))),
  ]);
  const values = symbols.map((ticker, i) => {
    const m = market?.items.find((row) => row.ticker === ticker);
    const s = opinions?.stocks.find((row) => row.ticker === ticker);
    const d = s?.creator_distribution;
    const ratio = (v?: number | null) => (v == null ? "—" : v.toFixed(2) + "×");
    const pct = (v?: number | null) =>
      v == null ? "—" : withSign(100 * v, (n) => n.toFixed(1) + "%", { plus: false, digits: 1 });
    return {
      ticker,
      linked: !!s || !!reports[i]?.total,
      metrics: [
        ...[0, 1, 2].map((k) => signedPercent(m?.returns[k])),
        ratio(m?.pe),
        ratio(m?.peg),
        ratio(m?.ps),
        pct(m?.revenue),
        pct(m?.margin),
        s?.discussion_heat?.recent,
        m?.posts,
        reddit?.results.find((row) => row.ticker === ticker)?.mentions,
        d?.bullish,
        d?.neutral,
        d?.bearish,
      ],
    };
  });
  const labels = [
    ["1 month · 21 sessions", "近 1 月 · 21 日"],
    ["6 months · 126 sessions", "近半年 · 126 日"],
    ["1 year · 252 sessions", "近 1 年 · 252 日"],
    ["Trailing P/E", "市盈率 PE"],
    ["PEG", "市盈增长比 PEG"],
    ["Price / sales", "市销率 PS"],
    ["Revenue growth YoY", "营收同比增长"],
    ["Profit margin", "净利率"],
    ["YouTube opinions · 7d", "YouTube 观点 · 7 天"],
    ["X posts · 7d", "X 帖子 · 7 天"],
    ["Reddit mentions · 24h", "Reddit 提及 · 24h"],
    ["Bullish creators · 30d", "看多博主 · 30 天"],
    ["Neutral or mixed · 30d", "中性或混合 · 30 天"],
    ["Bearish creators · 30d", "看空博主 · 30 天"],
  ];
  const groups: Record<number, string[]> = {
    0: ["Price change", "股价涨跌"],
    3: ["Valuation and earnings", "估值与盈利"],
    8: ["Social activity", "社交热度"],
  };
  return (
    <>
      <div className="mb-5">
        <ReadingBackButton href="/compare" en="All comparisons" zh="全部对比" />
      </div>
      <ReadingHeading
        title={
          <ReadingText
            zh={symbols.map((t) => [chineseName(t), t].filter(Boolean).join(" ")).join(" vs ")}
            en={symbols.join(" vs ")}
          />
        }
      >
        {market ? (
          <ReadingText
            zh={`股价按截至 ${market.as_of} 的交易日收盘价计算，不含分红。估值和财务指标为最新可用快照。`}
            en={`Price changes through ${market.as_of} use session closes, excluding dividends. Valuation and financial metrics use the latest available snapshot.`}
          />
        ) : (
          <ReadingText zh="行情服务暂不可用。" en="Market data unavailable." />
        )}
      </ReadingHeading>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section className="min-w-0">
          <table className="w-full table-fixed text-right text-sm tabular-nums">
            <thead>
              <tr>
                <th className="w-[46%] text-left">
                  <ReadingText zh="指标" en="Metric" />
                </th>
                {values.map((v) => (
                  <th key={v.ticker}>
                    {v.linked ? (
                      <Link
                        href={publicStockPath(v.ticker)}
                        className="underline underline-offset-4"
                      >
                        {v.ticker}
                      </Link>
                    ) : (
                      v.ticker
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            {labels.map(([en, zh], i) => (
              <tbody key={en}>
                {groups[i] && (
                  <tr>
                    <th
                      colSpan={3}
                      className="pb-2 pt-6 text-left text-xs font-medium text-muted-foreground"
                    >
                      <ReadingText en={groups[i][0]} zh={groups[i][1]} />
                    </th>
                  </tr>
                )}
                <tr className="hover:bg-muted">
                  <th className="py-2 text-left font-normal">
                    <ReadingText en={en} zh={zh} />
                  </th>
                  {values.map((v) => (
                    <td key={v.ticker}>{v.metrics[i] ?? "—"}</td>
                  ))}
                </tr>
              </tbody>
            ))}
          </table>
          <p className="mt-5 text-xs leading-5 text-muted-foreground">
            <ReadingText
              zh="行情来源为 Yahoo Finance。博主按每人最近一次观点统计。— 表示不适用、缺数据或未进入平台榜单。"
              en="Source: Yahoo Finance. Creator counts reflect the latest view per creator. A dash marks unavailable, unranked or inapplicable data."
            />
          </p>
        </section>
        <aside className="min-w-0">
          <ReadingSectionHeading title={<ReadingText zh="最新研究" en="Latest research" />} />
          {reports.map((r, i) => (
            <div className="mb-5" key={symbols[i]}>
              {r?.items.length ? (
                <ResearchList layout="stack" items={r.items} />
              ) : (
                <p className="text-sm text-muted-foreground">
                  {symbols[i]} ·{" "}
                  {r ? (
                    <ReadingText zh="暂无已发布研究" en="No published research" />
                  ) : (
                    <ReadingText zh="加载失败" en="Unavailable" />
                  )}
                </p>
              )}
            </div>
          ))}
          <Link href="/valuation" className="text-sm text-positive">
            <ReadingText zh="估值计算器 →" en="Valuation calculator →" />
          </Link>
        </aside>
      </div>
    </>
  );
}
