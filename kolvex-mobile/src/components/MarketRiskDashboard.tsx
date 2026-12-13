import { type ReactNode, useState } from "react";
import { Pressable, View } from "react-native";
import Svg, { Circle, Line, Polyline, Rect } from "react-native-svg";
import { withSign } from "../lib/format";
import { useText } from "../lib/i18n";
import { useContentDimensions } from "../lib/layout";
import {
  HISTORY_RANGES,
  RISK_LEVEL_LABELS,
  RISK_STAGE_LABELS,
  STAGE_ORDER,
  formatMetric,
  levelTone,
  metricChange,
  stageTone,
  stageSpans,
  statusTone,
  termStructureShape,
  type HistoryRange,
  type MarketRiskHistory,
  type MarketRiskLatest,
  type MetricRow,
  type RiskStage,
} from "../lib/marketRisk";
import { useTheme } from "../lib/theme";
import { Filters } from "./Content";
import { Copy, Failure, Glass, LoadingStatus, Skeleton } from "./UI";

const STAGE_WEIGHT: Record<RiskStage, number> = {
  stable: 0.1,
  post_stress_normalization: 0.18,
  stress_build_up: 0.28,
  stress_acceleration: 0.42,
};
const STAGE_COPY: Record<RiskStage, string> = {
  stable: "没有持续、广泛的压力信号。",
  stress_build_up: "风险指标明显升高。",
  stress_acceleration: "多个压力指标同时处于高位。",
  post_stress_normalization: "压力正从近期高点回落。",
};
const FRESHNESS = { fresh: "日终", delayed: "待更新", stale: "已过期" };
const METRIC_STATUS = {
  normal: "正常",
  watch: "观察",
  elevated: "偏高",
  critical: "警戒",
};
const RULES: Record<string, string> = {
  "RISK-001": "波动率压力",
  "RISK-002": "期限结构倒挂",
  "RISK-003": "短期波动率压力",
  "RISK-004": "Put/Call 扩散",
  "RECOVERY-001": "VVIX 回到警戒线下",
  "RECOVERY-002": "期限结构恢复正常",
  "RECOVERY-003": "短期压力缓解",
  "RECOVERY-004": "评分从高点回落",
};
const CHECK_STATUS = {
  triggered: "已触发",
  not_triggered: "未触发",
  pending_confirmation: "待确认",
  insufficient_data: "数据不足",
  disabled: "未启用",
};
const METRIC_NAMES: Record<string, string> = {
  vix: "VIX",
  vvix: "VVIX",
  vix9d: "VIX9D",
  vix3m: "VIX3M",
  vix9d_vix_ratio: "VIX9D / VIX",
  vix_vix3m_ratio: "VIX / VIX3M",
};

function useTones() {
  const t = useTheme();
  return {
    positive: t.chartUp,
    negative: t.negative,
    warning: t.warning,
    muted: t.secondary,
  };
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Glass clear style={{ flex: 1, minWidth: 0, padding: 18, gap: 14 }}>
      <Copy size={16} bold>
        {title}
      </Copy>
      {children}
    </Glass>
  );
}

