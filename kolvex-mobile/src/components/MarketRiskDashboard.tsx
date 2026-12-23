import { SymbolView } from "expo-symbols";
import { type ComponentProps, type ReactNode, useState } from "react";
import { Pressable, View } from "react-native";
import Svg, {
  Circle,
  Line,
  Polygon,
  Polyline,
  Rect,
  Text as SvgText,
} from "react-native-svg";
import { financialFormat } from "../lib/financialFormat";
import { withSign } from "../lib/format";
import { useText } from "../lib/i18n";
import { useContentDimensions } from "../lib/layout";
import {
  HISTORY_RANGES,
  RISK_LEVEL_LABELS,
  RISK_STAGE_LABELS,
  STAGE_ORDER,
  daysBetween,
  formatMetric,
  levelTone,
  metricChange,
  stageSpans,
  stageStretches,
  stageTone,
  statusTone,
  termStructureShape,
  type ChecklistItem,
  type HistoryRange,
  type MarketRiskHistory,
  type MarketRiskLatest,
  type MetricRow,
  type RiskLevel,
  type RiskStage,
  type RiskTone as Tone,
} from "../lib/marketRisk";
import { useTheme } from "../lib/theme";
import { usePreferences } from "../state/Preferences";
import { Filters } from "./Content";
import { Copy, Failure, Glass, LoadingStatus, Skeleton, phone } from "./UI";

type Symbol = ComponentProps<typeof SymbolView>["name"];

// The Web's risk palette (components/market-risk/palette.ts): green / yellow / orange / red
// for calm → stressed, blue for recovery. Text always says which is which.
const STAGE_COPY: Record<RiskStage, string> = {
  stable: "没有持续、广泛的压力信号。",
  stress_build_up: "风险指标明显升高。",
  stress_acceleration: "多个压力指标同时处于高位。",
  post_stress_normalization: "压力正从近期高点回落。",
};
const STAGE_ICON: Record<RiskStage, Symbol> = {
  stable: {
    ios: "checkmark.shield",
    android: "verified_user",
    web: "verified_user",
  },
  stress_build_up: {
    ios: "chart.line.uptrend.xyaxis",
    android: "trending_up",
    web: "trending_up",
  },
  stress_acceleration: {
    ios: "exclamationmark.shield",
    android: "gpp_maybe",
    web: "gpp_maybe",
  },
  post_stress_normalization: {
    ios: "chart.line.downtrend.xyaxis",
    android: "trending_down",
    web: "trending_down",
  },
};
const WARNING_ICON: Symbol = {
  ios: "exclamationmark.triangle",
  android: "warning",
  web: "warning",
};
const FRESHNESS = { fresh: "日终", delayed: "待更新", stale: "已过期" };
const METRIC_STATUS = {
  normal: "正常",
  watch: "观察",
  elevated: "偏高",
  critical: "高压",
};
const STATUS_ORDER = ["normal", "watch", "elevated", "critical"] as const;
const BAND_TONES = ["positive", "warning", "elevated", "negative"] as const;
const METRIC_NAMES: Record<string, string> = {
  vix: "VIX",
  vvix: "VVIX",
  vix9d: "VIX9D",
  vix3m: "VIX3M",
  vix9d_vix_ratio: "VIX9D / VIX",
  vix_vix3m_ratio: "VIX / VIX3M",
};
const METRIC_MEANING: Record<string, string> = {
  vix: "标普 500 未来 30 天预期波动",
  vvix: "VIX 自身的波动，恐慌是否不稳定",
  vix9d: "未来 9 天预期波动",
  vix3m: "未来 3 个月预期波动",
  vix9d_vix_ratio: "9 天 ÷ 30 天，高于 1 表示短期更紧张",
  vix_vix3m_ratio: "30 天 ÷ 3 个月，高于 1 表示期限倒挂",
};
const DIMENSIONS: Record<string, string> = {
  volatility_level: "波动率水平",
  volatility_of_volatility: "波动率的波动",
  term_structure: "期限结构",
};
const CONDITIONS: Record<string, string> = {
  vix_above_28: "VIX 高于 28",
  vvix_above_110: "VVIX 高于 110",
  vix9d_vix_above_1: "VIX9D / VIX 高于 1",
  vix_vix3m_above_1: "VIX / VIX3M 高于 1",
};
const RULES: Record<string, readonly [string, string]> = {
  "RISK-001": ["波动率压力", "VIX > 28 且 VVIX > 110"],
  "RISK-002": ["期限结构倒挂", "VIX / VIX3M > 1"],
  "RISK-003": ["短期波动率压力", "VIX9D / VIX > 1"],
  "RISK-004": ["Put/Call 扩散", "v1.0 模型未纳入"],
  "RECOVERY-001": ["VVIX 回到警戒线下", "VVIX < 110"],
  "RECOVERY-002": ["期限结构恢复正常", "VIX / VIX3M < 1"],
  "RECOVERY-003": ["短期压力缓解", "VIX9D / VIX < 1"],
  "RECOVERY-004": ["评分从高点回落", "比近 20 个交易日高点低 15 分以上"],
};
const LEVEL_BANDS: { level: RiskLevel; from: number; to: number }[] = [
  { level: "low", from: 0, to: 40 },
  { level: "moderate", from: 40, to: 60 },
  { level: "elevated", from: 60, to: 75 },
  { level: "high", from: 75, to: 90 },
  { level: "extreme", from: 90, to: 100 },
];
const RANGE_LABELS: Record<HistoryRange, string> = {
  "1M": "1月",
  "3M": "3月",
  "6M": "6月",
  "1Y": "1年",
  "3Y": "3年",
  MAX: "全部",
};

const percentAt = (value: number): `${number}%` =>
  `${Math.min(100, Math.max(0, value))}%`;

/** A theme colour at the given opacity, for fills that carry text of their own. */
const fade = (hex: string, opacity: number) =>
  `${hex}${Math.round(opacity * 255)
    .toString(16)
    .padStart(2, "0")}`;

/** The Web's riskColor: each tone's text colour, muted text for "muted". */
function useTones(): Record<Tone, string> {
  const t = useTheme();
  return { ...t.risk, muted: t.secondary };
}

