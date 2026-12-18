import { getRankings } from "@/lib/publicContent";
import { readingMetadata } from "@/lib/publicSeo";
import {
  ReadingHeading,
  ReadingText,
  ReadingBackButton,
} from "@/components/public/ReadingElements";
import { PublicRankings, PendingRankings } from "@/components/public/PublicRankings";
export const metadata = readingMetadata(
  "美股博主方向命中率排行与历史观点 | Kolvex",
  "核对 YouTube 博主看多与看空观点发布后 7、30、90 个交易日的股价表现、相对 SPY 表现、回撤和原视频。",
  "/creators/rankings",
);
export default async function Page() {
  const data = await getRankings().catch(() => null);
  return (
    <>
      <div className="mb-5">
        <ReadingBackButton href="/creators" en="Creator opinions" zh="博主观点" />
      </div>
      <ReadingHeading title={<ReadingText en="Creator track records" zh="博主方向命中率排行" />}>
        <ReadingText
          en="How often did the stock move in the direction of an explicit YouTube call? Open each creator to check the original videos."
          zh="博主明确看多或看空后，股价有多少次与判断一致？展开每位博主可回看原视频。"
        />
      </ReadingHeading>
      {data ? <PublicRankings data={data} /> : <PendingRankings />}
    </>
  );
}