export function MarketRiskDashboard({
  latest,
  stale,
  history,
  range,
  onRangeChange,
}: {
  latest: MarketRiskLatest;
  stale: boolean;
  history: {
    data?: MarketRiskHistory;
    loading: boolean;
    error?: string;
    refresh: () => void;
  };
  range: HistoryRange;
  onRangeChange: (range: HistoryRange) => void;
}) {
  const t = useTheme();
  const text = useText();
  const tones = useTones();
  const { width } = useContentDimensions();
  const columns = width >= 720 ? "row" : "column";
  const { score, stage, metrics } = latest;
  const scoreColor = tones[levelTone(score.level)];
  const stageColor = tones[stageTone(stage.current)];
  const sourceErrors = Object.keys(latest.source_errors);
  const percentAt = (score: number): `${number}%` =>
    `${Math.min(100, Math.max(0, score))}%`;
  const checkGroups = [
    ["escalation", "风险升级"],
    ["recovery", "修复检查"],
  ] as const;

  return (
    <View style={{ gap: 24 }}>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          gap: 10,
          alignItems: "center",
        }}
      >
        <Copy size={13} bold color={stale ? t.warning : t.secondary}>
          {stale ? "已过期" : FRESHNESS[latest.freshness]}
        </Copy>
        <Copy size={13} muted localize={false}>
          {`${text("数据日期")} ${latest.as_of.slice(0, 10)}`}
        </Copy>
        {latest.data_source === "live" && (
          <Copy size={13} muted>
            直接读取 Cboe
          </Copy>
        )}
        {latest.unscored_latest_date && (
          <Copy size={13} color={t.warning} localize={false}>
            {`${latest.unscored_latest_date.slice(0, 10)} · ${text("数据不全，未评分")}`}
          </Copy>
        )}
        {!!sourceErrors.length && (
          <Copy size={13} color={t.negative} localize={false}>
            {`${text("来源失败")} · ${sourceErrors.map((key) => METRIC_NAMES[key] ?? key).join(", ")}`}
          </Copy>
        )}
      </View>
      <Glass clear style={{ flexDirection: columns }}>
        <View
          style={{
            flex: columns === "row" ? 1 : undefined,
            minWidth: 0,
            padding: 20,
            gap: 14,
          }}
        >
          <Copy size={16} bold>
            市场压力评分
          </Copy>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: 10,
              alignItems: "baseline",
            }}
          >
            <Copy size={44} bold color={scoreColor} localize={false}>
              {score.value.toFixed(1)}
            </Copy>
            <Copy bold color={scoreColor}>
              {RISK_LEVEL_LABELS[score.level][1]}
            </Copy>
            {score.previous_value != null && (
              <Copy size={13} muted localize={false}>
                {withSign(
                  score.value - score.previous_value,
                  (v) => v.toFixed(1),
                  { digits: 1 },
                )}
              </Copy>
            )}
          </View>
          {score.confidence === "partial" && (
            <Copy size={13} color={t.warning} localize={false}>
              {`${text("部分评分")} · ${Math.round(score.coverage * 100)}%`}
            </Copy>
          )}
          <View style={{ paddingVertical: 4 }}>
            <View
              style={{
                flexDirection: "row",
                gap: 1,
                height: 9,
                overflow: "hidden",
                borderRadius: 5,
              }}
            >
              {[40, 20, 15, 15, 10].map((size, index) => (
                <View
                  key={index}
                  style={{
                    flex: size,
                    backgroundColor: t.text,
                    opacity: [0.07, 0.12, 0.2, 0.3, 0.42][index],
                  }}
                />
              ))}
            </View>
            {score.previous_value != null && (
              <View
                style={{
                  position: "absolute",
                  left: percentAt(score.previous_value),
                  top: 1,
                  height: 15,
                  width: 2,
                  backgroundColor: t.secondary,
                }}
              />
            )}
            <View
              style={{
                position: "absolute",
                left: percentAt(score.value),
                top: 0,
                height: 17,
                width: 4,
                borderRadius: 2,
                backgroundColor: scoreColor,
                transform: [{ translateX: -2 }],
              }}
            />
            <View style={{ height: 18, marginTop: 5 }}>
              {[0, 40, 60, 75, 90, 100].map((tick) => (
                <View
                  key={tick}
                  style={{
                    position: "absolute",
                    left: tick === 100 ? undefined : percentAt(tick),
                    right: tick === 100 ? 0 : undefined,
                    transform:
                      tick > 0 && tick < 100 ? [{ translateX: -6 }] : undefined,
                  }}
                >
                  <Copy size={10} muted localize={false}>
                    {tick}
                  </Copy>
                </View>
              ))}
            </View>
          </View>
          <View style={{ gap: 8 }}>
            <RiskRow
              cells={[text("指标"), text("权重"), text("分位"), text("贡献")]}
              muted
            />
            {[...score.components]
              .sort((a, b) => b.contribution - a.contribution)
              .map((part) => (
                <RiskRow
                  key={part.metric_key}
                  cells={[
                    METRIC_NAMES[part.metric_key] ?? part.metric_key,
                    `${Math.round(part.weight * 100)}%`,
                    part.percentile.toFixed(0),
                    withSign(part.contribution, (value) => value.toFixed(1), {
                      digits: 1,
                    }),
                  ]}
                />
              ))}
          </View>
        </View>
        <View
          style={{
            flex: columns === "row" ? 1 : undefined,
            minWidth: 0,
            padding: 20,
            gap: 14,
            borderColor: t.border,
            borderLeftWidth: columns === "row" ? 1 : 0,
            borderTopWidth: columns === "column" ? 1 : 0,
          }}
        >
          <Copy size={16} bold>
            风险阶段
          </Copy>
          <Copy size={32} bold color={stageColor}>
            {RISK_STAGE_LABELS[stage.current][1]}
          </Copy>
          <Copy size={14} muted>
            {STAGE_COPY[stage.current]}
          </Copy>
          <Copy size={13} muted localize={false}>
            {`${text("开始日期")} ${stage.since.slice(0, 10)}`}
          </Copy>
          {stage.pending && (
            <Copy size={13} color={t.warning} localize={false}>
              {`${text("待确认")} · ${text(RISK_STAGE_LABELS[stage.pending][1])} · ${stage.pending_sessions} / ${stage.sessions_to_confirm ?? "—"}`}
            </Copy>
          )}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {STAGE_ORDER.map((key) => (
              <View
                key={key}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 5,
                  borderRadius: 14,
                  backgroundColor:
                    key === stage.current ? t.tint : "transparent",
                }}
              >
                <Copy
                  size={12}
                  bold={key === stage.current}
                  muted={key !== stage.current}
                >
                  {RISK_STAGE_LABELS[key][1]}
                </Copy>
              </View>
            ))}
          </View>
        </View>
      </Glass>
      <StageTimeline latest={latest} />
      <View style={{ flexDirection: columns, gap: 16 }}>
        <TermStructure metrics={metrics} />
        <Panel title="风险指标">
          {metrics.map((metric) => (
            <Metric key={metric.metric_key} metric={metric} />
          ))}
        </Panel>
      </View>
      <View style={{ flexDirection: columns, gap: 16 }}>
        {checkGroups.map(([key, title]) => (
          <Panel key={key} title={title}>
            {latest.checklist
              .filter((item) => item.rule_type === key)
              .map((item) => (
                <View
                  key={item.rule_key}
                  style={{
                    flexDirection: "row",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Copy size={13}>
                      {RULES[item.rule_key] ?? item.rule_key}
                    </Copy>
                  </View>
                  <Copy
                    size={12}
                    color={
                      item.status === "triggered"
                        ? key === "escalation"
                          ? t.negative
                          : t.chartUp
                        : t.secondary
                    }
                  >
                    {CHECK_STATUS[item.status]}
                  </Copy>
                </View>
              ))}
          </Panel>
        ))}
      </View>
      <Panel title="评分历史">
        <Filters
          size="sm"
          values={HISTORY_RANGES.map((key) => [key, key] as const)}
          value={range}
          onChange={(value) => onRangeChange(value as HistoryRange)}
        />
        {!!history.error && (
          <Failure message={history.error} retry={history.refresh} />
        )}
        {history.data?.points.length ? (
          <HistoryChart key={range} data={history.data} />
        ) : history.loading ? (
          <LoadingStatus label="正在加载历史">
            <Skeleton height={200} />
          </LoadingStatus>
        ) : (
          !history.error && <Copy muted>暂无历史评分。</Copy>
        )}
      </Panel>
      <View style={{ gap: 4 }}>
        <Copy size={12} muted>
          评分反映市场波动压力，不代表下跌概率，也不构成投资建议。
        </Copy>
        <Copy size={12} muted localize={false}>
          {`${text("Cboe 日终收盘")} · ${latest.as_of.slice(0, 10)} · ${text("模型")} ${latest.model_version}`}
        </Copy>
      </View>
    </View>
  );
}

