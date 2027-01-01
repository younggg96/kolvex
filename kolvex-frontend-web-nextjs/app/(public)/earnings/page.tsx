import { getEarningsCalendar, getUpcomingEarnings } from "@/lib/publicContent";
import { readingMetadata } from "@/lib/publicSeo";
import { ReadingHeading, ReadingText } from "@/components/public/ReadingElements";
import { EarningsAgenda } from "@/components/public/Earnings";
export const metadata = readingMetadata(
  "未来四周美股财报日历与公司财报历史 | Kolvex",
  "按美东日期查看美股财报、盘前盘后时间与原始来源，核对往期 EPS 与股价表现。",
  "/earnings",
);
export default async function Page() {
  const [calendar, upcoming] = await Promise.all([getEarningsCalendar(), getUpcomingEarnings()]);
  if (!calendar) throw new Error("Calendar unavailable");
  return (
    <>
      <ReadingHeading title={<ReadingText zh="美股财报日历" en="Earnings calendar" />}>
        <ReadingText
          zh="按美东日期排列，收录市值 100 亿美元以上的美股和热门主题股票。点击带箭头的代码查看往期财报。"
          en="Companies worth $10B or more and stocks in popular themes, by Eastern date. Select a ticker with an arrow for past releases."
        />
      </ReadingHeading>
      <EarningsAgenda data={calendar} upcoming={upcoming} />
    </>
  );
}
