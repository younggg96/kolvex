// The Web's CtaView (components/market-risk/CtaView.tsx): three index cards, then the picked
// index's exposure history, next-close trend thresholds, 5/21-session scenarios and backtest.
import { useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import Svg, { Circle, Line, Polyline, Text as SvgText } from "react-native-svg";
import {
  CTA_RANGES,
  CTA_SYMBOLS,
  flowDirection,
  indexPoints,
  loadCta,
  ppDelta,
  rangeHistory,
  type CtaRange,
  type CtaSnapshot,
  type CtaSymbol,
} from "../lib/cta";
import { signedPercent } from "../lib/format";
import { useText } from "../lib/i18n";
import { useTheme } from "../lib/theme";
import { useResource } from "../lib/useResource";
import { Filters } from "./Content";
import { Info } from "./ReviewParts";
import { Copy, Glass, LoadingStatus, Skeleton, phone } from "./UI";

const CTA_NAMES: Record<CtaSymbol, string> = {
  SPX: "标普 500",
  NDX: "纳斯达克 100",
  RUT: "罗素 2000",
};

/** Each index on its own: `undefined` while loading, `null` when unavailable. */
type CtaRows = Record<CtaSymbol, CtaSnapshot | null | undefined>;

/** A theme colour at the given opacity. */
const fade = (hex: string, opacity: number) =>
  `${hex}${Math.round(opacity * 255)
    .toString(16)
    .padStart(2, "0")}`;

function useFlowColor() {
  const t = useTheme();
  return (value: number) => {
    const direction = flowDirection(value);
    return direction === "buy"
      ? t.accent
      : direction === "sell"
        ? t.negative
        : undefined;
  };
}

// Each index loads on its own, so one failing still shows the other two.
function useIndex(symbol: CtaSymbol) {
  return useResource(
    `cta:${symbol}`,
    (signal) => loadCta(symbol, signal),
    30_000,
    { cache: true },
  );
}

/** The markets page's CTA tab; `lead` is the page's tab row on wide windows. */
export function CtaTab({ lead }: { lead?: ReactNode }) {
  const text = useText();
  const spx = useIndex("SPX");
  const ndx = useIndex("NDX");
  const rut = useIndex("RUT");
  // A failed refresh keeps the cached snapshot; only a load with nothing to show is unavailable.
  const row = (r: typeof spx) => r.data ?? (r.error ? null : undefined);
  return (
    <>
      {lead}
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 8,
        }}
      >
        <Copy size={20} bold>
          CTA 趋势仓位模型
        </Copy>
        <Copy size={12} muted localize={false}>
          Beta
        </Copy>
        <Info label={text("模型说明")}>
          {text(
            "模型估算，非真实资金流，对后续涨跌无显著预测力。日变动单位为百分点。",
          )}
        </Info>
      </View>
      <CtaView
        rows={{ SPX: row(spx), NDX: row(ndx), RUT: row(rut) }}
        errors={{ SPX: spx.error, NDX: ndx.error, RUT: rut.error }}
      />
    </>
  );
}

function CtaView({
  rows,
  errors,
}: {
  rows: CtaRows;
  /** Why an index failed, e.g. a signed-out session, shown under the Web's message. */
  errors: Partial<Record<CtaSymbol, string>>;
}) {
  const [selected, select] = useState<CtaSymbol>("SPX");
  const data = rows[selected];
  const reason = errors[selected];
  return (
    <View style={{ gap: phone(20) }}>
      <View style={{ flexDirection: "row", gap: phone(8) }}>
        {CTA_SYMBOLS.map((id) => (
          <IndexCard
            key={id}
            id={id}
            row={rows[id]}
            selected={id === selected}
            onPress={() => select(id)}
          />
        ))}
      </View>
      {data ? (
        <Details key={selected} data={data} name={CTA_NAMES[selected]} />
      ) : data === null ? (
        <Glass style={{ padding: 20 }}>
          <View accessibilityRole="alert" style={{ gap: 6 }}>
            <Copy size={14}>暂未获取到完整的日线数据，请稍后刷新。</Copy>
            {reason && reason !== "暂无数据" ? (
              <Copy size={12} muted>
                {reason}
              </Copy>
            ) : null}
          </View>
        </Glass>
      ) : (
        <LoadingStatus label="正在加载 CTA 趋势仓位模型">
          <Skeleton height={320} />
        </LoadingStatus>
      )}
    </View>
  );
}

