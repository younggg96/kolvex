import Link from "next/link";
import { StockDirectory } from "@/components/public/ReadingDirectories";
import { notFound, permanentRedirect } from "next/navigation";
import { getPublicOpinions } from "@/lib/publicContent";
import { PUBLIC_PAGE_SIZE, publicPage, publicPagePath, validTicker } from "@/lib/publicRoutes";
import { localizedMetadata } from "@/lib/publicSeo";
import {
  ReadingHeading,
  ReadingText,
  ReadingPagination,
  ReadingSectionHeading,
} from "@/components/public/ReadingElements";

// Also served as `/stocks/page/[page]`, which passes the page number in params.
type Props = { params: { english?: boolean; page?: string } };
export async function generateMetadata({ params }: Props) {
  const path = params.english ? "/en/stocks" : "/stocks";
  const page = publicPage(params.page);
  if (!page) notFound();
  if (params.page === "1") permanentRedirect(path);
  const data = await getPublicOpinions();
  const total = (data?.stocks || []).filter(
    (item) => validTicker(item.ticker) && item.total_opinions > 0,
  ).length;
  if (page > 1 && (page - 1) * PUBLIC_PAGE_SIZE >= total) notFound();
  return localizedMetadata(
    publicPagePath(path, page),
    [
      `美股股票研究目录${page > 1 ? ` — 第 ${page} 页` : ""} | Kolvex`,
      "按股票浏览财经博主观点和已发布的 AI 股票研究，保留来源与日期，无需登录即可阅读。",
    ],
    [
      `Stock research directory${page > 1 ? " — Page " + page : ""} | Kolvex`,
      "Browse stocks by ticker, review dated creator opinions and find published research with original sources.",
    ],
  );
}
export default async function StocksPage({ params }: Props) {
  const path = params.english ? "/en/stocks" : "/stocks";
  const page = publicPage(params.page);
  if (!page) notFound();
  if (params.page === "1") permanentRedirect(path);
  const data = await getPublicOpinions();
  const stocks = (data?.stocks || []).filter(
    (stock) => validTicker(stock.ticker) && stock.total_opinions > 0,
  );
  const offset = (page - 1) * PUBLIC_PAGE_SIZE;
  if (page > 1 && offset >= stocks.length) notFound();
  return (
    <>
      <ReadingHeading title={<ReadingText en="Stock directory" zh="股票目录" />} />
      <Link
        href="/social/trends"
        className="mb-6 inline-flex text-sm font-medium text-positive hover:underline"
      >
        <ReadingText zh="查看美股热度与多空榜 →" en="Explore stock trends and sentiment →" />
      </Link>
      <ReadingSectionHeading
        title={<ReadingText en="Listed stocks" zh="已收录股票" />}
        count={stocks.length}
      />
      <StockDirectory stocks={stocks.slice(offset, offset + PUBLIC_PAGE_SIZE)} />
      {!stocks.length && (
        <p className="py-12 text-muted-foreground">
          <ReadingText en="No stock opinions are available yet." zh="暂时没有可阅读的股票观点。" />
        </p>
      )}
      <ReadingPagination page={page} total={stocks.length} size={PUBLIC_PAGE_SIZE} path={path} />
    </>
  );
}
