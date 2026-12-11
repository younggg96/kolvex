// The Web's MarketRiskCard (components/decision/MarketRiskCard.tsx): the market stress
// score, its level and stage, for the Markets rail. The app has no market risk page yet,
// so the card has no link out.
import { View } from "react-native";
import { withSign } from "../lib/format";
import { apiRequest } from "../lib/http";
import { useTheme } from "../lib/theme";
import { useResource } from "../lib/useResource";
import { Button, Copy, Glass, Skeleton, styles } from "./UI";

type RiskLevel = "low" | "moderate" | "elevated" | "high" | "extreme";
type RiskStage =
  | "stable"
  | "stress_build_up"
  | "stress_acceleration"
  | "post_stress_normalization";
type Latest = {
  as_of: string;
  score: { value: number; previous_value: number | null; level: RiskLevel };
  stage: { current: RiskStage };
};

const LEVELS: Record<RiskLevel, string> = {
  low: "低",
  moderate: "中等",
  elevated: "偏高",
  high: "高",
  extreme: "极高",
};
const STAGES: Record<RiskStage, string> = {
  stable: "平稳",
  stress_build_up: "压力积累",
  stress_acceleration: "压力加速",
  post_stress_normalization: "压力后修复",
};

export function MarketRiskCard({ revision }: { revision: number }) {
  const t = useTheme();
  const r = useResource(
    `market-risk-latest:${revision}`,
    (signal) =>
      apiRequest<Latest>("/market-risk/latest", {
        signal,
        authenticated: true,
        timeout: 30_000,
      }),
    15_000,
    { cache: true },
  );
  // Text always accompanies the colour (the Web's levelTone / stageTone).
  const levelColor = (level: RiskLevel) =>
    level === "low"
      ? t.accent
      : level === "moderate"
        ? t.secondary
        : level === "elevated"
          ? t.warning
          : t.negative;
  const stageColor = (stage: RiskStage) =>
    stage === "stable"
      ? t.accent
      : stage === "stress_build_up"
        ? t.warning
        : stage === "stress_acceleration"
          ? t.negative
          : t.secondary;
  const data = r.data;
  const score = data?.score;
  const change =
    score && score.previous_value != null
      ? score.value - score.previous_value
      : null;
  return (
    <View style={{ gap: 12 }}>
      <View style={[styles.row, { minHeight: 36 }]}>
        <Copy size={18} bold>
          市场风险指标
        </Copy>
      </View>
      <Glass clear style={{ padding: 16, gap: 12 }}>
        {r.loading && !data ? (
          <View style={{ gap: 12 }}>
            <Skeleton width={144} height={40} />
            <Skeleton height={16} />
            <Skeleton height={16} />
          </View>
        ) : (
          <>
            {r.error ? (
              <View accessibilityRole="alert" style={{ gap: 8 }}>
                <Copy size={14} muted>
                  {data
                    ? "暂时无法刷新，正在显示上次读取的评分。"
                    : "暂时无法加载市场风险。"}
                </Copy>
                <View style={{ alignSelf: "flex-start" }}>
                  <Button size="sm" onPress={r.refresh}>
                    重试
                  </Button>
                </View>
              </View>
            ) : null}
            {data && score ? (
              <>
                <View
                  style={{
                    flexDirection: "row",
                    flexWrap: "wrap",
                    alignItems: "baseline",
                    columnGap: 12,
                  }}
                >
                  <View
                    style={{ flexDirection: "row", alignItems: "baseline" }}
                  >
                    <Copy
                      size={36}
                      bold
                      localize={false}
                      color={levelColor(score.level)}
                    >
                      {score.value.toFixed(1)}
                    </Copy>
                    <Copy size={14} muted localize={false}>
                      {" / 100"}
                    </Copy>
                  </View>
                  <Copy size={14} bold color={levelColor(score.level)}>
                    {LEVELS[score.level]}
                  </Copy>
                  {change != null && (
                    <Copy size={12} muted localize={false}>
                      {withSign(change, (m) => m.toFixed(1), { digits: 1 })}
                    </Copy>
                  )}
                </View>
                <View
                  style={{
                    gap: 6,
                    paddingTop: 12,
                    borderTopWidth: 1,
                    borderColor: t.border,
                  }}
                >
                  <View style={styles.row}>
                    <Copy size={14} muted>
                      阶段
                    </Copy>
                    <Copy size={14} bold color={stageColor(data.stage.current)}>
                      {STAGES[data.stage.current]}
                    </Copy>
                  </View>
                  <View style={styles.row}>
                    <Copy size={14} muted>
                      数据日期
                    </Copy>
                    <Copy size={14} localize={false}>
                      {data.as_of.slice(0, 10)}
                    </Copy>
                  </View>
                </View>
              </>
            ) : null}
          </>
        )}
      </Glass>
    </View>
  );
}