function RiskRow({ cells, muted }: { cells: string[]; muted?: boolean }) {
  return (
    <View style={{ flexDirection: "row", gap: 6 }}>
      {cells.map((cell, index) => (
        <View
          key={index}
          style={{
            flex: index === 0 ? 2 : 1,
            alignItems: index === 0 ? "flex-start" : "flex-end",
          }}
        >
          <Copy
            size={12}
            bold={!muted && index === 0}
            muted={muted}
            localize={false}
          >
            {cell}
          </Copy>
        </View>
      ))}
    </View>
  );
}

function Metric({ metric }: { metric: MetricRow }) {
  const t = useTheme();
  const tones = useTones();
  const change = metricChange(metric);
  const digits = metric.unit === "ratio" ? 3 : 2;
  return (
    <View style={{ gap: 6 }}>
      <View
        style={{
          flexDirection: "row",
          gap: 8,
          justifyContent: "space-between",
          flexWrap: "wrap",
          alignItems: "baseline",
        }}
      >
        <Copy size={13} bold localize={false}>
          {METRIC_NAMES[metric.metric_key] ?? metric.source_symbol}
        </Copy>
        <Copy size={14} bold localize={false}>
          {formatMetric(metric.value, metric.unit)}
        </Copy>
        <Copy size={12} muted localize={false}>
          {change === null
            ? "—"
            : withSign(change, (value) => value.toFixed(digits), { digits })}
        </Copy>
        <Copy size={12} color={tones[statusTone(metric.status)]}>
          {metric.status ? METRIC_STATUS[metric.status] : "—"}
        </Copy>
      </View>
      {metric.quality === "suspect" && (
        <Copy size={12} color={t.warning}>
          数据质量待确认
        </Copy>
      )}
    </View>
  );
}

