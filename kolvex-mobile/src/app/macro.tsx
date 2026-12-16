import { usePreferences } from "../state/Preferences";
import { CardsSkeleton } from "../components/Skeletons";
import { useState, type ReactNode } from "react";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import { SymbolView } from "expo-symbols";
import Svg, { Line, Polygon, Polyline } from "react-native-svg";
import { indicators, type Indicator } from "../lib/featureApi";
import {
  MACRO_RANGES,
  indicatorPeriod,
  indicatorValue,
  macroHistory,
  type MacroRange,
} from "../lib/economicIndicators";
import { useDesktop } from "../lib/layout";
import { safeExternal } from "../lib/links";
import { useText } from "../lib/i18n";
import { useTheme } from "../lib/theme";
import { useResource } from "../lib/useResource";
import { useAuth } from "../state/Auth";
import {
  Button,
  Copy,
  Glass,
  GlassIconButton,
  Page,
  phone,
} from "../components/UI";
import {
  AuthGate,
  Filters,
  ResourceState,
  SourceLink,
} from "../components/Content";
import { BackHeader } from "../components/BackHeader";
import { FedWatchPanel } from "../components/FedWatchPanel";
import { PolymarketTechMarkets } from "../components/PolymarketTechMarkets";

const FREQUENCY = { daily: "日度", monthly: "月度", quarterly: "季度" };
const COMPARISON = {
  daily: "较前一观测日",
  monthly: "较前月",
  quarterly: "较前季",
};
function methodLabel(i: Indicator) {
  if (i.method === "yoy") return "未季调 · 同比";
  if (i.id === "gdp") return "季调 · 季环比折年率";
  if (i.id === "payrolls") return "季调 · 当月就业人数净增";
  if (i.id === "unemployment") return "季调 · U-3 失业率";
  if (i.method === "spread") return "同日10年收益率减2年收益率";
  return "日度国债固定期限收益率";
}

const skeleton = (
  <CardsSkeleton
    count={3}
    lines={[
      { size: 14, width: "50%" },
      { size: 12, width: "35%" },
    ]}
  />
);

/** `lead` is the Markets tab bar, which shares the toolbar's row on wide windows. */
export default function Macro({ lead }: { lead?: ReactNode }) {
  const auth = useAuth();
  return (
    <>
      {!(auth.ready && auth.session) && lead}
      <AuthGate title="宏观指标" skeleton={skeleton}>
        <MacroContent lead={lead} />
      </AuthGate>
    </>
  );
}

/** One line per indicator; details open in place, as the Web's phone rows do. */
function IndicatorRow({
  indicator,
  range,
  intl,
  last,
}: {
  indicator: Indicator;
  range: MacroRange;
  intl: string;
  last: boolean;
}) {
  const t = useTheme();
  const { locale } = usePreferences();
  const [open, setOpen] = useState(false);
  const [recentOpen, setRecentOpen] = useState(false);
  const history = macroHistory(indicator.history, indicator.frequency, range);
  const name =
    locale === "en"
      ? indicator.name_en || indicator.name_zh
      : indicator.name_zh || indicator.name_en;
  const rangeChange =
    history.length > 1
      ? history[history.length - 1].value - history[0].value
      : 0;
  const deltaColor =
    indicator.change === null || indicator.change === 0
      ? undefined
      : indicator.change > 0
        ? t.accent
        : t.negative;
  const signed = indicator.id === "payrolls" || indicator.id === "spread";
  const frequency = FREQUENCY[indicator.frequency];
  return (
    <View
      style={{
        paddingVertical: phone(8),
        borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        borderBottomColor: t.border,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((value) => !value)}
        style={styles.row}
      >
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Copy size={14} bold lines={1}>
            {name}
          </Copy>
          <Copy size={12} muted localize={false} lines={1}>
            {`${indicatorPeriod(indicator, indicator.period, intl)} · ${frequency}`}
          </Copy>
        </View>
        <View style={{ width: phone(56), height: phone(40) }}>
          {history.length > 1 && (
            <Sparkline
              data={history}
              rangeChange={rangeChange}
              height={phone(40)}
            />
          )}
        </View>
        <View style={{ minWidth: phone(80), alignItems: "flex-end", gap: 2 }}>
          <Copy size={16} bold localize={false}>
            {indicatorValue(indicator.value, indicator.unit, intl, signed)}
          </Copy>
          <Copy size={12} color={deltaColor} localize={false}>
            {indicator.change === null
              ? "—"
              : indicatorValue(
                  indicator.change,
                  indicator.change_unit,
                  intl,
                  true,
                )}
          </Copy>
        </View>
        <Copy size={14} muted localize={false}>
          {open ? "⌃" : "⌄"}
        </Copy>
      </Pressable>
      {open && (
        <View style={{ paddingBottom: phone(12), gap: phone(8) }}>
          <Copy size={12} muted>
            {`${COMPARISON[indicator.frequency]} · ${methodLabel(indicator)}`}
          </Copy>
          {history.length > 1 ? (
            <Sparkline
              data={history}
              rangeChange={rangeChange}
              height={phone(112)}
            />
          ) : (
            <Copy size={12} muted>
              暂无历史走势
            </Copy>
          )}
          {indicator.status !== "ready" && (
            <Copy size={12} muted>
              {indicator.value === null ? "数据暂不可用" : "请以数据所属期为准"}
            </Copy>
          )}
          <SourceLink url={indicator.source_url}>
            {indicator.source} ↗
          </SourceLink>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: recentOpen }}
            onPress={() => setRecentOpen((value) => !value)}
            style={{
              borderTopWidth: StyleSheet.hairlineWidth,
              borderTopColor: t.border,
              paddingTop: phone(8),
            }}
          >
            <View style={styles.row}>
              <Copy size={12} muted>
                近期数据
              </Copy>
              <Copy size={14} muted localize={false}>
                {recentOpen ? "⌃" : "⌄"}
              </Copy>
            </View>
          </Pressable>
          {recentOpen &&
            indicator.history
              .slice(-12)
              .reverse()
              .map((point) => (
                <Copy key={point.date} size={12} muted localize={false}>
                  {`${indicatorPeriod(indicator, point.date, intl)} · ${indicatorValue(
                    point.value,
                    indicator.unit,
                    intl,
                    signed,
                  )}`}
                </Copy>
              ))}
        </View>
      )}
    </View>
  );
}

