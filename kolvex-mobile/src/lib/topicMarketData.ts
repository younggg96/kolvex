// Copied from the Web's lib/topicMarketData.ts (docs/topic-market-data.md); the parity test
// compares TOPIC_MARKET_DATA, indicatorFacts and fedWatchFact. The App's macro snapshot type
// lives in featureApi (`Macro`), and the macro page is /macro, so MACRO_TAB_HREF is not copied.
import type { Indicator } from "./featureApi";
import type { FedWatchSnapshot } from "./fedwatch";

type EconomicSnapshot = { indicators: Indicator[] };
/**
 * Which existing macro data sits next to a topic's creator views. Topics not listed here show
 * none: no nearby series is substituted. See docs/topic-market-data.md.
 */
export const TOPIC_MARKET_DATA: Record<
  string,
  { source: "fedwatch" } | { source: "indicators"; ids: string[] }
> = {
  fed_policy: { source: "fedwatch" },
  treasury_yields: { source: "indicators", ids: ["us10y", "us2y", "spread"] },
  inflation: { source: "indicators", ids: ["cpi", "core_cpi"] },
  labor: { source: "indicators", ids: ["unemployment", "payrolls"] },
  growth: { source: "indicators", ids: ["gdp"] },
};

export type IndicatorFact = Pick<
  Indicator,
  | "id"
  | "name_zh"
  | "name_en"
  | "unit"
  | "change_unit"
  | "frequency"
  | "value"
  | "change"
  | "period"
> & { stale: boolean };

/** The topic's indicators in mapping order; ones without a current value are left out. */
export function indicatorFacts(
  snapshot: EconomicSnapshot | null | undefined,
  ids: string[],
): IndicatorFact[] {
  const byId = new Map(
    (snapshot?.indicators ?? []).map((item) => [item.id, item]),
  );
  return ids.flatMap((id) => {
    const item = byId.get(id);
    if (
      !item ||
      item.status === "unavailable" ||
      item.value === null ||
      !Number.isFinite(item.value)
    )
      return [];
    return [
      {
        id: item.id,
        name_zh: item.name_zh,
        name_en: item.name_en,
        unit: item.unit,
        change_unit: item.change_unit,
        frequency: item.frequency,
        value: item.value,
        change:
          item.change !== null && Number.isFinite(item.change)
            ? item.change
            : null,
        period: item.period,
        stale: item.status === "stale",
      },
    ];
  });
}

export interface FedWatchFact {
  meeting_date: string;
  cut: number;
  unchanged: number;
  /** Shown only when the market prices some chance of a hike. */
  hike: number | null;
  as_of: string | null;
  stale: boolean;
}

/** Next-meeting odds, or null when the snapshot has none to show. */
export function fedWatchFact(
  snapshot: FedWatchSnapshot | null | undefined,
): FedWatchFact | null {
  const odds = snapshot?.probabilities;
  if (!snapshot || !odds || !snapshot.meeting_date) return null;
  if (snapshot.status !== "ready" && snapshot.status !== "stale") return null;
  if (![odds.cut, odds.unchanged, odds.hike].every(Number.isFinite))
    return null;
  return {
    meeting_date: snapshot.meeting_date,
    cut: odds.cut,
    unchanged: odds.unchanged,
    hike: odds.hike > 0 ? odds.hike : null,
    as_of: snapshot.as_of,
    stale: snapshot.status === "stale",
  };
}
