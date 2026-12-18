import { useLocalSearchParams } from "expo-router";
import { BackHeader } from "../../components/BackHeader";
import {
  IndustryHeatmap,
  useHeatmapIndustry,
} from "../../components/search/MarketHeatmap";
import { Page } from "../../components/UI";

/** One industry of the Search tab's heatmap; Back returns to every industry. */
export default function HeatmapIndustry() {
  const { industry: key } = useLocalSearchParams<{ industry: string }>();
  const { resource, industry, name } = useHeatmapIndustry(String(key ?? ""));
  return (
    <Page
      title={name ?? "市场热力图"}
      titleLocalize={!name}
      floatingHeader={<BackHeader label="返回全部行业" />}
      onRefresh={resource.refresh}
      refreshing={resource.loading && !!resource.data}
    >
      <IndustryHeatmap resource={resource} industry={industry} />
    </Page>
  );
}
