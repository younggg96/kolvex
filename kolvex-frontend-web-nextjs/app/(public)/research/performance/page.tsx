import { getPerformance } from "@/lib/publicContent";
import { readingMetadata } from "@/lib/publicSeo";
import {
  ReadingText,
  ReadingHeading,
  ReadingBackButton,
} from "@/components/public/ReadingElements";
import { PerformanceTable } from "@/components/public/PerformanceTable";

export const metadata = readingMetadata(
  "AI 美股研究历史表现与 SPY 对比 | Kolvex",
  "逐篇查看研究发布后 1、7、30、90 个交易日的股价变化、同期 SPY 和最大回撤。",
  "/research/performance",
);
export default async function Page() {
  const data = await getPerformance();
  if (!data) throw new Error("Performance unavailable");
  return (
    <>
      <div className="mb-5">
        <ReadingBackButton href="/research" en="Stock research" zh="股票研究" />
      </div>
      <ReadingHeading title={<ReadingText zh="研究历史表现" en="Research track record" />}>
        <ReadingText
          zh={`截至 ${data.as_of}。以发布后首次常规开盘价为起点，与同期 SPY 比较。显示标的价格变化，不含分红、费用或实际交易。`}
          en={`Through ${data.as_of}. Price changes from the first regular open after publication versus SPY. Excludes dividends, fees and actual trades.`}
        />
      </ReadingHeading>
      <PerformanceTable data={data} />
    </>
  );
}
