import { router } from "expo-router";
import { View } from "react-native";
import { withSign } from "../lib/format";
import {
  marketRiskLatest,
  RISK_LEVEL_LABELS,
  RISK_STAGE_LABELS,
  type RiskLevel,
  type RiskStage,
} from "../lib/marketRisk";
import { useTheme } from "../lib/theme";
import { useResource } from "../lib/useResource";
import { Button, Copy, Glass, Skeleton, styles } from "./UI";

export function MarketRiskCard({ revision }: { revision: number }) {
  const t = useTheme();
  const r = useResource(
    `market-risk-latest:${revision}`,
    marketRiskLatest,
    30_000,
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
        <Button size="sm" onPress={() => router.push("/market-risk")}>
          查看详情
        </Button>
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
                    {RISK_LEVEL_LABELS[score.level][1]}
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
                      {RISK_STAGE_LABELS[data.stage.current][1]}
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
