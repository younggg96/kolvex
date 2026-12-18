import { EquityOverview } from "@/components/public/EquityOverview";
import { companyTicker } from "@/lib/publicEquity";
import { chineseName } from "@/lib/publicDiscovery";
import { stockLabel } from "@/lib/publicTrends";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import {
  getPublicOpinions,
  getPublicResearchList,
  getEquity,
  getPublicReddit,
} from "@/lib/publicContent";
import {
  PUBLIC_PAGE_SIZE,
  publicPage,
  publicPagePath,
  publicStockPath,
  validTicker,
} from "@/lib/publicRoutes";
import {
  breadcrumbData,
  opinionCollectionData,
  localizedMetadata,
  stockOpinionSummary,
} from "@/lib/publicSeo";
import {
  OpinionList,
  ReadingHeading,
  ReadingText,
  ReadingBackButton,
  ReadingQuotesIcon,
  ReadingPagination,
  ReadingSectionHeading,
  ResearchList,
} from "@/components/public/ReadingElements";
import { ReadingSchema } from "@/components/public/ReadingSchema";

// Also served as `/stocks/[ticker]/page/[page]`, which passes the page number in params.
type Props = { params: { ticker: string; english?: boolean; page?: string } };

// Render each ticker on first visit, then serve it from the ISR cache.
export async function generateStaticParams() {
  return [];
}

async function load({ params }: Props) {
  const ticker = params.ticker.toUpperCase();
  const page = publicPage(params.page);
  if (!validTicker(ticker) || !page) notFound();
  const path = (params.english ? "/en" : "") + publicStockPath(ticker);
  if (params.ticker !== ticker || params.page === "1")
    permanentRedirect(publicPagePath(path, page));
  const [opinions, research] = await Promise.all([
    getPublicOpinions(ticker, (page - 1) * PUBLIC_PAGE_SIZE),
    getPublicResearchList(0, PUBLIC_PAGE_SIZE, ticker),
  ]);
  const total = opinions?.pagination?.total ?? opinions?.summary.total_opinions ?? 0;
  if (!total && !research.total) notFound();
  if (page > 1 && (page - 1) * PUBLIC_PAGE_SIZE >= total) notFound();
  const companyName =
    opinions?.stocks.find((stock) => stock.ticker === ticker)?.company_name ??
    opinions?.latest.find((opinion) => opinion.company_name)?.company_name ??
    null;
  // Data-backed answer paragraph for readers and AI search; latest is only meaningful on page 1.
  const zhName = stockLabel(ticker, chineseName(ticker, companyName));
  const summary = stockOpinionSummary(
    zhName,
    opinions?.summary,
    page === 1 ? opinions?.latest[0] : null,
    research.total,
  );
  return { ticker, page, path, opinions, research, total, companyName, zhName, summary };
}

export async function generateMetadata(props: Props) {
  const { ticker, page, path, summary, companyName, zhName, opinions, research } =
    await load(props);
  return localizedMetadata(
    publicPagePath(path, page),
    [
      `${zhName} 股票研究与博主观点${page > 1 ? ` — 第 ${page} 页` : ""} | Kolvex`,
      summary ??
        `阅读 ${ticker} 的财经博主观点和已发布 AI 股票研究。查看原视频、观点日期和分析证据，无需登录。`,
    ],
    [
      `${stockLabel(ticker, companyName)} stock research and creator opinions${page > 1 ? " — Page " + page : ""} | Kolvex`,
      stockOpinionSummary(
        ticker,
        opinions?.summary,
        page === 1 ? opinions?.latest[0] : null,
        research.total,
        "en",
      ) ?? `Read published research on ${ticker}.`,
    ],
  );
}