function IndexCard({
  id,
  row,
  selected,
  onPress,
}: {
  id: CtaSymbol;
  row: CtaSnapshot | null | undefined;
  selected: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  const text = useText();
  const flowColor = useFlowColor();
  const direction = row ? flowDirection(row.change) : "flat";
  const flow =
    direction === "buy"
      ? "模型加仓"
      : direction === "sell"
        ? "模型减仓"
        : "持平";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={text(CTA_NAMES[id])}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        minWidth: 0,
        padding: phone(12),
        borderRadius: 16,
        borderWidth: 1,
        borderColor: selected ? t.primary : t.border,
        backgroundColor: selected ? fade(t.primary, 0.1) : undefined,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Copy size={12} bold lines={1}>
        {CTA_NAMES[id]}
      </Copy>
      {row ? (
        <>
          <View style={{ marginVertical: 6 }}>
            <Copy size={18} bold localize={false} lines={1}>
              {signedPercent(row.position, 1)}
            </Copy>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
            <Copy size={12} muted>
              {flow}
            </Copy>
            <Copy size={12} localize={false} color={flowColor(row.change)}>
              {ppDelta(row.change)}
            </Copy>
          </View>
        </>
      ) : row === null ? (
        <View style={{ marginTop: 8 }}>
          <Copy size={12} muted>
            暂无数据
          </Copy>
        </View>
      ) : (
        <View style={{ marginTop: 10 }}>
          <Skeleton height={36} />
        </View>
      )}
    </Pressable>
  );
}

function Card({ children }: { children: ReactNode }) {
  return <Glass style={{ padding: phone(20), gap: 14 }}>{children}</Glass>;
}

function Details({ data: d, name }: { data: CtaSnapshot; name: string }) {
  const t = useTheme();
  const text = useText();
  const flowColor = useFlowColor();
  const [range, setRange] = useState<CtaRange>("1Y");
  const history = rangeHistory(d.history, range);
  const bt = d.backtest;
  return (
    <>
      <Card>
        <View style={{ gap: 4 }}>
          <Copy size={17} bold localize={false}>
            {`${text(name)} · ${indexPoints(d.close)}`}
          </Copy>
          <Copy size={12} muted localize={false}>
            {`${d.date} ${text("美东收盘")} · ${text("十年仓位分位")} ${d.percentile.toFixed(1)}%`}
          </Copy>
        </View>
        <Filters
          size="sm"
          stretch
          values={(Object.keys(CTA_RANGES) as CtaRange[]).map(
            (value) => [value, value] as const,
          )}
          value={range}
          onChange={(value) => setRange(value as CtaRange)}
        />
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Copy size={12} bold color={t.primary}>
            {`━ ${text("模型仓位")}`}
          </Copy>
          <Copy size={12} muted>
            {`${text("指数收盘")} ━`}
          </Copy>
        </View>
        {history.length < 2 ? (
          <Copy size={14} muted>
            该区间的数据点不足。
          </Copy>
        ) : (
          <ExposureChart key={range} history={history} />
        )}
      </Card>

      <Card>
        <Copy size={16} bold>
          下一收盘日 · 趋势触发点
        </Copy>
        <Grid
          header
          cells={[
            text("当前趋势"),
            text("临界点位"),
            text("距离"),
            text("信号"),
          ]}
        />
        {d.triggers.map((trigger) => (
          <Grid
            key={trigger.days}
            cells={[
              `${trigger.days}${text("日")} ${text(
                trigger.trend === 0
                  ? "中性"
                  : trigger.trend > 0
                    ? "偏多"
                    : "偏空",
              )}`,
              indexPoints(trigger.level),
              signedPercent(trigger.distance),
              trigger.trend === 0
                ? "—"
                : text(trigger.trend > 0 ? "跌破转空" : "突破转多"),
            ]}
            colors={[
              undefined,
              undefined,
              undefined,
              trigger.trend === 0
                ? undefined
                : trigger.trend > 0
                  ? t.negative
                  : t.accent,
            ]}
          />
        ))}
        <Copy size={12} muted lineHeight={18}>
          触发点只表示单个周期的趋势转向。总仓位变化还取决于其他周期和波动率。
        </Copy>
      </Card>

      <Card>
        <Copy size={16} bold>
          模拟仓位变化（百分点）
        </Copy>
        <Grid
          header
          cells={[text("指数涨跌"), text("5 个交易日"), text("21 个交易日")]}
        />
        {d.scenarios.map((scenario) => (
          <Grid
            key={scenario.move}
            cells={[
              signedPercent(scenario.move, 0),
              ppDelta(scenario.week),
              ppDelta(scenario.month),
            ]}
            colors={[
              undefined,
              flowColor(scenario.week),
              flowColor(scenario.month),
            ]}
          />
        ))}
        <Copy size={12} muted lineHeight={18}>
          假设每日等比例涨跌。正值为加仓（含空头回补），负值为减仓（含新增空头）。
        </Copy>
      </Card>

      <Card>
        <View style={{ gap: 2 }}>
          <Copy size={16} bold>
            十年回测
          </Copy>
          <Copy size={12} muted localize={false}>
            {`${bt.start} — ${d.date}`}
          </Copy>
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {(
            [
              ["模型累计收益", bt.returnPct],
              ["指数累计收益", bt.benchmark],
              ["模型最大回撤", bt.drawdown],
            ] as const
          ).map(([label, value]) => (
            <View key={label} style={{ flex: 1, gap: 4 }}>
              <Copy size={12} muted>
                {label}
              </Copy>
              <Copy size={17} bold localize={false}>
                {signedPercent(value)}
              </Copy>
            </View>
          ))}
        </View>
        <Limitations />
      </Card>
    </>
  );
}

