import { SymbolView } from "expo-symbols";
import { type ReactNode, useState } from "react";
import { Pressable, View } from "react-native";
import Svg, { Circle, Line, Polyline } from "react-native-svg";
import type { Holdings, Position } from "../../lib/contentTypes";
import { useText } from "../../lib/i18n";
import { useTheme } from "../../lib/theme";
import {
  totals,
  money,
  percent,
  periodLabel,
  totalPnl,
  type Estimate,
} from "../../lib/portfolio";
import { groupSymbol } from "../../lib/positionManagement";
import { signedPercent } from "../../lib/format";
import { useStockSectors, sectorLabel } from "../../lib/stockSectors";
import { usePreferences } from "../../state/Preferences";
import { Copy, Glass, phone } from "../UI";
import { Filters } from "../Content";
import { line, Status, usePrivate } from "./Shared";

const PERIODS = [
  ["4H", "4小时", "过去4小时"],
  ["1D", "1日", "最近交易日"],
  ["1W", "1周", "过去1周"],
  ["1M", "1个月", "过去1个月"],
  ["3M", "3个月", "过去3个月"],
  ["YTD", "今年", "年初至今"],
  ["ALL", "全部", "全部时间"],
] as const;
const CHART_HEIGHT = 180;

/** Net value or P&L over time with the figure it moved by, then the account's totals. */
export function Overview({
  data,
  revision,
}: {
  data: Holdings;
  revision: number;
}) {
  const [mode, changeMode] = useState("value");
  const [period, setPeriod] = useState("1W");
  const [focus, select] = useState<number>();
  const [width, resize] = useState(0);
  const [about, toggleAbout] = useState(false);
  const t = useTheme();
  const text = useText();
  const { locale } = usePreferences();
  const history = usePrivate<Estimate>(
    "/portfolio/history/estimated?period=" + period,
    revision,
  );
  const pnl = mode === "pnl";
  const rows =
    history.data?.data.filter(
      (p) => Number.isFinite(p.value) && (!pnl || Number.isFinite(p.pnl)),
    ) ?? [];
  const values = rows.map((p) => (pnl ? p.pnl : p.value));
  const summary = totals(data.accounts);
  const positions = data.accounts.flatMap((a) => a.portfolio_positions ?? []);
  const live = totalPnl(positions);
  const basis =
    live !== null && summary.securities !== null
      ? summary.securities - live
      : null;
  const livePercent =
    live !== null && basis !== null && basis > 0 ? (100 * live) / basis : null;
  function inspect(x: number) {
    if (width > 8 && rows.length)
      select(
        Math.max(
          0,
          Math.min(
            rows.length - 1,
            Math.round(((x - 4) / (width - 8)) * (rows.length - 1)),
          ),
        ),
      );
  }
  const index =
    focus === undefined ? rows.length - 1 : Math.min(focus, rows.length - 1);
  const point = rows[index];
  const change = pnl
    ? focus === undefined
      ? live
      : (point?.pnl ?? null)
    : point
      ? point.value - values[0]
      : null;
  const rate = pnl
    ? focus === undefined
      ? livePercent
      : point?.pnl_percent
    : change !== null && values[0] > 0
      ? (change / values[0]) * 100
      : null;
  const color =
    change === null ? t.secondary : change < 0 ? t.chartDown : t.chartUp;
  const caption =
    focus !== undefined && point
      ? periodLabel(point.date, locale)
      : pnl
        ? text("当前未实现盈亏")
        : text(PERIODS.find(([key]) => key === period)![2]);

  // The Web's domain: 12% of the range as room above and below the line.
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = (max - min) * 0.12 || Math.abs(max) * 0.05 || 1;
  const x = (i: number) => 4 + (i * (width - 8)) / (rows.length - 1);
  const y = (v: number) =>
    CHART_HEIGHT -
    8 -
    ((v - min + pad) / (max - min + 2 * pad)) * (CHART_HEIGHT - 16);
  const baseline = pnl ? 0 : values[0];
  const unpriced = history.data?.unpriced_symbols ?? [];
  return (
    <View>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: phone(16),
        }}
      >
        <View style={{ gap: 2 }}>
          <Copy bold size={32} lineHeight={40} localize={false}>
            {money(focus === undefined ? summary.net : point?.value)}
          </Copy>
          {change !== null && (
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                columnGap: phone(8),
              }}
            >
              <Copy size={14} bold color={color} localize={false}>
                {`${money(change, true)} (${signedPercent(rate)})`}
              </Copy>
              <Copy size={14} muted localize={false}>
                {caption}
              </Copy>
            </View>
          )}
        </View>
        <Filters
          size="sm"
          value={mode}
          onChange={(v) => {
            changeMode(v);
            select(undefined);
          }}
          values={[
            ["value", "组合价值"],
            ["pnl", "盈亏"],
          ]}
        />
      </View>
      <View style={{ minHeight: CHART_HEIGHT, marginTop: phone(12) }}>
        {!history.data && <Status result={history} />}
        {history.data && rows.length < 2 && (
          <Copy muted>暂无足够的历史估值</Copy>
        )}
        {rows.length >= 2 && (
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel={`${text(pnl ? "盈亏" : "组合价值")} · ${caption} · ${money(change, true)}`}
            onLayout={(e) => resize(e.nativeEvent.layout.width)}
            style={{ height: CHART_HEIGHT }}
            onStartShouldSetResponder={() => true}
            onResponderGrant={(e) => inspect(e.nativeEvent.locationX)}
            onResponderMove={(e) => inspect(e.nativeEvent.locationX)}
            onResponderRelease={() => select(undefined)}
            onResponderTerminate={() => select(undefined)}
          >
            {width > 8 && (
              <Svg pointerEvents="none" width={width} height={CHART_HEIGHT}>
                {baseline >= min - pad && baseline <= max + pad && (
                  <Line
                    x1={4}
                    x2={width - 4}
                    y1={y(baseline)}
                    y2={y(baseline)}
                    stroke={t.text}
                    strokeOpacity={0.18}
                    strokeDasharray="2 5"
                  />
                )}
                <Polyline
                  points={values.map((v, i) => x(i) + "," + y(v)).join(" ")}
                  fill="none"
                  stroke={color}
                  strokeWidth={2}
                  strokeLinejoin="round"
                />
                {focus !== undefined && (
                  <>
                    <Line
                      x1={x(index)}
                      x2={x(index)}
                      y1={8}
                      y2={CHART_HEIGHT - 8}
                      stroke={t.text}
                      strokeOpacity={0.25}
                    />
                    <Circle
                      cx={x(index)}
                      cy={y(values[index])}
                      r={4.5}
                      fill={color}
                      stroke={t.background}
                      strokeWidth={3}
                    />
                  </>
                )}
              </Svg>
            )}
          </View>
        )}
      </View>
      <View
        style={{
          marginTop: phone(8),
          paddingBottom: phone(12),
          gap: phone(8),
          borderBottomWidth: 1,
          borderColor: t.border,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: phone(12),
          }}
        >
          <View style={{ flexShrink: 1 }}>
            <Filters
              size="sm"
              value={period}
              onChange={(v) => {
                setPeriod(v);
                select(undefined);
              }}
              values={PERIODS.map(([key, label]) => [key, label] as const)}
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={text("按当前持仓估算")}
            accessibilityState={{ expanded: about }}
            hitSlop={8}
            onPress={() => toggleAbout((value) => !value)}
            style={{
              width: 32,
              height: 32,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <SymbolView
              name={{ ios: "info.circle", android: "info", web: "info" }}
              size={16}
              tintColor={t.secondary}
            />
          </Pressable>
        </View>
        {/* A failed reload keeps the last line on screen, so it says so here. */}
        {!!history.data && !!history.error && <Status result={history} />}
        {about && (
          <View style={{ gap: 2 }}>
            <Copy size={12} muted>
              按你现在的持仓股数 ×
              每个交易日收盘价估算，最后一个点用最新行情；分时图含盘前盘后（美东
              4:00–20:00）；没有计入期间的买卖。
            </Copy>
            {unpriced.length > 0 && (
              <Copy size={12} muted>
                {`${unpriced.join(", ")} 没有日收盘价，按当前价格计入。`}
              </Copy>
            )}
          </View>
        )}
      </View>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          borderBottomWidth: 1,
          borderColor: t.border,
        }}
      >
        <Stat
          label="未实现盈亏"
          value={money(live, true)}
          color={live === null ? undefined : live < 0 ? t.negative : t.accent}
        >
          {livePercent !== null && (
            <View style={{ flexDirection: "row", gap: 4 }}>
              <Copy
                size={12}
                bold
                localize={false}
                color={livePercent < 0 ? t.negative : t.accent}
              >
                {signedPercent(livePercent)}
              </Copy>
              <Copy size={12} muted>
                累计
              </Copy>
            </View>
          )}
        </Stat>
        {summary.cash !== 0 && (
          <Stat
            label={
              summary.cash !== null && summary.cash < 0 ? "融资欠款" : "现金"
            }
            value={money(summary.cash === null ? null : Math.abs(summary.cash))}
            color={
              summary.cash !== null && summary.cash < 0 ? t.negative : undefined
            }
          />
        )}
        <Stat label="持仓" value={`${positions.length}`} />
        <Stat label="账户" value={`${data.accounts.length}`} />
      </View>
    </View>
  );
}