export default async function StockReadingPage(props: Props) {
  const directory = props.params.english ? "/en/stocks" : "/stocks";
  const { ticker, page, path, opinions, research, total, companyName, zhName, summary } =
    await load(props);
  const showEquity = page === 1 && companyTicker(ticker);
  const [snapshot, reddit] = showEquity
    ? await Promise.all([
        getEquity(ticker).catch(() => null),
        getPublicReddit("all-stocks").catch(() => null),
      ])
    : [null, null];
  return (
    <>
      <ReadingSchema
        data={breadcrumbData([
          { name: props.params.english ? "Stock directory" : "股票目录", path: directory },
          { name: ticker, path },
        ])}
      />
      <ReadingSchema
        data={opinionCollectionData(
          props.params.english
            ? `${ticker} research and creator opinions`
            : `${zhName} 股票研究与博主观点`,
          publicPagePath(path, page),
          opinions?.latest ?? [],
          {
            "@type": "Corporation",
            tickerSymbol: ticker,
            ...(companyName ? { name: companyName } : {}),
          },
        )}
      />
      <div className="mb-6">
        <ReadingBackButton href={directory} en="Back to stock directory" zh="返回股票目录" />
      </div>
      {/* The stock identity is the quotes-page shortcut: logo + ticker chip open `/dashboard/market/<TICKER>`. */}
      <ReadingHeading
        title={
          <ReadingText
            en={`${stockLabel(ticker, companyName)} research and creator opinions`}
            zh={`${zhName} 股票研究与博主观点`}
          />
        }
        icon={<ReadingQuotesIcon ticker={ticker} />}
      >
        <ReadingText
          en={
            stockOpinionSummary(
              ticker,
              opinions?.summary,
              page === 1 ? opinions?.latest[0] : null,
              research.total,
              "en",
            ) ??
            `Read what creators have said about ${ticker}, with dates and links to the original videos. Published reports include the date of analysis.`
          }
          zh={
            summary ??
            `阅读不同来源对 ${ticker} 的看法。每条观点保留日期和原视频，已发布研究保留其分析时点。`
          }
        />
      </ReadingHeading>
      {showEquity && (
        <EquityOverview
          ticker={ticker}
          data={snapshot}
          reddit={reddit?.results.find((r) => r.ticker === ticker)}
          heat={opinions?.stocks.find((r) => r.ticker === ticker)?.discussion_heat}
          report={research.items[0]}
        />
      )}
      <div className="grid min-w-0 gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section className="min-w-0" aria-labelledby="stock-opinions">
          <ReadingSectionHeading
            id="stock-opinions"
            title={<ReadingText en="Creator opinions" zh="博主观点" />}
            count={total}
          />
          {opinions?.latest.length ? (
            <OpinionList opinions={opinions.latest} />
          ) : (
            <p className="py-8 text-muted-foreground">
              <ReadingText
                en="No creator opinions have been recorded for this stock."
                zh="暂时没有该股票的已收录博主观点。"
              />
            </p>
          )}
          <ReadingPagination page={page} total={total} size={PUBLIC_PAGE_SIZE} path={path} />
        </section>
        <aside
          id="reports"
          className="scroll-mt-48 min-w-0 border-t border-border pt-8 lg:border-t-0 lg:pt-0"
        >
          <Link
            href="/social/trends"
            className="mb-6 inline-flex text-sm font-medium text-positive hover:underline"
          >
            <ReadingText zh="查看美股热度与多空榜 →" en="Explore stock trends and sentiment →" />
          </Link>
          <ReadingSectionHeading
            title={<ReadingText en="Published reports" zh="已发布研究" />}
            count={research.total}
          />
          {research.items.length ? (
            <ResearchList items={research.items} layout="stack" />
          ) : (
            <p className="text-sm leading-7 text-muted-foreground">
              <ReadingText
                en="No reports have been published for this stock."
                zh="暂时没有该股票的已发布研究。"
              />
            </p>
          )}
          {research.total > PUBLIC_PAGE_SIZE && (
            <Link href="/research" className="mt-5 inline-block text-sm text-positive underline">
              <ReadingText en="Browse all research reports" zh="浏览全部研究报告" />
            </Link>
          )}
        </aside>
      </div>
    </>
  );
}