/** The Web's <details>: method and limitations, collapsed. */
function Limitations() {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 10 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((value) => !value)}
        style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
      >
        <Copy size={13} muted localize={false}>
          {open ? "▾" : "▸"}
        </Copy>
        <Copy size={13} color={t.secondary}>
          计算方法与局限
        </Copy>
      </Pressable>
      {open ? (
        <>
          <Copy size={13} muted lineHeight={20}>
            {
              "使用 Yahoo Finance 日线。价格相对 20、60、200 日均线的偏离在 ±2% 内线性映射到 ±1，超出后封顶，权重为 30%、40%、30%。20 日年化波动率超过 15% 时按比例降仓。各指数独立计算。"
            }
          </Copy>
          <Copy size={13} muted lineHeight={20}>
            {
              "按次日开盘调仓，最后按收盘估值。未计交易成本、分红、融资及期货换月。回测无法验证真实 CTA 交易。"
            }
          </Copy>
          <Copy size={13} muted lineHeight={20}>
            {
              "模型只用指数价格，不含基金持仓或成交数据。截至 2026-12-28 的十年检验中，仓位和日变动对之后 1、5、21 个交易日的涨跌均无统计显著的预测力。"
            }
          </Copy>
        </>
      ) : null}
    </View>
  );
}

/** One table row: the first column left, the rest right-aligned, as on the Web. */
function Grid({
  cells,
  colors = [],
  header = false,
}: {
  cells: string[];
  colors?: (string | undefined)[];
  header?: boolean;
}) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      {cells.map((cell, index) => (
        <View
          key={index}
          style={{
            flex: index === 0 ? 1.2 : 1,
            alignItems: index === 0 ? "flex-start" : "flex-end",
          }}
        >
          <Copy
            size={header ? 12 : 14}
            muted={header}
            localize={false}
            color={colors[index]}
          >
            {cell}
          </Copy>
        </View>
      ))}
    </View>
  );
}

