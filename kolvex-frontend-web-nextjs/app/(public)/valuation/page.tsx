import { localizedMetadata } from "@/lib/publicSeo";
import { ReadingHeading, ReadingText } from "@/components/public/ReadingElements";
import { FreeValuation } from "@/components/public/FreeValuation";
type Props = { params: { english?: boolean } };
export function generateMetadata({ params }: Props) {
  return localizedMetadata(
    params.english ? "/en/valuation" : "/valuation",
    [
      "免费美股估值计算器 · PE 与 PEG | Kolvex",
      "选一只美股，自动带出每股收益和现价，查看不同市盈率或 PEG 对应的每股价值。无需登录。",
    ],
    [
      "Free stock valuation calculator · P/E and PEG | Kolvex",
      "Pick a US stock to load its earnings and price, then see value per share at different P/E or PEG ratios. No login required.",
    ],
  );
}
export default function Valuation(_props: Props) {
  return (
    <>
      <ReadingHeading
        title={<ReadingText zh="免费美股估值计算器" en="Free stock valuation calculator" />}
      >
        <ReadingText
          zh="选一只股票，看看不同市盈率下每股值多少、比现价高还是低。"
          en="Pick a stock to see what a share is worth at different P/E ratios, and how that compares with today's price."
        />
      </ReadingHeading>
      <FreeValuation />
    </>
  );
}
