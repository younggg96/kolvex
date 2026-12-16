import { localizedMetadata } from "@/lib/publicSeo";
import { ReadingHeading, ReadingText } from "@/components/public/ReadingElements";
import { FreeValuation } from "@/components/public/FreeValuation";
type Props = { params: { english?: boolean } };
export function generateMetadata({ params }: Props) {
  return localizedMetadata(
    params.english ? "/en/valuation" : "/valuation",
    [
      "免费美股估值计算器 · PE 与 PEG | Kolvex",
      "输入每股收益和目标市盈率，或通过 PEG 与盈利增长率估算每股价值。无需登录。",
    ],
    [
      "Free stock valuation calculator · P/E and PEG | Kolvex",
      "Estimate value per share with trailing earnings, a target P/E or a PEG ratio and growth rate. No login required.",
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
          zh="用过去 12 个月每股收益和你设定的倍数估算每股价值。输入只在当前浏览器中计算，无需登录。"
          en="Estimate value per share from trailing 12-month earnings and your assumptions. Calculations stay in this browser. No sign-in required."
        />
      </ReadingHeading>
      <FreeValuation />
    </>
  );
}