function StageTimeline({ latest }: { latest: MarketRiskLatest }) {
  const t = useTheme();
  const text = useText();
  const tones = useTones();
  const events = [...latest.recent_events].sort((a, b) =>
    a.effective_date.localeCompare(b.effective_date),
  );
  const asOf = Date.parse(latest.as_of);
  const phases = events.length
    ? events
    : [{ effective_date: latest.stage.since, new_stage: latest.stage.current }];
  return (
    <View style={{ gap: 8 }}>
      <Copy size={13} bold>
        阶段时间线
      </Copy>
      <View
        style={{
          flexDirection: "row",
          minHeight: 24,
          overflow: "hidden",
          borderRadius: 7,
          gap: 1,
        }}
      >
        {phases.map((event, index) => {
          const end = phases[index + 1]?.effective_date;
          const days = Math.max(
            1,
            ((end ? Date.parse(end) : asOf + 86_400_000) -
              Date.parse(event.effective_date)) /
              86_400_000,
          );
          const current = index === phases.length - 1;
          return (
            <View
              key={event.effective_date}
              accessible
              accessibilityLabel={`${event.effective_date} · ${text(RISK_STAGE_LABELS[event.new_stage][1])}`}
              style={{
                flex: days,
                backgroundColor: current
                  ? tones[stageTone(event.new_stage)]
                  : t.text,
                opacity: current ? 0.6 : STAGE_WEIGHT[event.new_stage],
              }}
            />
          );
        })}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Copy size={11} muted localize={false}>
          {phases[0].effective_date}
        </Copy>
        <Copy size={11} muted localize={false}>
          {latest.as_of}
        </Copy>
      </View>
    </View>
  );
}

function TermStructure({ metrics }: { metrics: MetricRow[] }) {
  const t = useTheme();
  const labels = ["VIX9D", "VIX", "VIX3M"];
  const values = labels.map(
    (label) =>
      metrics.find((metric) => metric.metric_key === label.toLowerCase())
        ?.value ?? null,
  );
  const available = values.filter((value): value is number => value !== null);
  const min = Math.min(...available);
  const span = Math.max(1, Math.max(...available) - min);
  const xs = [25, 150, 275];
  const ys = values.map((value) =>
    value === null ? null : 92 - ((value - min) / span) * 68,
  );
  const shape = termStructureShape(values[1], values[2]);
  const descriptions = {
    contango: "期限结构正常",
    backwardation: "期限结构倒挂",
    flat: "期限结构持平",
  };
  return (
    <Panel title="期限结构">
      {available.length ? (
        <>
          <Svg width="100%" height={110} viewBox="0 0 300 110">
            {[24, 58, 92].map((y) => (
              <Line key={y} x1={25} x2={275} y1={y} y2={y} stroke={t.border} />
            ))}
            {ys.map((y, index) => {
              const next = ys[index + 1];
              return y === null ? null : (
                <ReactPoint
                  key={labels[index]}
                  x={xs[index]}
                  y={y}
                  nextX={xs[index + 1]}
                  nextY={next}
                  color={t.text}
                />
              );
            })}
          </Svg>
          <View
            style={{ flexDirection: "row", justifyContent: "space-between" }}
          >
            {labels.map((label, index) => (
              <Copy
                key={label}
                size={11}
                muted
                localize={false}
              >{`${label} · ${formatMetric(values[index], "index_points")}`}</Copy>
            ))}
          </View>
        </>
      ) : (
        <Copy muted>暂无波动率数据。</Copy>
      )}
      {shape && (
        <Copy size={13} muted>
          {descriptions[shape]}
        </Copy>
      )}
    </Panel>
  );
}

