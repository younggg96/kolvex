import Link from "next/link";
import { getPublicOpinions } from "@/lib/publicContent";
import { archiveDays } from "@/lib/publicDiscovery";
import { localizedMetadata } from "@/lib/publicSeo";
import { ReadingHeading, ReadingText } from "@/components/public/ReadingElements";

type Props = { params: { english?: boolean } };
export function generateMetadata({ params }: Props) {
  return localizedMetadata(
    params.english ? "/en/daily" : "/daily",
    [
      "美股日报与历史回顾 | Kolvex",
      "按美东日期查阅 YouTube 财经博主的热门股票、多空观点与原视频。",
    ],
    [
      "Daily stock digest and archive | Kolvex",
      "Explore daily stock discussions, bullish and bearish opinions and original YouTube videos by Eastern date.",
    ],
  );
}
export default async function Daily({ params }: Props) {
  const data = await getPublicOpinions();
  if (!Array.isArray(data?.daily)) throw new Error("Missing daily summaries");
  const days = archiveDays(data.daily);
  return (
    <>
      <ReadingHeading title={<ReadingText zh="美股日报" en="Daily stock digest" />}>
        <ReadingText
          zh="按美东日期汇总已收录的 YouTube 财经博主观点。点击日期查看热议股票和原视频，新增收录会更新当日统计。"
          en="YouTube creator opinions by Eastern date. Open a day for top stocks and original videos. Counts update as videos are added."
        />
      </ReadingHeading>
      {!days.length && <ReadingText zh="暂无日报。" en="No daily digests available." />}
      <ol className="max-w-3xl">
        {days.map((d) => (
          <li key={d.date}>
            <Link
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl px-2 py-4 hover:bg-muted"
              href={(params.english ? "/en" : "") + "/daily/" + d.date}
            >
              <time className="font-semibold tabular-nums">{d.date}</time>
              <span className="text-sm tabular-nums text-muted-foreground">
                <ReadingText
                  zh={`${d.total} 条观点 · ${d.bullish_count} 看多 · ${d.bearish_count} 看空`}
                  en={`${d.total} opinions · ${d.bullish_count} bullish · ${d.bearish_count} bearish`}
                />
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </>
  );
}
