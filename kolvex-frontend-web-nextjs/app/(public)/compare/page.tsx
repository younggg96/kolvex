import Link from "next/link";
import { comparisonPairs } from "@/lib/researchDiscovery";
import { ReadingHeading, ReadingText } from "@/components/public/ReadingElements";
import CompanyLogo from "@/components/ui/company-logo";
import { readingMetadata } from "@/lib/publicSeo";
import { chineseName } from "@/lib/publicDiscovery";
export const metadata = readingMetadata(
  "美股对比 · 估值、基本面与市场热度 | Kolvex",
  "对比热门股票和 ETF 的阶段涨跌、盈利指标、博主立场和研究报告。",
  "/compare",
);
export default function Page() {
  return (
    <>
      <ReadingHeading title={<ReadingText zh="股票对比" en="Compare stocks" />}>
        <ReadingText
          zh="选择一组股票或 ETF，查看股价表现、估值、博主分歧和最新研究。"
          en="Compare price changes, valuation, creator views and recent research for a pair of stocks or ETFs."
        />
      </ReadingHeading>
      <div className="grid gap-4 md:grid-cols-2">
        {comparisonPairs.map((pair) => {
          const [a, b] = pair.split("-vs-");
          return (
            <Link
              key={pair}
              href={"/compare/" + pair}
              className="flex items-center justify-between gap-3 rounded-3xl border border-foreground/10 bg-card-glass p-5 hover:bg-muted"
            >
              {[a, b].map((ticker, i) => (
                <div key={ticker} className="flex flex-1 items-center gap-3">
                  {i === 1 && <span className="mr-auto text-sm text-muted-foreground">vs</span>}
                  <CompanyLogo symbol={ticker} size="md" />
                  <div>
                    <strong>{ticker}</strong>
                    <div className="text-xs text-muted-foreground">
                      <ReadingText zh={chineseName(ticker) ?? ""} en="" />
                    </div>
                  </div>
                </div>
              ))}
            </Link>
          );
        })}
      </div>
    </>
  );
}