/** The Web's bandFill: the brighter fill behind a band, never under text. */
function bandFill(
  t: ReturnType<typeof useTheme>,
  tone: ReturnType<typeof levelTone>,
  opacity = 0.6,
) {
  return fade(t.risk[`${tone}Fill`], opacity);
}

/** Dates and the level / stage names, in the Web's wording for each language. */
function useLabels() {
  const { locale } = usePreferences();
  const { date } = financialFormat(locale);
  const index = locale === "en" ? 0 : 1;
  return {
    locale,
    date: (value: string | null | undefined, short = false) => {
      const full = value ? date(value.slice(0, 10)) : "—";
      return short ? full.replace(/^\d+年|, \d{4}$/g, "") : full;
    },
    level: (level: RiskLevel) => RISK_LEVEL_LABELS[level][index],
    stage: (stage: RiskStage) => RISK_STAGE_LABELS[stage][index],
  };
}

/** Heading with the Web's ⓘ: the note stays hidden until the icon is pressed. */
function InfoTitle({
  title,
  note,
  size = 16,
  children,
}: {
  title: string;
  note: string;
  size?: number;
  /** What sits at the right end of the heading row. */
  children?: ReactNode;
}) {
  const t = useTheme();
  const text = useText();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: phone(8) }}>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          columnGap: phone(12),
          rowGap: phone(6),
        }}
      >
        <View
          style={{ flexDirection: "row", alignItems: "center", gap: phone(6) }}
        >
          <Copy size={size} bold>
            {title}
          </Copy>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${text("说明")} · ${text(title)}`}
            accessibilityState={{ expanded: open }}
            hitSlop={12}
            onPress={() => setOpen((value) => !value)}
            style={{ padding: 2 }}
          >
            <SymbolView
              name={{ ios: "info.circle", android: "info", web: "info" }}
              size={14}
              tintColor={t.secondary}
            />
          </Pressable>
        </View>
        {children}
      </View>
      {open && (
        <Copy size={12} muted>
          {note}
        </Copy>
      )}
    </View>
  );
}

/** Outlined status pill in its tone's colour; the label names the status. */
function Chip({
  tone,
  icon,
  label,
}: {
  tone: Tone;
  icon?: Symbol;
  label: string;
}) {
  const color = useTones()[tone];
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: phone(4),
        borderRadius: 999,
        borderWidth: 1,
        borderColor: fade(color, 0.32),
        backgroundColor: fade(color, 0.08),
        paddingHorizontal: phone(8),
        paddingVertical: phone(1),
      }}
    >
      {icon && <SymbolView name={icon} size={13} tintColor={color} />}
      <Copy size={12} color={color}>
        {label}
      </Copy>
    </View>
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
  const { date } = useLabels();
  const { width } = useContentDimensions();
  const wide = width >= 720;
  return (
    <View style={{ gap: phone(32) }}>
      <DataStatus latest={latest} stale={stale} />
      {/* One panel split by a rule: the score and the stage it leads to are read together. */}
      <Split
        wide={wide}
        left={<ScoreCard latest={latest} />}
        right={<StageCard latest={latest} />}
      />
      <StageTimeline latest={latest} columns={wide ? 4 : 2} />
      <View style={{ flexDirection: wide ? "row" : "column", gap: phone(16) }}>
        <View style={{ flex: wide ? 5 : undefined, minWidth: 0 }}>
          <TermStructure latest={latest} />
        </View>
        <View style={{ flex: wide ? 7 : undefined, minWidth: 0 }}>
          <Metrics latest={latest} inline={width >= 560} />
        </View>
      </View>
      <View style={{ gap: phone(12) }}>
        <InfoTitle
          size={18}
          title="风险检查"
          note="每个交易日收盘后自动判定。连续两个交易日成立才算触发，只成立一天显示为待确认。"
        />
        <Split
          wide={wide}
          left={
            <Checks
              title="风险升级信号"
              items={latest.checklist.filter(
                (item) => item.rule_type === "escalation",
              )}
            />
          }
          right={
            <Checks
              title="风险修复信号"
              items={latest.checklist.filter(
                (item) => item.rule_type === "recovery",
              )}
            />
          }
        />
      </View>
      <HistorySection history={history} range={range} onRange={onRangeChange} />
      <View
        style={{
          gap: phone(4),
          borderTopWidth: 1,
          borderColor: t.border,
          paddingTop: phone(16),
        }}
      >
        <Copy size={12} muted>
          模型估算，尚未经回测充分验证，不构成投资建议。等级描述压力程度，不代表下跌概率。
        </Copy>
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            columnGap: phone(16),
          }}
        >
          <Copy size={12} muted>
            Cboe 日终收盘
          </Copy>
          <Copy size={12} muted>{`数据截至 ${date(latest.as_of)}`}</Copy>
          <Copy size={12} muted>{`模型 ${latest.model_version}`}</Copy>
        </View>
      </View>
    </View>
  );
}

/** Two halves of one card, divided by a rule; stacked when there is no room. */
function Split({
  wide,
  left,
  right,
}: {
  wide: boolean;
  left: ReactNode;
  right: ReactNode;
}) {
  const t = useTheme();
  const half = {
    flex: wide ? 1 : undefined,
    minWidth: 0,
    padding: phone(wide ? 24 : 20),
  };
  return (
    <Glass clear style={{ flexDirection: wide ? "row" : "column" }}>
      <View style={half}>{left}</View>
      <View
        style={[
          half,
          { borderColor: t.border },
          wide ? { borderLeftWidth: 1 } : { borderTopWidth: 1 },
        ]}
      >
        {right}
      </View>
    </Glass>
  );
}

function DataStatus({
  latest,
  stale,
}: {
  latest: MarketRiskLatest;
  stale: boolean;
}) {
  const t = useTheme();
  const { date } = useLabels();
  const freshness = stale ? "stale" : latest.freshness;
  const errors = Object.keys(latest.source_errors);
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: phone(12),
        rowGap: phone(8),
      }}
    >
      <Chip
        tone={
          freshness === "fresh"
            ? "positive"
            : freshness === "delayed"
              ? "warning"
              : "negative"
        }
        icon={{ ios: "clock", android: "schedule", web: "schedule" }}
        label={FRESHNESS[freshness]}
      />
      <Copy size={14} muted>{`截至 ${date(latest.as_of)}`}</Copy>
      {!!latest.unscored_latest_date && (
        <Copy size={14} color={t.warning}>
          {`${date(latest.unscored_latest_date)} 数据不全，未评分`}
        </Copy>
      )}
      {errors.length > 0 && (
        <Copy size={14} color={t.negative}>
          {`来源失败：${errors.map((key) => METRIC_NAMES[key] ?? key).join(", ")}`}
        </Copy>
      )}
      {latest.data_source === "live" && (
        <Chip tone="muted" label="直接读取 Cboe" />
      )}
    </View>
  );
}

/** The score on its own 0–100 scale: level bands, today's position and the prior session's. */
function ScoreScale({ latest }: { latest: MarketRiskLatest }) {
  const t = useTheme();
  const text = useText();
  const tones = useTones();
  const labels = useLabels();
  const { score } = latest;
  const tone = levelTone(score.level);
  return (
    <View
      accessible
      accessibilityLabel={`${text("市场压力评分")} ${score.value.toFixed(1)} / 100 · ${labels.level(score.level)}`}
    >
      <View style={{ height: 20, justifyContent: "center" }}>
        <View
          style={{
            flexDirection: "row",
            gap: 1,
            height: 10,
            overflow: "hidden",
            borderRadius: 5,
          }}
        >
          {LEVEL_BANDS.map((band) => (
            <View
              key={band.level}
              style={{
                flex: band.to - band.from,
                backgroundColor: bandFill(
                  t,
                  levelTone(band.level),
                  band.level === "extreme" ? 0.95 : 0.6,
                ),
              }}
            />
          ))}
        </View>
        {score.previous_value !== null && (
          <View
            style={{
              position: "absolute",
              left: percentAt(score.previous_value),
              top: 2,
              height: 16,
              width: 2,
              marginLeft: -1,
              borderRadius: 1,
              backgroundColor: t.secondary,
            }}
          />
        )}
        <View
          style={{
            position: "absolute",
            left: percentAt(score.value),
            // A 6 × 20 marker inside the Web's 2px outline in the card colour; a border
            // sits inside the box in RN, so the box grows by the outline on each side.
            top: -2,
            height: 24,
            width: 10,
            marginLeft: -5,
            borderRadius: 5,
            borderWidth: 2,
            borderColor: t.surface,
            backgroundColor: tones[tone],
          }}
        />
      </View>
      <View style={{ flexDirection: "row", marginTop: 4 }}>
        {LEVEL_BANDS.map((band, index) => {
          const current = band.level === score.level;
          const color = current ? tones[tone] : t.secondary;
          return (
            <View
              key={band.level}
              style={{
                width: `${band.to - band.from}%`,
                borderLeftWidth: index ? 1 : 0,
                borderColor: t.border,
                paddingLeft: index ? 6 : 0,
              }}
            >
              <Copy
                size={11}
                lineHeight={16}
                bold={current}
                color={color}
                localize={false}
              >
                {band.from}
              </Copy>
              <Copy
                size={11}
                lineHeight={16}
                bold={current}
                color={color}
                lines={1}
                localize={false}
              >
                {labels.level(band.level)}
              </Copy>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function ScoreCard({ latest }: { latest: MarketRiskLatest }) {
  const t = useTheme();
  const tones = useTones();
  const { date, level, locale } = useLabels();
  const { score } = latest;
  const color = tones[levelTone(score.level)];
  const change =
    score.previous_value === null
      ? null
      : withSign(score.value - score.previous_value, (m) => m.toFixed(1), {
          digits: 1,
        });
  const since = date(score.previous_date, true);
  return (
    <View style={{ gap: phone(20) }}>
      <InfoTitle
        title="市场压力评分"
        note={`每个指标与自身过去 ${score.history_window} 个交易日（至少 ${score.min_history} 个）比较得到分位数，再加权平均为 0–100。这是相对评分：分高表示比近几年高，不对应某个固定的 VIX 数值。v1.0 不含 Put/Call 和尾部风险。`}
      />
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "baseline",
          columnGap: phone(12),
          rowGap: phone(4),
        }}
      >
        <Copy size={48} lineHeight={50} bold color={color} localize={false}>
          {score.value.toFixed(1)}
        </Copy>
        <Copy size={18} bold color={color} localize={false}>
          {level(score.level)}
        </Copy>
        {change !== null && (
          <Copy size={14} muted localize={false}>
            {locale === "en"
              ? `${change} from ${since}`
              : `较 ${since} ${change}`}
          </Copy>
        )}
      </View>
      {score.confidence === "partial" && (
        <Copy size={14} color={t.warning}>
          {`部分评分：覆盖 ${Math.round(score.coverage * 100)}% 的指标`}
        </Copy>
      )}
      <ScoreScale latest={latest} />
      <View>
        <ComponentRow cells={["权重", "分位", "贡献"]} header>
          <Copy size={11} muted>
            指标
          </Copy>
        </ComponentRow>
        {[...score.components]
          .sort((a, b) => b.contribution - a.contribution)
          .map((part) => (
            <ComponentRow
              key={part.metric_key}
              cells={[
                `${Math.round(part.weight * 100)}%`,
                part.percentile.toFixed(0),
                withSign(part.contribution, (m) => m.toFixed(1), { digits: 1 }),
              ]}
            >
              <Copy size={14} lineHeight={20} bold localize={false}>
                {METRIC_NAMES[part.metric_key] ?? part.metric_key}
              </Copy>
              <Copy size={12} lineHeight={16} muted>
                {DIMENSIONS[part.dimension] ?? part.dimension}
              </Copy>
            </ComponentRow>
          ))}
      </View>
    </View>
  );
}

function ComponentRow({
  cells,
  header = false,
  children,
}: {
  /** Weight, percentile and points. */
  cells: [string, string, string];
  header?: boolean;
  children: ReactNode;
}) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        paddingTop: header ? 0 : phone(8),
        paddingBottom: phone(header ? 6 : 8),
        borderTopWidth: header ? 0 : 1,
        borderColor: t.border,
      }}
    >
      <View style={{ flex: 2, minWidth: 0 }}>{children}</View>
      {cells.map((cell, index) => (
        <View key={index} style={{ flex: 1, alignItems: "flex-end" }}>
          <Copy
            size={header ? 11 : 14}
            muted={header || index === 0}
            bold={!header && index === 2}
          >
            {cell}
          </Copy>
        </View>
      ))}
    </View>
  );
}

function StageCard({ latest }: { latest: MarketRiskLatest }) {
  const t = useTheme();
  const text = useText();
  const tones = useTones();
  const labels = useLabels();
  const { stage } = latest;
  const { rules } = stage;
  const color = tones[stageTone(stage.current)];
  const conditions = Object.entries(stage.stress_conditions);
  const met = conditions.filter(([, value]) => value === true).length;
  const days = daysBetween(stage.since, latest.as_of);
  const since = labels.date(stage.since);
  return (
    <View style={{ gap: phone(16) }}>
      <InfoTitle
        title="风险阶段"
        note={`评分达到 ${rules.build_up_enter} 进入压力积累（低于 ${rules.build_up_exit} 回到平稳）。压力加速需要 ${rules.acceleration_enter} 分以上且至少 ${rules.min_stress_conditions} 个压力条件成立。压力后修复：比近 ${rules.peak_window} 个交易日高点低 ${rules.peak_drop} 分以上，且 ${rules.min_recovery_conditions} 个修复条件成立。每次切换需连续 ${rules.confirm_sessions} 个交易日确认（回到平稳需 ${rules.confirm_normalized_to_stable} 个）。初始规则，尚未回测。`}
      />
      <View style={{ gap: phone(4) }}>
        <View
          style={{ flexDirection: "row", alignItems: "center", gap: phone(8) }}
        >
          <SymbolView
            name={STAGE_ICON[stage.current]}
            size={24}
            tintColor={color}
          />
          <View style={{ flexShrink: 1 }}>
            <Copy size={24} bold color={color} localize={false}>
              {labels.stage(stage.current)}
            </Copy>
          </View>
        </View>
        <Copy size={14} muted>
          {days === null ? `始于 ${since}` : `始于 ${since}，已持续 ${days} 天`}
        </Copy>
      </View>
      {!!stage.pending && (
        <View
          style={{ flexDirection: "row", alignItems: "center", gap: phone(6) }}
        >
          <SymbolView
            name={{ ios: "circle.dashed", android: "pending", web: "pending" }}
            size={16}
            tintColor={t.secondary}
          />
          <View style={{ flexShrink: 1 }}>
            <Copy size={14} muted>
              {`待确认：${labels.stage(stage.pending)}（${stage.pending_sessions}/${stage.sessions_to_confirm ?? "—"} 个交易日）`}
            </Copy>
          </View>
        </View>
      )}
      <View style={{ gap: phone(8) }}>
        <Copy size={14} muted>
          {`压力条件：${conditions.length} 条中 ${met} 条成立`}
        </Copy>
        <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 6 }}>
          {conditions.map(([key, value]) => {
            const label = CONDITIONS[key] ?? key;
            return (
              <View
                key={key}
                accessible
                accessibilityLabel={`${text(label)} · ${text(value === null ? "无数据" : value ? "成立" : "未成立")}`}
                style={{
                  width: "50%",
                  flexDirection: "row",
                  alignItems: "center",
                  gap: phone(8),
                }}
              >
                <SymbolView
                  name={
                    value === null
                      ? { ios: "minus", android: "remove", web: "remove" }
                      : value
                        ? WARNING_ICON
                        : { ios: "checkmark", android: "check", web: "check" }
                  }
                  size={15}
                  tintColor={value ? t.text : t.secondary}
                />
                <View style={{ flexShrink: 1 }}>
                  <Copy size={14} muted={!value}>
                    {label}
                  </Copy>
                </View>
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
}

/**
 * The stages as time spent in them: a strip from the first recorded switch to the latest
 * close, each stretch as wide as it lasted, then a key saying what each stage means.
 */
function StageTimeline({
  latest,
  columns,
}: {
  latest: MarketRiskLatest;
  columns: 2 | 4;
}) {
  const t = useTheme();
  const text = useText();
  const tones = useTones();
  const labels = useLabels();
  const current = latest.stage.current;
  const stretches = stageStretches(latest);
  const from = stretches[0].start;
  const total = Math.max(1, daysBetween(from, latest.as_of) ?? 1);
  return (
    <View style={{ gap: phone(16) }}>
      <InfoTitle
        size={18}
        title="四个阶段"
        note="压力通常按 平稳 → 压力积累 → 压力加速 → 压力后修复 → 平稳 的顺序变化，也可能中途回退（例如压力积累直接回到平稳）。色带显示目前记录到的阶段切换。"
      />
      <Glass clear style={{ padding: 24, gap: 20 }}>
        <View style={{ gap: 6 }}>
          <View
            style={{
              flexDirection: "row",
              height: 36,
              gap: 2,
              overflow: "hidden",
              borderRadius: 8,
            }}
          >
            {stretches.map((stretch, index) => {
              const last = index === stretches.length - 1;
              const span = Math.max(
                1,
                daysBetween(stretch.start, stretch.end) ?? 1,
              );
              const label = labels.stage(stretch.stage);
              return (
                <View
                  key={`${stretch.stage}-${stretch.start}`}
                  accessible
                  accessibilityLabel={`${label} ${labels.date(stretch.start, true)} – ${last ? text("至今") : labels.date(stretch.end, true)}`}
                  style={{
                    flexGrow: span,
                    flexBasis: 0,
                    minWidth: 6,
                    justifyContent: "center",
                    overflow: "hidden",
                    // The current stretch is deeper, past ones a light wash of their stage.
                    backgroundColor: fade(
                      tones[stageTone(stretch.stage)],
                      last ? 0.38 : 0.16,
                    ),
                  }}
                >
                  {span / total >= 0.14 && (
                    <View
                      style={{
                        marginHorizontal: 8,
                        alignSelf: "flex-start",
                        maxWidth: "100%",
                        // The Web underlines the current stretch's name.
                        borderBottomWidth: last ? 1 : 0,
                        borderColor: t.text,
                      }}
                    >
                      <Copy size={12} bold={last} lines={1} localize={false}>
                        {label}
                      </Copy>
                    </View>
                  )}
                </View>
              );
            })}
          </View>
          <View
            style={{ flexDirection: "row", justifyContent: "space-between" }}
          >
            <Copy size={11} muted localize={false}>
              {labels.date(from, true)}
            </Copy>
            <Copy size={11} muted localize={false}>
              {labels.date(latest.as_of, true)}
            </Copy>
          </View>
        </View>
        {Array.from({ length: 4 / columns }, (_, row) => (
          <View key={row} style={{ flexDirection: "row", gap: 20 }}>
            {STAGE_ORDER.slice(row * columns, (row + 1) * columns).map(
              (stage) => {
                const active = stage === current;
                return (
                  <View
                    key={stage}
                    accessibilityState={{ selected: active }}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      gap: 4,
                      paddingTop: 10,
                      borderTopWidth: 2,
                      borderColor: active ? tones[stageTone(stage)] : t.border,
                    }}
                  >
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <View
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: 2,
                          backgroundColor: tones[stageTone(stage)],
                        }}
                      />
                      <View style={{ flexShrink: 1 }}>
                        <Copy
                          size={14}
                          bold
                          localize={false}
                          color={active ? tones[stageTone(stage)] : t.text}
                        >
                          {labels.stage(stage)}
                        </Copy>
                      </View>
                      {active && <Chip tone={stageTone(stage)} label="当前" />}
                    </View>
                    <Copy size={12} lineHeight={20} muted>
                      {STAGE_COPY[stage]}
                    </Copy>
                  </View>
                );
              },
            )}
          </View>
        ))}
      </Glass>
    </View>
  );
}

const READINGS = {
  backwardation: {
    title: "倒挂",
    body: "30 天波动率高于 3 个月：市场对未来几周的担心大于更远的将来。",
  },
  contango: {
    title: "正常",
    body: "30 天波动率低于 3 个月：曲线正常向上倾斜，市场没有特别担心短期。",
  },
  flat: { title: "持平", body: "30 天与 3 个月波动率基本持平。" },
};

function TermStructure({ latest }: { latest: MarketRiskLatest }) {
  const t = useTheme();
  const { date } = useLabels();
  const row = (key: string) =>
    latest.metrics.find((metric) => metric.metric_key === key);
  const legs = [row("vix9d"), row("vix"), row("vix3m")];
  const shape = termStructureShape(row("vix")?.value, row("vix3m")?.value);
  const reading = shape && READINGS[shape];
  const inverted = shape === "backwardation";
  const curveTone = inverted
    ? "negative"
    : shape === "contango"
      ? "positive"
      : shape === "flat"
        ? "warning"
        : "muted";
  const todayColor = useTones()[curveTone];
  const prior = row("vix")?.previous_date;
  return (
    <Glass clear style={{ flexGrow: 1, padding: 20, gap: 16 }}>
      <InfoTitle
        title="波动率期限结构"
        note="Cboe 的 9 天、30 天（VIX）与 3 个月隐含波动率指数，即期权市场对不同期限内波动幅度的定价。正常时曲线向上倾斜；短期高于长期（倒挂）说明市场在为近期保护付出更高价格。这里是指数值，不是 VIX 期货。"
      >
        {reading && (
          <Chip
            tone={curveTone}
            icon={inverted ? WARNING_ICON : undefined}
            label={reading.title}
          />
        )}
      </InfoTitle>
      {reading && (
        <Copy size={14} lineHeight={24}>
          {reading.body}
        </Copy>
      )}
      {legs.some((leg) => leg?.value != null) ? (
        <TermChart
          today={legs.map((leg) => leg?.value ?? null)}
          prior={legs.map((leg) => leg?.previous_value ?? null)}
          color={todayColor}
        />
      ) : (
        <Copy muted>暂无波动率数据。</Copy>
      )}
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          columnGap: 16,
          rowGap: 4,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <View style={{ width: 16, height: 2, backgroundColor: todayColor }} />
          <Copy size={12} muted localize={false}>
            {date(latest.as_of)}
          </Copy>
        </View>
        {!!prior && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Svg width={16} height={2}>
              <Line
                x1={0}
                x2={16}
                y1={1}
                y2={1}
                stroke={t.secondary}
                strokeDasharray="4 2"
              />
            </Svg>
            <Copy size={12} muted localize={false}>
              {date(prior)}
            </Copy>
          </View>
        )}
      </View>
    </Glass>
  );
}

/** 9-day, 30-day and 3-month levels: today solid with its values, the prior session dashed. */
function TermChart({
  today,
  prior,
  color,
}: {
  today: (number | null)[];
  prior: (number | null)[];
  /** Today's line: green when normal, yellow when flat, red when inverted. */
  color: string;
}) {
  const t = useTheme();
  const text = useText();
  const [width, setWidth] = useState(0);
  const names = [text("9天"), text("30天"), text("3个月")];
  const height = 176;
  const top = 22;
  const bottom = height - 30;
  const known = [...today, ...prior].filter(
    (value): value is number => value !== null,
  );
  const min = Math.min(...known) - 2;
  const max = Math.max(...known) + 2;
  const x = (index: number) => 32 + (index * Math.max(1, width - 64)) / 2;
  const y = (value: number) =>
    bottom - ((value - min) / (max - min)) * (bottom - top);
  const line = (values: (number | null)[]) =>
    values
      .flatMap((value, index) =>
        value === null ? [] : [`${x(index)},${y(value)}`],
      )
      .join(" ");
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={names
        .map((name, index) => `${name} ${today[index]?.toFixed(2) ?? "—"}`)
        .join(", ")}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{ height }}
    >
      {width > 0 && (
        <Svg width={width} height={height}>
          {[0, 1, 2, 3, 4].map((step) => {
            const at = top + (step * (bottom - top)) / 4;
            return (
              <Line
                key={step}
                x1={24}
                x2={width - 24}
                y1={at}
                y2={at}
                stroke={t.border}
              />
            );
          })}
          <Polyline
            points={line(prior)}
            fill="none"
            stroke={t.secondary}
            strokeWidth={1.5}
            strokeDasharray="4 4"
          />
          <Polyline
            points={line(today)}
            fill="none"
            stroke={color}
            strokeWidth={2.5}
          />
          {prior.map(
            (value, index) =>
              value !== null && (
                <Circle
                  key={index}
                  cx={x(index)}
                  cy={y(value)}
                  r={3}
                  fill={t.secondary}
                />
              ),
          )}
          {today.map(
            (value, index) =>
              value !== null && (
                <Circle
                  key={index}
                  cx={x(index)}
                  cy={y(value)}
                  r={4}
                  fill={color}
                />
              ),
          )}
          {today.map(
            (value, index) =>
              value !== null && (
                <SvgText
                  key={index}
                  x={x(index)}
                  y={y(value) - 11}
                  fontSize={12}
                  fontWeight="600"
                  textAnchor="middle"
                  fill={t.text}
                >
                  {value.toFixed(2)}
                </SvgText>
              ),
          )}
          {names.map((name, index) => (
            <SvgText
              key={name}
              x={x(index)}
              y={height - 8}
              fontSize={12}
              textAnchor="middle"
              fill={t.secondary}
            >
              {name}
            </SvgText>
          ))}
        </Svg>
      )}
    </View>
  );
}

function Metrics({
  latest,
  inline,
}: {
  latest: MarketRiskLatest;
  /** The band gauge sits between the name and the value instead of under them. */
  inline: boolean;
}) {
  const t = useTheme();
  const sessions = latest.score.history_window;
  return (
    <Glass clear style={{ flexGrow: 1, padding: 20, gap: 12 }}>
      <InfoTitle
        title="指标"
        note={`色条表示当前值落在哪个固定区间（VIX：20 / 28 / 35；VVIX：100 / 110 / 120；比值：0.95 / 1.00 / 1.10）。分位数是与自身过去 ${sessions} 个交易日比较，评分用的是分位数，所以两者可能不一致。`}
      >
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
          {STATUS_ORDER.map((status, index) => (
            <View
              key={status}
              style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
            >
              <View
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: bandFill(t, BAND_TONES[index], 1),
                }}
              />
              <Copy size={11} muted>
                {METRIC_STATUS[status]}
              </Copy>
            </View>
          ))}
        </View>
      </InfoTitle>
      <View>
        {latest.metrics.map((metric, index) => (
          <Metric
            key={metric.metric_key}
            metric={metric}
            asOf={latest.as_of}
            sessions={sessions}
            inline={inline}
            first={index === 0}
          />
        ))}
      </View>
    </Glass>
  );
}

function Metric({
  metric,
  asOf,
  sessions,
  inline,
  first,
}: {
  metric: MetricRow;
  asOf: string;
  sessions: number;
  inline: boolean;
  first: boolean;
}) {
  const t = useTheme();
  const { date } = useLabels();
  const change = metricChange(metric);
  const digits = metric.unit === "ratio" ? 3 : 2;
  const lagging = !!metric.latest_date && metric.latest_date !== asOf;
  const meaning = METRIC_MEANING[metric.metric_key];
  return (
    <View
      style={{
        paddingVertical: phone(12),
        borderTopWidth: first ? 0 : 1,
        borderColor: t.border,
        gap: phone(8),
      }}
    >
      <View
        style={{ flexDirection: "row", alignItems: "center", gap: phone(16) }}
      >
        <View style={{ flex: 1.15, minWidth: 0 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: phone(8),
            }}
          >
            <Copy size={16} bold localize={false}>
              {METRIC_NAMES[metric.metric_key] ?? metric.source_symbol}
            </Copy>
            {!!metric.status && (
              <Chip
                tone={statusTone(metric.status)}
                label={METRIC_STATUS[metric.status]}
              />
            )}
          </View>
          {!!meaning && (
            <Copy size={12} lineHeight={20} muted>
              {meaning}
            </Copy>
          )}
          <Copy size={11} lineHeight={16} muted>
            {metric.percentile === null
              ? "不计入评分"
              : `高于过去 ${sessions} 个交易日中 ${metric.percentile.toFixed(0)}% 的时候`}
          </Copy>
          {metric.quality === "suspect" && (
            <Copy size={11} lineHeight={16} color={t.warning}>
              可疑值
            </Copy>
          )}
          {metric.value === null && (
            <Copy size={11} lineHeight={16} color={t.warning}>
              缺失
            </Copy>
          )}
          {lagging && (
            <Copy size={11} lineHeight={16} muted>
              {`最新 ${date(metric.latest_date)}`}
            </Copy>
          )}
        </View>
        {inline && (
          <View style={{ flex: 1, minWidth: 0 }}>
            <BandGauge metric={metric} />
          </View>
        )}
        <View style={{ minWidth: phone(52), alignItems: "flex-end" }}>
          <Copy size={16} bold localize={false}>
            {formatMetric(metric.value, metric.unit)}
          </Copy>
          <Copy size={12} muted localize={false}>
            {change === null
              ? "—"
              : withSign(change, (value) => value.toFixed(digits), { digits })}
          </Copy>
        </View>
      </View>
      {!inline && <BandGauge metric={metric} />}
    </View>
  );
}

/**
 * Where a value sits against its fixed display bands, with a marker at the value. The scale
 * pads 60% of the band span on each side, as on the Web.
 */
function BandGauge({ metric }: { metric: MetricRow }) {
  const t = useTheme();
  const tones = useTones();
  const { bands, value } = metric;
  if (!bands || value === null) return null;
  const span = bands[2] - bands[0];
  const min = bands[0] - span * 0.6;
  const max = bands[2] + span * 0.6;
  const at = (level: number) =>
    Math.min(100, Math.max(0, ((level - min) / (max - min)) * 100));
  const stops = [0, ...bands.map(at), 100];
  const digits = metric.unit === "ratio" ? 2 : 0;
  return (
    <View importantForAccessibility="no-hide-descendants" aria-hidden>
      <View style={{ height: 16, justifyContent: "center" }}>
        <View
          style={{
            flexDirection: "row",
            height: 8,
            overflow: "hidden",
            borderRadius: 4,
          }}
        >
          {BAND_TONES.map((tone, index) => (
            <View
              key={tone}
              style={{
                flex: stops[index + 1] - stops[index],
                backgroundColor: bandFill(t, tone),
              }}
            />
          ))}
        </View>
        <View
          style={{
            position: "absolute",
            left: percentAt(at(value)),
            // A 6 × 16 marker in its status colour inside the Web's 2px card outline.
            top: -2,
            height: 20,
            width: 10,
            marginLeft: -5,
            borderRadius: 5,
            borderWidth: 2,
            borderColor: t.surface,
            backgroundColor: tones[statusTone(metric.status)],
          }}
        />
      </View>
      <View style={{ height: 14 }}>
        {bands.map((band, index) => (
          <View
            key={band}
            style={{
              position: "absolute",
              left: percentAt(stops[index + 1]),
              width: 40,
              marginLeft: -20,
              alignItems: "center",
            }}
          >
            <Copy size={10} lineHeight={14} muted localize={false}>
              {band.toFixed(digits)}
            </Copy>
          </View>
        ))}
      </View>
    </View>
  );
}

function checkStatus(item: ChecklistItem): { label: string; tone: Tone } {
  const recovery = item.rule_type === "recovery";
  switch (item.status) {
    case "triggered":
      return recovery
        ? { label: "满足", tone: "positive" }
        : { label: "触发", tone: "negative" };
    case "pending_confirmation":
      return { label: "待确认", tone: "warning" };
    case "not_triggered":
      return { label: recovery ? "未满足" : "未触发", tone: "muted" };
    case "insufficient_data":
      return { label: "数据不足", tone: "muted" };
    default:
      return { label: "未启用", tone: "muted" };
  }
}

function Checks({ title, items }: { title: string; items: ChecklistItem[] }) {
  const t = useTheme();
  const { date } = useLabels();
  return (
    <View style={{ gap: phone(4) }}>
      <Copy size={16} bold>
        {title}
      </Copy>
      <View>
        {items.map((item, index) => {
          const [name, rule] = RULES[item.rule_key] ?? [item.rule_key, ""];
          return (
            <View
              key={item.rule_key}
              style={{
                flexDirection: "row",
                alignItems: "flex-start",
                gap: phone(12),
                paddingVertical: phone(10),
                borderTopWidth: index ? 1 : 0,
                borderColor: t.border,
                opacity: item.status === "disabled" ? 0.6 : 1,
              }}
            >
              <View style={{ flex: 1, minWidth: 0 }}>
                <Copy size={16} bold>
                  {name}
                </Copy>
                <View
                  style={{
                    flexDirection: "row",
                    flexWrap: "wrap",
                    columnGap: phone(12),
                  }}
                >
                  <Copy size={12} muted>
                    {rule}
                  </Copy>
                  {!!item.first_triggered_on && (
                    <Copy size={12} muted>
                      {`自 ${date(item.first_triggered_on, true)}`}
                    </Copy>
                  )}
                </View>
              </View>
              <Chip {...checkStatus(item)} />
            </View>
          );
        })}
      </View>
    </View>
  );
}

function HistorySection({
  history,
  range,
  onRange,
}: {
  history: {
    data?: MarketRiskHistory;
    loading: boolean;
    error?: string;
    refresh: () => void;
  };
  range: HistoryRange;
  onRange: (range: HistoryRange) => void;
}) {
  const t = useTheme();
  const tones = useTones();
  const labels = useLabels();
  // A range just picked shows the placeholder, never the previous range's line.
  const data = history.data?.range === range ? history.data : undefined;
  const events = data ? data.events.slice(-6).reverse() : [];
  return (
    <View style={{ gap: phone(12) }}>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: phone(8),
        }}
      >
        <Copy size={18} bold>
          历史
        </Copy>
        <Filters
          size="sm"
          values={HISTORY_RANGES.map(
            (key) => [key, RANGE_LABELS[key]] as const,
          )}
          value={range}
          onChange={(value) => onRange(value as HistoryRange)}
        />
      </View>
      <Glass clear style={{ padding: 20, gap: 16 }}>
        {!!history.error && (
          <Failure message="历史数据加载失败。" retry={history.refresh} />
        )}
        {data ? (
          data.points.length < 2 ? (
            <Copy size={14} muted>
              该区间的数据点不足。
            </Copy>
          ) : (
            <>
              <HistoryChart key={range} data={data} />
              <View
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  columnGap: 16,
                  rowGap: 6,
                }}
              >
                <LegendItem label="评分">
                  <View
                    style={{ width: 16, height: 2, backgroundColor: t.text }}
                  />
                </LegendItem>
                <LegendItem label="VIX">
                  <View
                    style={{
                      width: 16,
                      height: 10,
                      borderRadius: 2,
                      borderWidth: 1,
                      borderColor: fade(t.secondary, 0.6),
                      backgroundColor: fade(t.secondary, 0.1),
                    }}
                  />
                </LegendItem>
                {STAGE_ORDER.map((stage) => (
                  <LegendItem key={stage} label={labels.stage(stage)}>
                    <View
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: 2,
                        backgroundColor: fade(tones[stageTone(stage)], 0.65),
                      }}
                    />
                  </LegendItem>
                ))}
              </View>
              {events.length > 0 && (
                <View style={{ gap: 4 }}>
                  <Copy size={14} muted>
                    阶段变化
                  </Copy>
                  <View>
                    {events.map((event, index) => (
                      <View
                        key={`${event.effective_date}-${event.new_stage}`}
                        style={{
                          flexDirection: "row",
                          flexWrap: "wrap",
                          justifyContent: "space-between",
                          columnGap: 12,
                          rowGap: 4,
                          paddingVertical: 8,
                          borderTopWidth: index ? 1 : 0,
                          borderColor: t.border,
                        }}
                      >
                        <View style={{ flexDirection: "row" }}>
                          {!!event.previous_stage && (
                            <Copy size={14} localize={false}>
                              {`${labels.stage(event.previous_stage)} → `}
                            </Copy>
                          )}
                          <Copy size={14} bold localize={false}>
                            {labels.stage(event.new_stage)}
                          </Copy>
                        </View>
                        <View style={{ flexDirection: "row", gap: 16 }}>
                          <Copy size={14} muted localize={false}>
                            {labels.date(event.effective_date)}
                          </Copy>
                          <View
                            style={{ minWidth: 80, alignItems: "flex-end" }}
                          >
                            <Copy size={14} muted>
                              {`评分 ${event.risk_score?.toFixed(1) ?? "—"}`}
                            </Copy>
                          </View>
                        </View>
                      </View>
                    ))}
                  </View>
                </View>
              )}
            </>
          )
        ) : (
          !history.error && (
            <LoadingStatus label="正在加载历史">
              <Skeleton height={288} />
            </LoadingStatus>
          )
        )}
      </Glass>
    </View>
  );
}

function LegendItem({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      {children}
      <Copy size={12} muted>
        {label}
      </Copy>
    </View>
  );
}

/** The score line over the VIX area and the stage bands. A press reads out that session. */
function HistoryChart({ data }: { data: MarketRiskHistory }) {
  const t = useTheme();
  const tones = useTones();
  const text = useText();
  const labels = useLabels();
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<number>();
  const { points } = data;
  const last = points.length - 1;
  const height = 288;
  const left = 32;
  const right = Math.max(left + 1, width - 4);
  const top = 8;
  const bottom = height - 30;
  const plot = right - left;
  const x = (index: number) => left + (index * plot) / last;
  const y = (value: number) => bottom - (value / 100) * (bottom - top);
  const vixMax = Math.max(1, ...points.map((point) => point.vix ?? 0));
  const indexOf = new Map(points.map((point, index) => [point.date, index]));
  const active = picked === undefined ? undefined : Math.min(picked, last);
  const read = points[active ?? last];

  // VIX gaps stay gaps: each unbroken run of sessions is its own area.
  const runs: number[][] = [];
  points.forEach((point, index) => {
    if (point.vix === null) return;
    const run = runs[runs.length - 1];
    if (run && run[run.length - 1] === index - 1) run.push(index);
    else runs.push([index]);
  });
  const vixAt = (index: number) =>
    `${x(index)},${bottom - ((points[index].vix ?? 0) / vixMax) * (bottom - top)}`;

  const short = data.range === "1M" || data.range === "3M";
  const tickCount = Math.max(
    2,
    Math.min(points.length, Math.floor(plot / (short ? 110 : 140)) + 1),
  );
  const ticks = Array.from({ length: tickCount }, (_, index) =>
    Math.round((index * last) / (tickCount - 1)),
  );
  const pick = (at: number) =>
    setPicked(
      Math.max(0, Math.min(last, Math.round(((at - left) / plot) * last))),
    );
  return (
    <Pressable
      style={{ height }}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      onPress={(event) => pick(event.nativeEvent.locationX)}
      accessibilityRole="adjustable"
      accessibilityLabel={text("评分历史")}
      accessibilityValue={{
        text: `${labels.date(read.date)}, ${read.score.toFixed(1)}`,
      }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(event) => {
        const step = event.nativeEvent.actionName === "increment" ? 1 : -1;
        setPicked(Math.max(0, Math.min(last, (active ?? last) + step)));
      }}
    >
      {width > 0 && (
        <View pointerEvents="none">
          <Svg width={width} height={height}>
            {stageSpans(points).map(({ start, end, stage }) => {
              const from = x(indexOf.get(start) ?? 0);
              const to = x(Math.min((indexOf.get(end) ?? 0) + 1, last));
              return (
                <Rect
                  key={start}
                  x={from}
                  y={top}
                  width={Math.max(1, to - from)}
                  height={bottom - top}
                  fill={tones[stageTone(stage)]}
                  opacity={0.12}
                />
              );
            })}
            {[0, 40, 60, 75, 90, 100].map((value) => (
              <Line
                key={value}
                x1={left}
                x2={right}
                y1={y(value)}
                y2={y(value)}
                stroke={t.border}
              />
            ))}
            {[0, 40, 60, 75, 90, 100].map((value) => (
              <SvgText
                key={value}
                x={left - 8}
                y={y(value) + 4}
                fontSize={11}
                textAnchor="end"
                fill={t.secondary}
              >
                {value}
              </SvgText>
            ))}
            <Line
              x1={left}
              x2={right}
              y1={y(60)}
              y2={y(60)}
              stroke={t.secondary}
              strokeOpacity={0.4}
              strokeDasharray="3 4"
            />
            {runs.map((run) => (
              <Polygon
                key={run[0]}
                points={`${x(run[0])},${bottom} ${run.map(vixAt).join(" ")} ${x(run[run.length - 1])},${bottom}`}
                fill={t.secondary}
                fillOpacity={0.08}
              />
            ))}
            {runs.map((run) => (
              <Polyline
                key={run[0]}
                points={run.map(vixAt).join(" ")}
                fill="none"
                stroke={t.secondary}
                strokeOpacity={0.6}
                strokeWidth={1}
              />
            ))}
            <Polyline
              fill="none"
              stroke={t.text}
              strokeWidth={2}
              strokeLinejoin="round"
              points={points
                .map((point, index) => `${x(index)},${y(point.score)}`)
                .join(" ")}
            />
            {ticks.map((index, order) => (
              <SvgText
                key={index}
                x={x(index)}
                y={height - 8}
                fontSize={11}
                textAnchor={
                  order === 0
                    ? "start"
                    : order === ticks.length - 1
                      ? "end"
                      : "middle"
                }
                fill={t.secondary}
              >
                {labels.date(points[index].date, short)}
              </SvgText>
            ))}
            {active !== undefined && (
              <>
                <Line
                  x1={x(active)}
                  x2={x(active)}
                  y1={top}
                  y2={bottom}
                  stroke={t.secondary}
                />
                <Circle cx={x(active)} cy={y(read.score)} r={4} fill={t.text} />
              </>
            )}
          </Svg>
          {active !== undefined && (
            <View
              style={[
                {
                  position: "absolute",
                  top,
                  padding: 10,
                  gap: 2,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: t.border,
                  backgroundColor: t.background,
                },
                x(active) > left + plot / 2
                  ? { right: width - x(active) + 10 }
                  : { left: x(active) + 10 },
              ]}
            >
              <Copy size={13} localize={false}>
                {labels.date(read.date)}
              </Copy>
              <Copy size={13}>{`评分 ${read.score.toFixed(1)}`}</Copy>
              <Copy size={13} muted localize={false}>
                {`VIX ${read.vix?.toFixed(2) ?? "—"}`}
              </Copy>
              <Copy size={13} muted localize={false}>
                {labels.stage(read.stage)}
              </Copy>
            </View>
          )}
        </View>
      )}
    </Pressable>
  );
}
