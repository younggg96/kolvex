import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { MarketRiskDashboard } from "../../components/MarketRiskDashboard";
import {
  Button,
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
import { useDesktop } from "../../lib/layout";
import { useResource } from "../../lib/useResource";

export default function MarketRiskScreen() {
  const desktop = useDesktop();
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
      // The Web lists the CTA trend model beside market risk in its menu; the desktop sidebar has it,
      // and on phones it is reached from here.
      actions={
        desktop ? undefined : (
          <Button size="sm" onPress={() => router.push("/cta")}>
            CTA 仓位
          </Button>
        )
      }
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
