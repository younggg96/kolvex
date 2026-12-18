import { notFound, permanentRedirect } from "next/navigation";
import { getEquity, getPublicOpinions, getPublicResearchList } from "@/lib/publicContent";
import { companyTicker } from "@/lib/publicEquity";
import { chineseName } from "@/lib/publicDiscovery";
import { readingMetadata } from "@/lib/publicSeo";
import {
  ReadingBackButton,
  ReadingHeading,
  ReadingText,
} from "@/components/public/ReadingElements";
import { EarningsHistory } from "@/components/public/Earnings";
type Props = { params: { ticker: string } };
export async function generateStaticParams() {
  return [];
}
function symbol({ params }: Props) {
  const t = params.ticker.toUpperCase();
  if (!companyTicker(t)) notFound();
  if (t !== params.ticker) permanentRedirect("/earnings/" + t);
  return t;
}
export async function generateMetadata(props: Props) {
  const t = symbol(props),
    title = [chineseName(t), t].filter(Boolean).join(" ");
  const data = await getEquity(t);
  if (!data) notFound();
  return {
    ...readingMetadata(
      title + " 财报历史与 EPS 预期差 | Kolvex",
      "查看 " + title + " 财报日期、每股收益、季度营收、财报前后股价与博主看法。",
      "/earnings/" + t,
    ),
    ...(!data.earnings.length && !data.revenue.length
      ? { robots: { index: false, follow: true } }
      : {}),
  };
}
export default async function Page(props: Props) {
  const ticker = symbol(props),
    data = await getEquity(ticker);
  if (!data) notFound();
  const [opinions, research] = await Promise.all([
    getPublicOpinions(ticker).catch(() => null),
    getPublicResearchList(0, 1, ticker).catch(() => null),
  ]);
  return (
    <>
      <div className="mb-5">
        <ReadingBackButton href="/earnings" en="Earnings calendar" zh="财报日历" />
      </div>
      <ReadingHeading
        title={
          <ReadingText
            zh={[chineseName(ticker), ticker, "财报历史"].filter(Boolean).join(" ")}
            en={ticker + " earnings"}
          />
        }
      >
        <ReadingText
          zh={"数据截至 " + data.as_of + "，来自 Yahoo Finance 与公开财报日历。"}
          en={"Through " + data.as_of + " · Yahoo Finance and the public earnings calendar."}
        />
      </ReadingHeading>
      <EarningsHistory
        linked={!!(opinions?.summary.total_opinions || research?.total)}
        data={data}
        ticker={ticker}
      />
    </>
  );
}