function Stat({
  label,
  value,
  color,
  children,
}: {
  label: string;
  value: string;
  color?: string;
  children?: ReactNode;
}) {
  return (
    <View
      style={{
        flexGrow: 1,
        flexBasis: "22%",
        minWidth: 140,
        paddingVertical: phone(12),
        paddingRight: phone(24),
        gap: 2,
      }}
    >
      <Copy size={13} muted>
        {label}
      </Copy>
      <Copy size={18} bold color={color} localize={false} lines={1}>
        {value}
      </Copy>
      {children}
    </View>
  );
}

/** Holdings by sector. The Web's portfolio page has no such card, so it sits with planning. */
export function Allocation({ positions }: { positions: Position[] }) {
  const t = useTheme();
  const { locale } = usePreferences();
  const symbols = [...new Set(positions.map(groupSymbol).filter(Boolean))];
  const { sectors } = useStockSectors(symbols);
  const buckets = new Map<string, { value: number; symbols: Set<string> }>();
  for (const p of positions) {
    const symbol = groupSymbol(p),
      key = sectors[symbol] ?? "other";
    if (typeof p.market_value !== "number") continue;
    const item = buckets.get(key) ?? { value: 0, symbols: new Set<string>() };
    item.value += p.market_value;
    item.symbols.add(symbol);
    buckets.set(key, item);
  }
  const total = positions.reduce(
    (sum, p) => sum + Math.abs(p.market_value ?? 0),
    0,
  );
  return (
    <Glass clear style={{ padding: 18, gap: 16 }}>
      <Copy size={19} bold>
        资产配置
      </Copy>
      <Copy size={13} muted>
        按行业汇总，空头以负值计入，现金不计入权重。
      </Copy>
      {[...buckets.entries()]
        .sort((a, b) => Math.abs(b[1].value) - Math.abs(a[1].value))
        .map(([key, item]) => {
          const pct = total ? (100 * item.value) / total : null;
          return (
            <View key={key} style={{ gap: 6 }}>
              <View style={{ ...line, justifyContent: "space-between" }}>
                <Copy bold size={14}>
                  {sectorLabel(key)[locale]}
                </Copy>
                <Copy size={14}>
                  {money(item.value)} · {percent(pct)}
                </Copy>
              </View>
              <View
                style={{ height: 5, borderRadius: 3, backgroundColor: t.tint }}
              >
                <View
                  style={{
                    height: 5,
                    borderRadius: 3,
                    width: `${Math.min(100, Math.abs(pct ?? 0))}%`,
                    backgroundColor: item.value < 0 ? t.chartDown : t.accent,
                  }}
                />
              </View>
              <Copy size={12} muted>
                {[...item.symbols].join(" · ")}
              </Copy>
            </View>
          );
        })}
    </Glass>
  );
}
