import Link from "next/link";
import {
  ReadingHeading,
  ReadingSectionHeading,
  ReadingText,
} from "@/components/public/ReadingElements";
import { TrendShare } from "@/components/public/TrendShare";
import { getPublicOpinions } from "@/lib/publicContent";
import { publicTrends } from "@/lib/publicTrends";
import { publicStockPath } from "@/lib/publicRoutes";
import { readingMetadata } from "@/lib/publicSeo";

export const metadata = readingMetadata(
  "美股热度榜与财经博主多空共识、分歧榜 | Kolvex",
  "查看近 7 天 YouTube 财经博主热议的股票，对比前一周讨论量，追溯近 30 天博主的多空观点和原视频。",
  "/social/trends",
);

const row = "flex min-h-14 items-center justify-between gap-3 rounded-xl px-2 hover:bg-muted";
export default async function Trends() {
  const data = await getPublicOpinions();
  if (!data) throw new Error("Missing public opinions");
  const { heat, consensus, split } = publicTrends(data.stocks);
  const date = heat[0]?.to ?? consensus[0]?.to ?? split[0]?.to;
  const empty = (
    <p className="text-sm text-muted-foreground">
      <ReadingText en="Not enough opinions to rank." zh="暂无足够观点上榜。" />
    </p>
  );
  return (
    <>
      <ReadingHeading title={<ReadingText en="Stocks in focus" zh="美股热点与博主观点榜" />}>
        <ReadingText
          en={`YouTube creator opinions collected by Kolvex${date ? " through " + date + " (ET)" : ""}. Select a ticker to see original sources.`}
          zh={`Kolvex 收录的 YouTube 财经博主观点${date ? "，统计至美东时间 " + date : ""}。点击股票查看原始出处。`}
        />
      </ReadingHeading>
      <section className="mb-10">
        <ReadingSectionHeading
          title={<ReadingText en="Most discussed · 7 days" zh="近 7 天热议股票" />}
        />
        {heat.length ? (
          <>
            <ol>
              {heat.map((h, i) => (
                <li key={h.ticker}>
                  <Link className={row} href={publicStockPath(h.ticker)}>
                    <span className="flex min-w-0 items-center gap-4 font-semibold md:w-36">
                      <span className="text-sm font-normal text-muted-foreground">{i + 1}</span>
                      <span className="truncate">{h.ticker}</span>
                    </span>
                    <span
                      aria-hidden="true"
                      className="mr-6 hidden h-2 flex-1 overflow-hidden rounded-full bg-muted md:block"
                    >
                      <span
                        className="block h-full rounded-full bg-foreground/60"
                        style={{ width: `${(100 * h.recent) / heat[0].recent}%` }}
                      />
                    </span>
                    <span className="shrink-0 text-right md:w-60 text-sm tabular-nums">
                      <strong>
                        <ReadingText zh={`${h.recent} 条观点`} en={`${h.recent} opinions`} />
                      </strong>
                      <span className="ml-4 inline-block min-w-24 text-muted-foreground">
                        <ReadingText
                          zh={`前 7 天 ${h.previous} 条`}
                          en={`Prior week: ${h.previous}`}
                        />
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
            <TrendShare heat={heat} />
          </>
        ) : (
          empty
        )}
      </section>
      <div className="grid gap-10 md:grid-cols-2">
        {[consensus, split].map((list, index) => (
          <section key={index}>
            <ReadingSectionHeading
              title={
                index ? (
                  <ReadingText zh="多空分歧 · 近 30 天" en="Divided views · 30 days" />
                ) : (
                  <ReadingText zh="多空共识 · 近 30 天" en="Directional consensus · 30 days" />
                )
              }
            />
            <p className="mb-3 text-sm text-muted-foreground">
              {index ? (
                <ReadingText
                  zh="按看多、看空双方中人数较少一方占全部博主的比例排序。"
                  en="Ranked by the smaller of the bullish and bearish shares of all creators."
                />
              ) : (
                <ReadingText
                  zh="看多或看空人数过半，按多数方占全部博主的比例排序。"
                  en="Ranked by the share of creators in a bullish or bearish majority."
                />
              )}
            </p>
            {list.length ? (
              <ol>
                {list.map((v) => (
                  <li key={v.ticker}>
                    <Link href={publicStockPath(v.ticker)} className={row}>
                      <strong className="truncate">{v.ticker}</strong>
                      <span className="text-right text-sm tabular-nums">
                        <ReadingText
                          zh={`${v.bullish} 看多 · ${v.neutral} 中性 · ${v.bearish} 看空`}
                          en={`${v.bullish} bullish · ${v.neutral} neutral · ${v.bearish} bearish`}
                        />
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            ) : (
              empty
            )}
          </section>
        ))}
      </div>
      <p className="mt-6 text-sm text-muted-foreground">
        <ReadingText
          zh="两份多空榜均要求至少 3 位博主，每人每只股票只计最新观点，混合观点归入中性。各榜最多展示 5 只。"
          en="Both sentiment rankings require at least three creators. Only the latest view per creator and ticker counts. Mixed views count as neutral. Each list shows up to five stocks."
        />
      </p>
    </>
  );
}
