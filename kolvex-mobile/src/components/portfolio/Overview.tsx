import { useState } from "react";
import { View } from "react-native";
import Svg, { Circle, Line, Polyline } from "react-native-svg";
import type { Holdings, Position } from "../../lib/contentTypes";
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
import { Button, Copy, Glass } from "../UI";
import { Filters } from "../Content";
import { Figures, line, Status, usePrivate } from "./Shared";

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
  const [allocation, toggle] = useState(false);
  const t = useTheme();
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
    if (width > 8)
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
  const low = Math.min(...values),
    high = Math.max(...values);
  const index =
    focus === undefined ? rows.length - 1 : Math.min(focus, rows.length - 1);
  const point = rows[index];
  const change = point
    ? pnl
      ? focus === undefined
        ? live
        : point.pnl
      : point.value - values[0]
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
  const x = (i: number) => 4 + (i * (width - 8)) / (rows.length - 1);
  const y = (v: number) =>
    high === low ? 90 : 174 - (168 * (v - low)) / (high - low);
  return (
    <>
      <View style={{ gap: 12 }}>
        <View style={{ ...line, justifyContent: "space-between" }}>
          <View style={{ gap: 4 }}>
            <Copy muted size={13}>
              净资产
            </Copy>
            <Copy bold size={34}>
              {money(focus === undefined ? summary.net : point?.value)}
            </Copy>
            {change !== null && rows.length >= 2 && (
              <Copy size={14} color={color}>
                {money(change, true)} · {signedPercent(rate)} ·{" "}
                {focus === undefined ? period : periodLabel(point.date)}
              </Copy>
            )}
          </View>
          <View style={{ maxWidth: "100%", gap: 8, alignItems: "flex-end" }}>
            <Filters
              size="sm"
              value={mode}
              onChange={(v) => {
                changeMode(v);
                select(undefined);
              }}
              values={[
                ["value", "组合价值"],
                ["pnl", "浮动盈亏"],
              ]}
            />
            <Filters
              size="sm"
              value={period}
              onChange={(v) => {
                setPeriod(v);
                select(undefined);
              }}
              values={["4H", "1D", "1W", "1M", "3M", "YTD", "ALL"].map((p) => [
                p,
                p,
              ])}
            />
          </View>
        </View>
        <Status result={history} />
        {history.data && rows.length < 2 && (
          <Copy muted>暂无足够的历史估值</Copy>
        )}
        {rows.length >= 2 && (
          <>
            <View
              onLayout={(e) => resize(e.nativeEvent.layout.width)}
              style={{ height: 180 }}
              onStartShouldSetResponder={() => true}
              onResponderGrant={(e) => inspect(e.nativeEvent.locationX)}
              onResponderMove={(e) => inspect(e.nativeEvent.locationX)}
              onResponderRelease={() => select(undefined)}
              onResponderTerminate={() => select(undefined)}
            >
              {width > 8 && (
                <Svg pointerEvents="none" width={width} height={180}>
                  <Line
                    x1={0}
                    x2={width}
                    y1={y(values[0])}
                    y2={y(values[0])}
                    stroke={t.secondary}
                    strokeDasharray="3 5"
                    opacity={0.45}
                  />
                  <Polyline
                    points={values.map((v, i) => x(i) + "," + y(v)).join(" ")}
                    fill="none"
                    stroke={color}
                    strokeWidth={2}
                    strokeLinejoin="round"
                  />
                  {focus !== undefined && (
                    <Line
                      x1={x(index)}
                      x2={x(index)}
                      y1={0}
                      y2={180}
                      stroke={t.secondary}
                    />
                  )}
                  <Circle
                    cx={x(index)}
                    cy={y(values[index])}
                    r={4}
                    fill={color}
                  />
                </Svg>
              )}
            </View>
            <View style={{ ...line, justifyContent: "space-between" }}>
              <Copy muted size={12}>
                {periodLabel(rows[0].date)}
              </Copy>
              <Copy size={12} muted>
                {periodLabel(rows[rows.length - 1].date)}
              </Copy>
            </View>
            <Copy muted size={12}>
              按当前持仓估算，未计入期间买卖。
            </Copy>
            {!!history.data?.unpriced_symbols?.length && (
              <Copy size={12} muted>
                按当前价值固定计入 · {history.data.unpriced_symbols.join(", ")}
              </Copy>
            )}
          </>
        )}
      </View>
      <Glass clear style={{ padding: 18, gap: 14 }}>
        <Figures
          items={[
            ["证券市值", money(summary.securities)],
            ["现金余额", money(summary.cash)],
            ["浮动盈亏", money(live, true)],
            [
              "持仓数 / 账户数",
              positions.length + " / " + data.accounts.length,
            ],
          ]}
        />
        <View style={{ ...line, justifyContent: "space-between" }}>
          <Copy size={12} muted>
            同步于{" "}
            {data.last_synced_at
              ? new Date(data.last_synced_at).toLocaleString()
              : "—"}
          </Copy>
          <Button
            size="sm"
            selected={allocation}
            onPress={() => toggle(!allocation)}
          >
            资产配置
          </Button>
        </View>
        {allocation && <Allocation positions={positions} />}
      </Glass>
    </>
  );
}

function Allocation({ positions }: { positions: Position[] }) {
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
    <View style={{ gap: 16 }}>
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
    </View>
  );
}
