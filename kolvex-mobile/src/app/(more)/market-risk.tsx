import { useState } from "react";
import { View } from "react-native";
import { MarketRiskDashboard } from "../../components/MarketRiskDashboard";
import {
  Page,
  Failure,
  LoadingStatus,
  Skeleton,
  phone,
} from "../../components/UI";
import {
  marketRiskLatest,
  marketRiskHistory,
  type HistoryRange,
} from "../../lib/marketRisk";
import { useResource } from "../../lib/useResource";

export default function MarketRiskScreen() {
  const [range, setRange] = useState<HistoryRange>("1Y");
  const latest = useResource("market-risk-latest:0", marketRiskLatest, 30_000, {
    cache: true,
  });
  const history = useResource(
    `market-risk-history:${range}`,
    (signal) => marketRiskHistory(range, signal),
    30_000,
    { cache: true },
  );
  return (
    <Page
      title="市场风险"
      beta
      refreshing={latest.loading}
      onRefresh={() => {
        latest.refresh();
        history.refresh();
      }}
    >
      {!!latest.error && (
        <Failure message={latest.error} retry={latest.refresh} />
      )}
      {latest.loading && !latest.data && (
        <LoadingStatus label="正在加载市场风险">
          <View style={{ gap: phone(32) }}>
            <Skeleton height={320} />
            <Skeleton height={180} />
            <Skeleton height={420} />
          </View>
        </LoadingStatus>
      )}
      {latest.data && (
        <MarketRiskDashboard
          latest={latest.data}
          stale={!!latest.error}
          history={history}
          range={range}
          onRangeChange={setRange}
        />
      )}
    </Page>
  );
}
