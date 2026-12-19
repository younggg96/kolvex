import { BackHeader } from "../../components/BackHeader";
import {
  FullHeatmap,
  useMarketHeatmap,
} from "../../components/search/MarketHeatmap";
import { Page } from "../../components/UI";

/** The Web's Heatmap tab: every industry, opened from Search's preview. */
export default function Heatmap() {
  const { resource, period } = useMarketHeatmap();
  return (
    <Page
      title="市场热力图"
      floatingHeader={<BackHeader />}
      onRefresh={resource.refresh}
      refreshing={resource.loading && !!resource.data}
    >
      <FullHeatmap resource={resource} period={period} />
    </Page>
  );
}