/** The Web's desktop card: value, change, chart and an expandable table of recent values. */
function IndicatorCard({
  indicator,
  range,
  intl,
  width,
}: {
  indicator: Indicator;
  range: MacroRange;
  intl: string;
  width: number;
}) {
  const t = useTheme();
  const text = useText();
  const { locale } = usePreferences();
  const source = safeExternal(indicator.source_url);
  const [info, setInfo] = useState(false);
  const [recentOpen, setRecentOpen] = useState(false);
  const history = macroHistory(indicator.history, indicator.frequency, range);
  const name =
    locale === "en"
      ? indicator.name_en || indicator.name_zh
      : indicator.name_zh || indicator.name_en;
  const rangeChange =
    history.length > 1
      ? history[history.length - 1].value - history[0].value
      : 0;
  const signed = indicator.id === "payrolls" || indicator.id === "spread";
  const delayed = indicator.status === "stale" && indicator.value !== null;
  return (
    <Glass clear style={{ width, padding: 16, gap: 0 }}>
      <View style={[styles.between, { alignItems: "flex-start" }]}>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Copy size={15} bold localize={false}>
            {name}
          </Copy>
          <Copy size={12} muted localize={false}>
            {indicatorPeriod(indicator, indicator.period, intl) +
              (delayed ? ` · ${text("待更新")}` : "")}
          </Copy>
        </View>
        <GlassIconButton
          bare
          icon="info.circle"
          label="指标说明"
          tint={t.secondary}
          selected={info}
          onPress={() => setInfo((value) => !value)}
        />
      </View>
      {info && (
        <View style={[styles.note, { backgroundColor: t.wash }]}>
          <Copy size={12} bold localize={false}>
            {`${name} · ${text(FREQUENCY[indicator.frequency])}`}
          </Copy>
          <Copy size={12}>{methodLabel(indicator)}</Copy>
          {indicator.status !== "ready" && (
            <Copy size={12}>
              {indicator.value === null ? "数据暂不可用" : "请以数据所属期为准"}
            </Copy>
          )}
          {!!source && (
            <Pressable
              accessibilityRole="link"
              onPress={() =>
                void Linking.openURL(source).catch(() => undefined)
              }
              style={{
                alignSelf: "flex-start",
                paddingTop: 8,
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: t.secondary,
              }}
            >
              <Copy size={12} localize={false}>
                {`${indicator.source} ↗`}
              </Copy>
            </Pressable>
          )}
        </View>
      )}
      <View style={{ marginTop: 8 }}>
        <Copy size={28} bold localize={false}>
          {indicatorValue(indicator.value, indicator.unit, intl, signed)}
        </Copy>
      </View>
      <View style={{ flexDirection: "row", gap: 6, marginTop: 4 }}>
        {indicator.change === null ? (
          <Copy size={12} muted localize={false}>
            —
          </Copy>
        ) : (
          <>
            <Copy
              size={12}
              bold
              muted={indicator.change === 0}
              color={
                indicator.change === 0
                  ? undefined
                  : indicator.change > 0
                    ? t.accent
                    : t.negative
              }
              localize={false}
            >
              {indicatorValue(
                indicator.change,
                indicator.change_unit,
                intl,
                true,
              )}
            </Copy>
            <Copy size={12} muted>
              {COMPARISON[indicator.frequency]}
            </Copy>
          </>
        )}
      </View>
      <View style={{ height: 96, marginTop: 12, justifyContent: "center" }}>
        {history.length > 1 ? (
          <Sparkline
            data={history}
            rangeChange={rangeChange}
            height={96}
            fill
            baseline={
              indicator.id === "spread" || indicator.id === "gdp"
                ? 0
                : undefined
            }
          />
        ) : (
          <View style={{ alignItems: "center" }}>
            <Copy size={12} muted>
              {history.length ? "该区间只有一期数据" : "暂无历史走势"}
            </Copy>
          </View>
        )}
      </View>
      <View style={[styles.recent, { borderTopColor: t.border }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: recentOpen }}
          onPress={() => setRecentOpen((value) => !value)}
          style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [
            styles.between,
            {
              minHeight: 40,
              paddingHorizontal: 8,
              borderRadius: 999,
              backgroundColor: hovered ? t.wash : "transparent",
            },
          ]}
        >
          <Copy size={12} muted bold>
            近期数据
          </Copy>
          <SymbolView
            name={{
              ios: recentOpen ? "chevron.up" : "chevron.down",
              android: recentOpen ? "expand_less" : "expand_more",
              web: recentOpen ? "expand_less" : "expand_more",
            }}
            size={11}
            tintColor={t.secondary}
          />
        </Pressable>
        {recentOpen && (
          <>
            <View style={[styles.between, { paddingBottom: 8, paddingTop: 4 }]}>
              <Copy size={12} muted bold>
                数据期
              </Copy>
              <Copy size={12} muted bold>
                数值
              </Copy>
            </View>
            {indicator.history
              .slice(-12)
              .reverse()
              .map((point) => (
                <View
                  key={point.date}
                  style={[
                    styles.between,
                    styles.recentRow,
                    { borderTopColor: t.border },
                  ]}
                >
                  <Copy size={12} muted localize={false}>
                    {indicatorPeriod(indicator, point.date, intl)}
                  </Copy>
                  <Copy size={12} localize={false}>
                    {indicatorValue(point.value, indicator.unit, intl)}
                  </Copy>
                </View>
              ))}
          </>
        )}
      </View>
    </Glass>
  );
}