function ReactPoint({
  x,
  y,
  nextX,
  nextY,
  color,
}: {
  x: number;
  y: number;
  nextX?: number;
  nextY?: number | null;
  color: string;
}) {
  return (
    <>
      {nextY != null && (
        <Line
          x1={x}
          x2={nextX}
          y1={y}
          y2={nextY}
          stroke={color}
          strokeWidth={2}
        />
      )}
      <Circle cx={x} cy={y} r={4} fill={color} />
    </>
  );
}

function HistoryChart({ data }: { data: MarketRiskHistory }) {
  const t = useTheme();
  const text = useText();
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<number>();
  const { points } = data;
  const spans = stageSpans(points);
  const indexForDate = new Map(
    points.map((point, index) => [point.date, index]),
  );
  const active = Math.min(picked ?? points.length - 1, points.length - 1);
  const current = points[active];
  const gutter = 2;
  const height = 180;
  const plotWidth = Math.max(1, width - gutter * 2);
  const x = (index: number) =>
    gutter + (index * plotWidth) / Math.max(1, points.length - 1);
  const y = (value: number) =>
    height - 4 - (Math.min(100, Math.max(0, value)) / 100) * (height - 8);
  return (
    <>
      <Copy size={13} bold localize={false}>
        {`${current.date} · ${current.score.toFixed(1)} · ${text(RISK_STAGE_LABELS[current.stage][1])}`}
      </Copy>
      <View style={{ flexDirection: "row", gap: 6 }}>
        <View style={{ justifyContent: "space-between" }}>
          {[100, 75, 50, 25, 0].map((value) => (
            <Copy key={value} size={10} muted localize={false}>
              {value}
            </Copy>
          ))}
        </View>
        <Pressable
          style={{ flex: 1, height }}
          onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
          onPress={(event) =>
            setPicked(
              Math.max(
                0,
                Math.min(
                  points.length - 1,
                  Math.round(
                    ((event.nativeEvent.locationX - gutter) / plotWidth) *
                      (points.length - 1),
                  ),
                ),
              ),
            )
          }
          accessibilityRole="adjustable"
          accessibilityLabel={text("评分历史")}
          accessibilityValue={{
            text: `${current.date}, ${current.score.toFixed(1)}`,
          }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(event) => {
            const next =
              active + (event.nativeEvent.actionName === "increment" ? 1 : -1);
            setPicked(Math.max(0, Math.min(points.length - 1, next)));
          }}
        >
          {width > 0 && (
            <View pointerEvents="none">
              <Svg width={width} height={height}>
                {spans.map(({ start, end, stage }) => {
                  const first = indexForDate.get(start)!;
                  const last = indexForDate.get(end)!;
                  return (
                    <Rect
                      key={start}
                      x={x(first)}
                      y={4}
                      width={
                        points.length === 1
                          ? plotWidth
                          : Math.max(
                              1,
                              x(Math.min(last + 1, points.length - 1)) -
                                x(first),
                            )
                      }
                      height={height - 8}
                      fill={t.text}
                      opacity={STAGE_WEIGHT[stage] / 3}
                    />
                  );
                })}
                {[100, 75, 50, 25, 0].map((value) => (
                  <Line
                    key={value}
                    x1={gutter}
                    x2={width - gutter}
                    y1={y(value)}
                    y2={y(value)}
                    stroke={t.border}
                  />
                ))}
                <Polyline
                  fill="none"
                  stroke={t.text}
                  strokeWidth={1.7}
                  points={points
                    .map((point, index) => `${x(index)},${y(point.score)}`)
                    .join(" ")}
                />
                <Line
                  x1={x(active)}
                  x2={x(active)}
                  y1={4}
                  y2={height - 4}
                  stroke={t.secondary}
                  strokeDasharray="3 3"
                />
                <Circle
                  cx={x(active)}
                  cy={y(current.score)}
                  r={4}
                  fill={t.text}
                />
              </Svg>
            </View>
          )}
        </Pressable>
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Copy size={11} muted localize={false}>
          {points[0].date}
        </Copy>
        <Copy size={11} muted localize={false}>
          {points[points.length - 1].date}
        </Copy>
      </View>
    </>
  );
}
