import { ResearchLibrary } from "@/components/public/ResearchLibrary";
import { notFound, permanentRedirect } from "next/navigation";
import { getPublicResearchList } from "@/lib/publicContent";
import { PUBLIC_PAGE_SIZE, publicPage, publicPagePath } from "@/lib/publicRoutes";
import { localizedMetadata } from "@/lib/publicSeo";
import {
  ReadingHeading,
  ReadingText,
  ReadingSectionHeading,
} from "@/components/public/ReadingElements";

// Also served as `/research/page/[page]` and `/en/research`, which pass the page number and language in params.
type Props = { params: { english?: boolean; page?: string } };

export async function generateMetadata({ params }: Props) {
  const path = params.english ? "/en/research" : "/research";
  const page = publicPage(params.page);
  if (!page) notFound();
  if (params.page === "1") permanentRedirect(path);
  const data = await getPublicResearchList((page - 1) * PUBLIC_PAGE_SIZE);
  if (page > 1 && (page - 1) * PUBLIC_PAGE_SIZE >= data.total) notFound();
  return localizedMetadata(
    publicPagePath(path, page),
    [
      `AI 股票研究报告${page > 1 ? ` — 第 ${page} 页` : ""} | Kolvex`,
      "免费阅读已发布的美股 AI 研究报告，查看研究日期、市场与基本面证据、投资计划和多方讨论，无需登录。",
    ],
    [
      `AI stock research reports${page > 1 ? " — Page " + page : ""} | Kolvex`,
      "Read published AI research on US stocks for free: analysis dates, market and fundamental evidence, investment plans and the bull and bear debate. No sign-in needed.",
    ],
  );
}

export default async function ResearchPage({ params }: Props) {
  const path = params.english ? "/en/research" : "/research";
  const page = publicPage(params.page);
  if (!page) notFound();
  if (params.page === "1") permanentRedirect(path);
  const data = await getPublicResearchList((page - 1) * PUBLIC_PAGE_SIZE);
  if (page > 1 && (page - 1) * PUBLIC_PAGE_SIZE >= data.total) notFound();
  return (
    <>
      <ReadingHeading title={<ReadingText en="Stock research" zh="股票研究" />} />
      <ReadingSectionHeading
        title={<ReadingText en="Published reports" zh="已发布研究" />}
        count={data.total}
      />
      {data.items.length ? (
        <ResearchLibrary key={page} page={page} path={path} total={data.total} items={data.items} />
      ) : (
        <p className="py-12 text-muted-foreground">
          <ReadingText
            en="No research reports have been published yet."
            zh="暂时没有已发布的研究报告。"
          />
        </p>
      )}
    </>
  );
}
