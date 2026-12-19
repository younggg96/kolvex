import { useLocalSearchParams } from "expo-router";
import { BackHeader } from "../../components/BackHeader";
import {
  IndustryHeatmap,
  useHeatmapIndustry,
} from "../../components/search/MarketHeatmap";
import { Page } from "../../components/UI";

/** One industry of the heatmap, opened from the full map or a link. */
export default function HeatmapIndustry() {
  const { industry: key } = useLocalSearchParams<{ industry: string }>();
  const { resource, period, industry, name } = useHeatmapIndustry(
    String(key ?? ""),
  );
  return (
    <Page
      title={name ?? "市场热力图"}
      titleLocalize={!name}
      floatingHeader={<BackHeader />}
      onRefresh={resource.refresh}
      refreshing={resource.loading && !!resource.data}
    >
      <IndustryHeatmap
        resource={resource}
        period={period}
        industry={industry}
      />
    </Page>
  );
}
