import Link from "next/link";
import { CreatorDirectory } from "@/components/public/ReadingDirectories";
import { notFound, permanentRedirect } from "next/navigation";
import { getPublicOpinions } from "@/lib/publicContent";
import { PUBLIC_PAGE_SIZE, publicPage, publicPagePath, validChannelId } from "@/lib/publicRoutes";
import { localizedMetadata } from "@/lib/publicSeo";
import {
  ReadingHeading,
  ReadingText,
  ReadingPagination,
  ReadingSectionHeading,
} from "@/components/public/ReadingElements";

// Also served as `/creators/page/[page]` and `/en/creators`, which pass the page number and language in params.
type Props = { params: { english?: boolean; page?: string } };

export async function generateMetadata({ params }: Props) {
  const path = params.english ? "/en/creators" : "/creators";
  const page = publicPage(params.page);
  if (!page) notFound();
  if (params.page === "1") permanentRedirect(path);
  const data = await getPublicOpinions();
  const total = (data?.creators || []).filter(
    (item) => validChannelId(item.channel_id) && item.total_opinions > 0,
  ).length;
  if (page > 1 && (page - 1) * PUBLIC_PAGE_SIZE >= total) notFound();
  return localizedMetadata(
    publicPagePath(path, page),
    [
      `美股博主观点${page > 1 ? ` — 第 ${page} 页` : ""} | Kolvex`,
      "无需登录，阅读财经博主对美股的最新已收录观点。每位博主的股票观点保留美东日期与 YouTube 原视频来源。",
    ],
    [
      `Finance creator stock opinions${page > 1 ? " — Page " + page : ""} | Kolvex`,
      "Read the latest recorded US stock opinions from finance creators without signing in. Every opinion keeps its New York date and links to the original YouTube video.",
    ],
  );
}

export default async function CreatorsPage({ params }: Props) {
  const path = params.english ? "/en/creators" : "/creators";
  const page = publicPage(params.page);
  if (!page) notFound();
  if (params.page === "1") permanentRedirect(path);
  const data = await getPublicOpinions();
  const creators = (data?.creators || []).filter(
    (creator) => validChannelId(creator.channel_id) && creator.total_opinions > 0,
  );
  const offset = (page - 1) * PUBLIC_PAGE_SIZE;
  if (page > 1 && offset >= creators.length) notFound();
  return (
    <>
      <ReadingHeading title={<ReadingText en="Creator opinions" zh="博主观点" />} />
      <Link
        href="/creators/rankings"
        className="mb-6 inline-block font-semibold text-foreground underline-offset-4 hover:underline"
      >
        <ReadingText en="Creator track records →" zh="查看博主方向命中率排行 →" />
      </Link>
      <ReadingSectionHeading
        title={<ReadingText en="Listed creators" zh="已收录博主" />}
        count={creators.length}
      />
      <CreatorDirectory creators={creators.slice(offset, offset + PUBLIC_PAGE_SIZE)} />
      {!creators.length && (
        <p className="py-12 text-muted-foreground">
          <ReadingText
            en="No creator opinions have been recorded yet."
            zh="暂时没有已收录的博主观点。"
          />
        </p>
      )}
      <ReadingPagination page={page} total={creators.length} size={PUBLIC_PAGE_SIZE} path={path} />
    </>
  );
}
