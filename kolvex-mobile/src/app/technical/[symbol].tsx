import { useLocalSearchParams } from "expo-router";
import { TechnicalChartWorkspace } from "../../components/TechnicalChartWorkspace";
import { Copy, Page } from "../../components/UI";
import { isSymbol } from "../../lib/models";

export default function Technical() {
  const { symbol: param } = useLocalSearchParams<{ symbol: string }>();
  const symbol = (param || "").toUpperCase();
  return isSymbol(symbol) ? (
    <TechnicalChartWorkspace key={symbol} symbol={symbol} />
  ) : (
    <Page title="技术图表">
      <Copy>股票代码无效。</Copy>
    </Page>
  );
}