/** Exposure (left axis, ±100%) over the index close (right axis). A press reads out that session. */
function ExposureChart({ history }: { history: CtaSnapshot["history"] }) {
  const t = useTheme();
  const text = useText();
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<number>();
  const last = history.length - 1;
  const height = 256;
  const left = 40;
  const right = Math.max(left + 1, width - 48);
  const top = 8;
  const bottom = height - 26;
  const plot = right - left;
  const x = (index: number) => left + (index * plot) / last;
  const yPosition = (value: number) =>
    bottom - ((value + 100) / 200) * (bottom - top);
  const closes = history.map((point) => point.close);
  const low = Math.min(...closes);
  const high = Math.max(...closes);
  const pad = (high - low) * 0.05 || 1;
  const yClose = (value: number) =>
    bottom - ((value - low + pad) / (high - low + 2 * pad)) * (bottom - top);
  const closeTicks = [low, (low + high) / 2, high];
  const active = picked === undefined ? undefined : Math.min(picked, last);
  const read = history[active ?? last];
  const tickCount = Math.max(
    2,
    Math.min(history.length, Math.floor(plot / 90) + 1),
  );
  const ticks = Array.from({ length: tickCount }, (_, index) =>
    Math.round((index * last) / (tickCount - 1)),
  );
  const line = (y: (point: CtaSnapshot["history"][number]) => number) =>
    history.map((point, index) => `${x(index)},${y(point)}`).join(" ");
  return (
    <Pressable
      style={{ height }}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      onPress={(event) =>
        setPicked(
          Math.max(
            0,
            Math.min(
              last,
              Math.round(((event.nativeEvent.locationX - left) / plot) * last),
            ),
          ),
        )
      }
      accessibilityRole="adjustable"
      accessibilityLabel={text("模型仓位")}
      accessibilityValue={{
        text: `${read.date}, ${signedPercent(read.position)}, ${indexPoints(read.close)}`,
      }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(event) => {
        const step = event.nativeEvent.actionName === "increment" ? 1 : -1;
        setPicked(Math.max(0, Math.min(last, (active ?? last) + step)));
      }}
    >
      {width > 0 ? (
        <View pointerEvents="none">
          <Svg width={width} height={height}>
            {[-100, -50, 0, 50, 100].map((value) => (
              <SvgText
                key={value}
                x={left - 6}
                y={yPosition(value) + 4}
                fontSize={11}
                textAnchor="end"
                fill={t.secondary}
              >
                {`${value}%`}
              </SvgText>
            ))}
            {closeTicks.map((value) => (
              <SvgText
                key={value}
                x={right + 6}
                y={yClose(value) + 4}
                fontSize={11}
                textAnchor="start"
                fill={t.secondary}
              >
                {Math.round(value).toLocaleString("en-US")}
              </SvgText>
            ))}
            <Line
              x1={left}
              x2={right}
              y1={yPosition(0)}
              y2={yPosition(0)}
              stroke={t.secondary}
              strokeOpacity={0.4}
              strokeDasharray="3 4"
            />
            <Polyline
              fill="none"
              stroke={t.secondary}
              strokeWidth={1.5}
              strokeLinejoin="round"
              points={line((point) => yClose(point.close))}
            />
            <Polyline
              fill="none"
              stroke={t.primary}
              strokeWidth={2}
              strokeLinejoin="round"
              points={line((point) => yPosition(point.position))}
            />
            {ticks.map((index, order) => (
              <SvgText
                key={index}
                x={x(index)}
                y={height - 6}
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
                {history[index].date.slice(2, 10)}
              </SvgText>
            ))}
            {active !== undefined ? (
              <>
                <Line
                  x1={x(active)}
                  x2={x(active)}
                  y1={top}
                  y2={bottom}
                  stroke={t.secondary}
                />
                <Circle
                  cx={x(active)}
                  cy={yPosition(read.position)}
                  r={4}
                  fill={t.primary}
                />
              </>
            ) : null}
          </Svg>
          {active !== undefined ? (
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
                {read.date}
              </Copy>
              <Copy size={13} localize={false} color={t.primary}>
                {`${text("模型仓位")} ${signedPercent(read.position)}`}
              </Copy>
              <Copy size={13} muted localize={false}>
                {`${text("指数收盘")} ${indexPoints(read.close)}`}
              </Copy>
            </View>
          ) : null}
        </View>
      ) : null}
    </Pressable>
  );
}