/** The Web's auto-fit grid: as many equal columns of at least 260px as fit. */
function IndicatorGrid({
  indicators: items,
  range,
  intl,
}: {
  indicators: Indicator[];
  range: MacroRange;
  intl: string;
}) {
  const [width, setWidth] = useState(0);
  const columns = Math.max(
    1,
    Math.min(items.length, Math.floor((width + 16) / (260 + 16))),
  );
  return (
    <View
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "flex-start",
        gap: 16,
      }}
    >
      {width > 0 &&
        items.map((indicator) => (
          <IndicatorCard
            key={indicator.id}
            indicator={indicator}
            range={range}
            intl={intl}
            // Rounded down, so a fraction of a pixel never wraps the last column.
            width={Math.floor((width - 16 * (columns - 1)) / columns)}
          />
        ))}
    </View>
  );
}

function Sparkline({
  data,
  rangeChange,
  height,
  fill = false,
  baseline,
}: {
  data: { date: string; value: number }[];
  rangeChange: number;
  height: number;
  /** A soft wash under the line, as on the Web's cards. */
  fill?: boolean;
  /** A dashed reference value kept in view (0 for GDP growth and the yield spread). */
  baseline?: number;
}) {
  const t = useTheme();
  const values = data.map((p) => p.value);
  const scale = baseline === undefined ? values : [...values, baseline];
  const low = Math.min(...scale);
  const span = Math.max(...scale) - low || 1;
  const y = (value: number) => 96 - ((value - low) / span) * 92;
  const points = values
    .map((v, i) => `${(i / (values.length - 1)) * 100},${y(v)}`)
    .join(" ");
  const floor = baseline === undefined ? 100 : y(baseline);
  const stroke =
    rangeChange > 0 ? t.chartUp : rangeChange < 0 ? t.chartDown : t.secondary;
  return (
    <Svg
      width="100%"
      height={height}
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      accessible={false}
    >
      {fill && (
        <Polygon
          points={`0,${floor} ${points} 100,${floor}`}
          fill={stroke}
          fillOpacity={0.1}
        />
      )}
      {baseline !== undefined && (
        <Line
          x1={0}
          x2={100}
          y1={floor}
          y2={floor}
          stroke={t.secondary}
          strokeOpacity={0.5}
          strokeDasharray="3 4"
          vectorEffect="non-scaling-stroke"
        />
      )}
      <Polyline
        points={points}
        fill="none"
        stroke={stroke}
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </Svg>
  );
}

