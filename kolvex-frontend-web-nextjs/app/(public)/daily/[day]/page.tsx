import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublicOpinions } from "@/lib/publicContent";
import { validDay, chineseName } from "@/lib/publicDiscovery";
import { publicStockPath, validTicker } from "@/lib/publicRoutes";
import { localizedMetadata } from "@/lib/publicSeo";
import {
  ReadingHeading,
  ReadingText,
  ReadingSectionHeading,
  OpinionList,
} from "@/components/public/ReadingElements";
type Props = { params: { day: string; english?: boolean } };
export async function generateStaticParams() {
  return [];
}
async function load({ params: { day, english } }: Props) {
  if (!validDay(day)) notFound();
  const data = await getPublicOpinions("", 0, 10, day);
  if (!data?.summary.total_opinions) notFound();
  const { total_creators, total_opinions, bullish_count, bearish_count, neutral_count } =
    data.summary;
  const stocks = data.stocks
    .filter((s) => validTicker(s.ticker) && s.total_opinions > 0)
    .sort((a, b) => b.total_opinions - a.total_opinions || a.ticker.localeCompare(b.ticker))
    .slice(0, 10);
  const zh = `美东时间 ${day}，收录 ${total_creators} 位 YouTube 博主的 ${total_opinions} 条观点。看多 ${bullish_count} 条，看空 ${bearish_count} 条，中性或混合 ${neutral_count} 条。`;
  const en = `${day} (ET) · ${total_opinions} opinions from ${total_creators} YouTube creators. ${bullish_count} bullish, ${bearish_count} bearish and ${neutral_count} neutral or mixed.`;
  return { data, stocks, zh, en, day, prefix: english ? "/en" : "" };
}
export async function generateMetadata(props: Props) {
  const { day, prefix, zh, en, stocks } = await load(props);
  const names = stocks
    .slice(0, 3)
    .map((s) => s.ticker)
    .join(", ");
  return localizedMetadata(
    prefix + "/daily/" + day,
    [`${day} 美股日报 · ${names} | Kolvex`, zh],
    [`${day} daily stock digest · ${names} | Kolvex`, en],
  );
}
export default async function DailyIssue(props: Props) {
  const { data, stocks, zh, en, day, prefix } = await load(props);
  return (
    <>
      <Link className="mb-5 inline-block text-sm text-positive" href={prefix + "/daily"}>
        <ReadingText zh="← 全部日报" en="← All digests" />
      </Link>
      <ReadingHeading
        title={<ReadingText zh={`${day} 美股日报`} en={`${day} daily stock digest`} />}
      >
        <ReadingText zh={zh} en={en} />
      </ReadingHeading>
      <div className="grid gap-10 lg:grid-cols-[2fr_3fr]">
        <section className="min-w-0">
          <ReadingSectionHeading
            title={<ReadingText zh="当日热议股票" en="Most discussed stocks" />}
          />
          {stocks.map((s) => (
            <Link
              key={s.ticker}
              href={prefix + publicStockPath(s.ticker)}
              className="block rounded-xl p-3 hover:bg-muted"
            >
              <strong>{s.ticker}</strong>{" "}
              <span className="text-sm text-muted-foreground">
                <ReadingText
                  zh={chineseName(s.ticker, s.company_name) ?? ""}
                  en={s.company_name ?? ""}
                />
              </span>
              <p className="mt-1 text-sm tabular-nums">
                <ReadingText
                  zh={`${s.total_opinions} 条 · ${s.bullish_count} 看多 · ${s.bearish_count} 看空 · ${s.neutral_count} 中性或混合`}
                  en={`${s.total_opinions} total · ${s.bullish_count} bullish · ${s.bearish_count} bearish · ${s.neutral_count} neutral or mixed`}
                />
              </p>
            </Link>
          ))}
        </section>
        <section className="min-w-0">
          <ReadingSectionHeading
            title={<ReadingText zh="当日最新观点" en="Latest opinions that day" />}
            count={data.latest.length}
          />
          <OpinionList opinions={data.latest} />
        </section>
      </div>
    </>
  );
}
