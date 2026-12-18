import { getEarningsCalendar } from "@/lib/publicContent";
import { readingMetadata } from "@/lib/publicSeo";
import { ReadingHeading, ReadingText } from "@/components/public/ReadingElements";
import { EarningsAgenda } from "@/components/public/Earnings";
export const metadata = readingMetadata(
  "本周美股财报日历与公司财报历史 | Kolvex",
  "按美东日期查看美股财报、盘前盘后时间与原始来源，核对往期 EPS 与股价表现。",
  "/earnings",
);
export default async function Page() {
  const calendar = await getEarningsCalendar();
  if (!calendar) throw new Error("Calendar unavailable");
  return (
    <>
      <ReadingHeading title={<ReadingText zh="美股财报日历" en="Earnings calendar" />}>
        <ReadingText
          zh="按美东日期排列，仅收录已公开的日程。点击股票代码查看往期财报。"
          en="Published events in Eastern time. Select a ticker for past releases."
        />
      </ReadingHeading>
      <EarningsAgenda data={calendar} />
    </>
  );
}