function MacroContent({ lead }: { lead?: ReactNode }) {
  const t = useTheme();
  const desktop = useDesktop();
  const [notes, setNotes] = useState(false);
  const { locale } = usePreferences();
  const intl = locale === "en" ? "en-US" : "zh-CN";
  const user = useAuth().session!.user.id;
  const [range, setRange] = useState<MacroRange>("3Y");
  const r = useResource(`macro:${user}`, (s) => indicators(user, s));
  const data = r.data;
  const ranges = (
    <Filters
      stretch={!desktop}
      values={MACRO_RANGES.map(
        (option) =>
          [option.value, locale === "en" ? option.value : option.zh] as const,
      )}
      value={range}
      onChange={(value) => setRange(value as MacroRange)}
    />
  );
  const checked = (
    <Copy size={12} muted>
      指标升降不是投资收益。官方数据可修订，走势图采用当前可用版本。最近检查：
      {data?.fetched_at
        ? `${new Intl.DateTimeFormat(intl, { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(new Date(data.fetched_at))} UTC`
        : "未提供"}
    </Copy>
  );
  return (
    <Page
      floatingHeader={lead ? undefined : <BackHeader />}
      title="宏观指标"
      onRefresh={r.refresh}
      refreshing={r.loading}
    >
      {desktop ? (
        <View style={styles.toolbar}>
          {lead}
          <View style={styles.controls}>
            {ranges}
            <Button
              label="刷新宏观指标"
              onPress={r.refresh}
              disabled={r.loading}
              icon={
                <SymbolView
                  name={{
                    ios: "arrow.clockwise",
                    android: "refresh",
                    web: "refresh",
                  }}
                  size={14}
                  tintColor={t.text}
                />
              }
            >
              刷新
            </Button>
            <GlassIconButton
              bare
              icon="info.circle"
              label="宏观数据说明"
              tint={t.secondary}
              selected={notes}
              onPress={() => setNotes((value) => !value)}
            />
          </View>
        </View>
      ) : (
        ranges
      )}
      {desktop && notes && (
        <View style={[styles.note, { backgroundColor: t.wash, marginTop: 0 }]}>
          <Copy size={12} bold>
            宏观数据说明
          </Copy>
          {range === "1D" && (
            <Copy size={12}>
              1日区间显示最近两次日度观测，月度和季度指标只显示最新一期。
            </Copy>
          )}
          <Copy size={12}>
            走势颜色反映所选区间的升降，变动数值与前一期比较。
          </Copy>
          <Copy size={12}>
            原始数据来自美联储、美国劳工统计局（BLS）和美国经济分析局（BEA），经
            FRED 获取。各指标的信息按钮内附来源链接。
          </Copy>
          {checked}
        </View>
      )}
      {/* The Web's macro tab order: rate outlook, prediction markets, then indicators. */}
      <FedWatchPanel user={user} />
      <PolymarketTechMarkets user={user} />
      <ResourceState
        resource={r}
        skeleton={skeleton}
        message="暂无可用宏观数据"
      />
      {data?.status !== "ready" && data && (
        <Copy muted>请以各项数据的所属期为准。</Copy>
      )}
      {data && desktop && (
        <IndicatorGrid indicators={data.indicators} range={range} intl={intl} />
      )}
      {data && !desktop && (
        <Glass style={{ paddingHorizontal: 12 }}>
          {data.indicators.map((i, index) => (
            <IndicatorRow
              key={i.id}
              indicator={i}
              range={range}
              intl={intl}
              last={index === data.indicators.length - 1}
            />
          ))}
        </Glass>
      )}
      {!desktop && checked}
    </Page>
  );
}

const styles = StyleSheet.create({
  toolbar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  controls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginLeft: "auto",
  },
  between: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  note: { gap: 4, padding: 12, borderRadius: 16, marginTop: 8 },
  recent: {
    marginTop: 12,
    paddingTop: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  recentRow: {
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: phone(8),
    minHeight: phone(56),
  },
});
