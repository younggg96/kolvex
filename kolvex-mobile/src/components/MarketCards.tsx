import {
  latestQuote,
  quoteSessionLabel,
  shortSessionLabels,
  withChartQuote,
} from "../lib/chartQuote";
import {
  augmentTrendWithQuote,
  currentTradingDay,
  trendPoints,
  trendSegments,
  type TrendPoint,
} from "../lib/stockTrends";
import { useMarketPolling } from "../lib/useMarketPolling";
// The Web's Market overview pieces (components/decision/Market.tsx) at phone size:
// the horizontally scrolling index cards with a sparkline, and the creator-update rows.
import { useState } from "react";
import { Linking, Pressable, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import Svg, { Line, Polyline } from "react-native-svg";
import { quote } from "../lib/api";
import { apiRequest } from "../lib/http";
import {
  indexValue,
  isMarketIndex,
  type MarketInstrument,
} from "../lib/marketBenchmarks";
import { money } from "../lib/paperTrading";
import {
  COMPARISON_PERIODS,
  comparisonSnapshot,
  completedComparisonDate,
} from "../lib/marketComparison";
import {
  MARKET_RANGES,
  type MarketObservation,
} from "../lib/marketObservations";
import { useTheme } from "../lib/theme";
import { useDesktop, useRail } from "../lib/layout";
import GlassTabs, { glassTabsAvailable } from "./native/GlassTabs";
import { useResource } from "../lib/useResource";
import { usePreferences } from "../state/Preferences";
import { Copy, Glass, Skeleton, phone, useLiquidGlass } from "./UI";
import { PriceFlash } from "./PriceFlash";
import { signedPercent, withSign } from "../lib/format";

export type RangeKey = (typeof MARKET_RANGES)[number]["key"];

/** Yields, futures and spreads have no stock page: like the Web, open their source instead. */
const openInstrument = ({ sourceUrl, symbol }: MarketInstrument) =>
  sourceUrl
    ? void Linking.openURL(sourceUrl).catch(() => undefined)
    : router.push(`/stock/${encodeURIComponent(symbol)}`);

type Bar = { date: string; close: number | null };

const loadSeries = async (
  instrument: MarketInstrument,
  range: RangeKey,
  signal: AbortSignal,
) => {
  const symbol = instrument.symbol;
  const spec = MARKET_RANGES.find((item) => item.key === range)!;
  let points: { date: string; close: number }[];
  if (instrument.source === "fred") {
    // FRED publishes daily observations only; intraday ranges show the latest days.
    const data = await apiRequest<{
      history: { date: string; value: number }[];
    }>(`/market/observations/${encodeURIComponent(symbol)}`, {
      signal,
      timeout: 20_000,
    });
    const all = data.history.map((p) => ({ date: p.date, close: p.value }));
    const days =
      range === "1D"
        ? 2
        : range === "1W"
          ? 6
          : range === "1M"
            ? 23
            : range === "3M"
              ? 66
              : 0;
    points = days ? all.slice(-days) : all;
    if (days) return points;
  } else {
    const isIntraday = !instrument.daily && (range === "1D" || range === "1W");
    const period = instrument.daily && range === "1D" ? "5d" : spec.period;
    const interval = instrument.daily ? "1d" : spec.interval;
    const data = await apiRequest<{ data: Bar[] }>(
      `/market/history/${encodeURIComponent(symbol)}?period=${period}&interval=${interval}${isIntraday ? "&prepost=true" : ""}`,
      { signal, timeout: 20_000 },
    );
    points = data.data.filter(
      (bar): bar is { date: string; close: number } =>
        bar.close !== null && Number.isFinite(bar.close),
    );
    if (instrument.daily && range === "1D") return points.slice(-2);
  }
  if (range === "1Y" || range === "QTD" || range === "YTD") {
    // These fetch extra history so the period's opening close is known.
    const last = points.at(-1)?.date.slice(0, 10) ?? "";
    const year = Number(last.slice(0, 4));
    const month = Number(last.slice(5, 7));
    const start =
      range === "1Y"
        ? `${year - 1}${last.slice(4)}`
        : range === "YTD"
          ? `${year - 1}-12-31`
          : `${year}-${String(Math.floor((month - 1) / 3) * 3).padStart(2, "0")}-31`;
    const from = points.findLastIndex((p) => p.date.slice(0, 10) <= start);
    return points.slice(Math.max(0, from));
  }
  return points;
};

export function Sparkline({
  values,
  color,
  height = phone(40),
}: {
  values: number[];
  color: string;
  height?: number;
}) {
  if (values.length < 2) return <View style={{ height }} />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values
    .map(
      (v, i) =>
        `${((i / (values.length - 1)) * 100).toFixed(2)},${(36 - ((v - min) / span) * 32).toFixed(2)}`,
    )
    .join(" ");
  return (
    <Svg
      width="100%"
      height={height}
      viewBox="0 0 100 40"
      preserveAspectRatio="none"
    >
      <Polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
      />
    </Svg>
  );
}

/**
 * The Web's StockTrend line: one polyline per session run, extended-hours runs at half
 * opacity, and in 1D a dotted line at the previous regular close (the first point).
 */
export function TrendLine({
  points,
  color,
  baseline = false,
  height = phone(28),
}: {
  points: TrendPoint[];
  color: string;
  baseline?: boolean;
  height?: number;
}) {
  const t = useTheme();
  const segments = trendSegments(points);
  if (!segments.length) return <View style={{ height }} />;
  // The dotted rule is drawn in device points so its dashes keep their size.
  const baselineY = baseline
    ? (Number(segments[0].points.split(" ")[0].split(",")[1]) / 40) * height
    : null;
  return (
    <View style={{ height }}>
      {baselineY != null && (
        <Svg
          width="100%"
          height={height}
          style={{ position: "absolute", left: 0, top: 0 }}
        >
          <Line
            x1="0"
            x2="100%"
            y1={baselineY}
            y2={baselineY}
            stroke={t.secondary}
            strokeOpacity={0.45}
            strokeWidth={1}
            strokeDasharray="1 3"
          />
        </Svg>
      )}
      <Svg
        width="100%"
        height={height}
        viewBox="0 0 100 40"
        preserveAspectRatio="none"
      >
        {segments.map((segment, index) => (
          <Polyline
            key={index}
            points={segment.points}
            fill="none"
            stroke={color}
            strokeOpacity={segment.session === "regular" ? 1 : 0.5}
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}
      </Svg>
    </View>
  );
}

/** A trend's colour from its own first and last points, as the Web's StockTrend picks it. */
function trendColor(
  points: TrendPoint[],
  t: ReturnType<typeof useTheme>,
): string {
  const change =
    points.length > 1 ? points[points.length - 1].value - points[0].value : 0;
  return change > 0 ? t.accent : change < 0 ? t.negative : t.secondary;
}

const PROXY_SESSION_EN = {
  pre: "pre-market",
  post: "after-hours",
  overnight: "overnight",
} as const;

/** The tracking ETF's current trading day, for an index card's extended-hours line. */
const loadProxyDay = (symbol: string, signal: AbortSignal) =>
  apiRequest<{ data: Bar[] }>(
    `/market/history/${encodeURIComponent(symbol)}?period=1d&interval=5m&prepost=true`,
    { signal, timeout: 20_000 },
  ).then((data) =>
    trendPoints(
      data.data.filter(
        (bar): bar is { date: string; close: number } =>
          bar.close !== null && Number.isFinite(bar.close),
      ),
      "5m",
    ),
  );

/** One index card: name and date, symbol, level, change over the range, sparkline. */
export function InstrumentCard({
  instrument,
  range,
  revision,
  fill = false,
}: {
  instrument: MarketInstrument;
  range: RangeKey;
  revision: number;
  /** Share a grid row's width (the Web's `xl:grid-cols-5`) instead of a fixed card. */
  fill?: boolean;
}) {
  const t = useTheme();
  const { locale } = usePreferences();
  const fred = instrument.source === "fred";
  const q = useResource(`card-quote:${instrument.symbol}:${revision}`, (s) =>
    fred ? Promise.resolve(null) : quote(instrument.symbol, s),
  );
  const series = useResource(
    `card-series:${instrument.symbol}:${range}:${revision}`,
    (s) => loadSeries(instrument, range, s),
    25_000,
  );
  useMarketPolling(series.refresh, 60_000, range === "1D" || range === "1W");
  useMarketPolling(q.refresh, 15_000, !fred && !instrument.daily);
  // Cash indices have no extended-hours prints: the Web shows the tracking ETF's day instead.
  const proxySymbol = range === "1D" ? instrument.extendedProxy : undefined;
  const proxyQuote = useResource(
    `card-proxy-quote:${proxySymbol ?? "-"}:${revision}`,
    (s) => (proxySymbol ? quote(proxySymbol, s) : Promise.resolve(null)),
  );
  const proxySeries = useResource(
    `card-proxy-day:${proxySymbol ?? "-"}:${revision}`,
    (s) => (proxySymbol ? loadProxyDay(proxySymbol, s) : Promise.resolve(null)),
    25_000,
  );
  useMarketPolling(proxySeries.refresh, 60_000, !!proxySymbol);
  useMarketPolling(proxyQuote.refresh, 15_000, !!proxySymbol);
  const proxyLive = proxySymbol
    ? latestQuote(proxyQuote.data ?? undefined)
    : null;
  const proxyDay = proxySeries.data
    ? currentTradingDay(augmentTrendWithQuote(proxySeries.data, proxyLive))
    : null;
  const indexLast = series.data?.at(-1)?.date;
  const proxyLast = proxyDay?.at(-1);
  // Only once the ETF trades after the index's last calculated value, outside regular hours.
  const proxyActive = Boolean(
    proxyDay &&
    proxyDay.length > 1 &&
    proxyLast?.session &&
    proxyLast.session !== "regular" &&
    indexLast &&
    Date.parse(proxyLast.date) > Date.parse(indexLast),
  );
  const proxySession =
    proxyActive && proxyLast?.session && proxyLast.session !== "regular"
      ? proxyLast.session
      : null;
  const proxyPercent =
    proxyActive && proxyDay
      ? proxyLive &&
        proxyLive.session !== "regular" &&
        proxyLive.changePercent != null
        ? proxyLive.changePercent
        : ((proxyDay.at(-1)!.value - proxyDay[0].value) / proxyDay[0].value) *
          100
      : null;
  const extended =
    range === "1D" && !instrument.daily
      ? latestQuote(q.data ?? undefined)
      : null;
  const values = withChartQuote(series.data ?? [], extended).map(
    (point) => point.close,
  );
  const session =
    extended && extended.session !== "regular" ? extended.session : null;
  const regularPercent = q.data?.change_percent ?? null;
  const first = values[0];
  const last = values.at(-1);
  // Yields change in basis points; prices and levels show the move and its percent.
  const points = instrument.unit === "percent";
  const versusPriorClose = range === "1D" && !fred;
  const value = extended?.price ?? q.data?.current_price ?? last ?? null;
  // Only live ticks flash, as on the Web: a closed daily series is not a price change.
  const liveValue = fred || instrument.daily ? undefined : value;
  const flashIdentity = `${instrument.symbol}:${range}`;
  const delta = versusPriorClose
    ? session && q.data && extended
      ? extended.price - (q.data.current_price ?? extended.price)
      : (q.data?.change ?? null)
    : value != null && first != null
      ? value - first
      : null;
  const percent = versusPriorClose
    ? (extended?.changePercent ?? q.data?.change_percent ?? null)
    : delta != null && first
      ? (delta / Math.abs(first)) * 100
      : null;
  const change = points ? delta : percent;
  const fmt = (n: number) =>
    new Intl.NumberFormat("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(n);
  const changeText =
    delta == null
      ? null
      : points
        ? withSign(delta, (magnitude) => `${fmt(magnitude * 100)} bp`)
        : percent == null
          ? null
          : `${withSign(delta, fmt)} (${signedPercent(percent)})`;
  const spec = MARKET_RANGES.find((item) => item.key === range)!;
  const rangeLabel = versusPriorClose
    ? null
    : locale === "en"
      ? spec.en
      : spec.zh;
  const date = series.data?.at(-1)?.date.slice(0, 10) ?? "";
  const positive = (change ?? 0) >= 0;
  const color = change == null ? t.secondary : positive ? t.accent : t.negative;
  const name = locale === "en" ? instrument.en : instrument.zh;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      onPress={() => openInstrument(instrument)}
      style={({ pressed }) => ({
        opacity: pressed ? 0.7 : 1,
        ...(fill ? { flex: 1, minWidth: 0 } : null),
      })}
    >
      {/* Fill the row's height, so a card without a session line matches its neighbours. */}
      <Glass
        interactive
        style={{
          flex: 1,
          width: fill ? undefined : phone(180),
          padding: fill ? 16 : 12,
          gap: 1,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            gap: 6,
          }}
        >
          <View style={{ flex: 1 }}>
            <Copy size={14} lines={1} localize={false}>
              {name}
            </Copy>
          </View>
          <Copy size={12} muted localize={false}>
            {date ? `${date.slice(5, 7)}/${date.slice(8, 10)}` : "—"}
          </Copy>
        </View>
        <Copy size={12} muted lines={1} localize={false}>
          {instrument.symbol}
        </Copy>
        {value == null && q.loading ? (
          <Skeleton width="70%" height={18} style={{ marginTop: 6 }} />
        ) : (
          <PriceFlash
            value={liveValue}
            identity={flashIdentity}
            style={{ marginTop: 6, alignSelf: "flex-start" }}
          >
            <Copy size={20} bold localize={false}>
              {value == null ? "—" : `${fmt(value)}${points ? "%" : ""}`}
            </Copy>
          </PriceFlash>
        )}
        {changeText == null ? (
          <Copy size={12} muted>
            {q.loading || series.loading ? " " : "暂无涨跌数据"}
          </Copy>
        ) : (
          <PriceFlash
            value={liveValue}
            identity={flashIdentity}
            style={{ alignSelf: "flex-start" }}
          >
            <Copy size={12} color={color} lines={1} localize={false}>
              {changeText}
            </Copy>
          </PriceFlash>
        )}
        {(session || rangeLabel) && (
          <Copy size={12} muted lines={1}>
            {session && extended
              ? quoteSessionLabel(extended, true)
              : rangeLabel}
          </Copy>
        )}
        {/* The Web keeps the regular close in a hover tooltip; a phone has no hover, so the
            close shows on its own line and the extended move is not read as the day's. */}
        {session && regularPercent != null && (
          <View style={{ flexDirection: "row", gap: 4 }}>
            <Copy size={12} muted>
              收盘
            </Copy>
            <Copy
              size={12}
              lines={1}
              localize={false}
              color={regularPercent >= 0 ? t.accent : t.negative}
            >
              {signedPercent(regularPercent)}
            </Copy>
          </View>
        )}
        {proxySession && proxyPercent != null && (
          <View
            style={{ flexDirection: "row", gap: 4 }}
            accessibilityLabel={
              locale === "en"
                ? `${name} is calculated 09:30–16:00 ET; the line is the ${proxySymbol} ETF's ${PROXY_SESSION_EN[proxySession]} trades, versus its last close: ${signedPercent(proxyPercent)}`
                : `${name}只在美东 09:30–16:00 计算；走势为 ${proxySymbol} ETF 的${shortSessionLabels[proxySession]}成交，较其上一收盘：${signedPercent(proxyPercent)}`
            }
          >
            <Copy size={11} muted lines={1} localize={false}>
              {`${proxySymbol} ETF ·`}
            </Copy>
            <Copy size={11} muted>
              {shortSessionLabels[proxySession]}
            </Copy>
            <Copy
              size={11}
              bold
              localize={false}
              color={proxyPercent >= 0 ? t.accent : t.negative}
            >
              {signedPercent(proxyPercent)}
            </Copy>
          </View>
        )}
        {/* Pinned to the bottom, so sparklines line up across a row. */}
        <View style={{ marginTop: "auto", paddingTop: 8 }}>
          {series.loading && !series.data ? (
            <Skeleton height={phone(40)} />
          ) : proxyActive && proxyDay ? (
            // ETF prices are not index points: the line is a reference, not the headline.
            <TrendLine
              points={proxyDay}
              color={(proxyPercent ?? 0) >= 0 ? t.accent : t.negative}
              baseline
              height={phone(40)}
            />
          ) : (
            <Sparkline values={values} color={color} />
          )}
        </View>
      </Glass>
    </Pressable>
  );
}

export function InstrumentRow({
  instruments,
  range,
  revision,
}: {
  instruments: readonly MarketInstrument[];
  range: RangeKey;
  revision: number;
}) {
  const desktop = useDesktop();
  const wide = useRail();
  // The Web lays the cards in one row of equal columns at `xl` (up to five per row).
  if (wide)
    return (
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
        {Array.from({ length: Math.ceil(instruments.length / 5) }, (_, row) => (
          <View
            key={row}
            style={{ flexDirection: "row", gap: 16, width: "100%" }}
          >
            {instruments.slice(row * 5, row * 5 + 5).map((item) => (
              <InstrumentCard
                key={item.symbol}
                instrument={item}
                range={range}
                revision={revision}
                fill
              />
            ))}
            {Array.from(
              { length: 5 - instruments.slice(row * 5, row * 5 + 5).length },
              (_, i) => (
                <View key={`gap-${i}`} style={{ flex: 1 }} />
              ),
            )}
          </View>
        ))}
      </View>
    );
  const inset = desktop ? 32 : phone(16);
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginHorizontal: -inset }}
      contentContainerStyle={{ gap: phone(12), paddingHorizontal: inset }}
    >
      {instruments.map((item) => (
        <InstrumentCard
          key={item.symbol}
          instrument={item}
          range={range}
          revision={revision}
        />
      ))}
    </ScrollView>
  );
}

type ComparisonRowData = {
  instrument: MarketInstrument;
  snapshot: ReturnType<typeof comparisonSnapshot>;
  failed: boolean;
};

async function loadComparison(
  instrument: MarketInstrument,
  signal: AbortSignal,
): Promise<ComparisonRowData> {
  try {
    const history: MarketObservation[] =
      instrument.source === "fred"
        ? (
            await apiRequest<{ history: MarketObservation[] }>(
              `/market/observations/${encodeURIComponent(instrument.symbol)}`,
              { signal, timeout: 20_000 },
            )
          ).history
        : (
            await apiRequest<{ data: Bar[] }>(
              `/market/history/${encodeURIComponent(instrument.symbol)}?period=2y&interval=1d`,
              { signal, timeout: 20_000 },
            )
          ).data
            .filter((b) => b.close !== null && Number.isFinite(b.close))
            .map((b) => ({ date: b.date.slice(0, 10), value: b.close! }));
    const through = completedComparisonDate(instrument);
    return {
      instrument,
      snapshot: comparisonSnapshot(
        history.filter((p) => p.date.slice(0, 10) <= through),
        instrument,
      ),
      failed: false,
    };
  } catch (error) {
    if (signal.aborted) throw error;
    return {
      instrument,
      snapshot: comparisonSnapshot([], instrument),
      failed: true,
    };
  }
}

// The Web's column widths: fixed name and close columns, the periods sharing the rest.
const PHONE_COLS = { name: 112, value: 100, period: 92 };
const DESKTOP_COLS = { name: 184, value: 132, period: 108 };

/** The Web's list view (MarketComparison): latest close and every period's change. */
export function ComparisonTable({
  instruments,
  revision,
}: {
  instruments: readonly MarketInstrument[];
  revision: number;
}) {
  const t = useTheme();
  const { locale } = usePreferences();
  const rows = useResource(
    `comparison:${instruments.map((i) => i.symbol).join(",")}:${revision}`,
    (signal) =>
      Promise.all(instruments.map((item) => loadComparison(item, signal))),
    60_000,
  );
  const desktop = useDesktop();
  const cols = desktop ? DESKTOP_COLS : PHONE_COLS;
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<string | null>(null);
  // The periods share whatever the window leaves; below their minimum the table scrolls.
  const period = Math.max(
    cols.period,
    Math.floor((width - cols.name - cols.value) / COMPARISON_PERIODS.length),
  );
  const cell = {
    paddingHorizontal: desktop ? 12 : 10,
    justifyContent: "center",
  } as const;
  const end = { alignItems: "flex-end" } as const;
  const headHeight = desktop ? 48 : 40;
  const noteOf = (instrument: MarketInstrument) =>
    desktop && instrument.source !== "fred" ? instrument.note : undefined;
  const rowStyle = (instrument: MarketInstrument) => ({
    // Both panes draw the same row, so its height is fixed rather than measured.
    height: desktop ? (noteOf(instrument) ? 76 : 60) : 52,
    borderTopWidth: 1,
    borderColor: t.border,
    backgroundColor: hover === instrument.symbol ? t.field : "transparent",
  });
  const hoverProps = (instrument: MarketInstrument) => ({
    onHoverIn: () => setHover(instrument.symbol),
    onHoverOut: () =>
      setHover((now) => (now === instrument.symbol ? null : now)),
  });
  const pending = rows.loading && !rows.data;
  const closeText = (row: ComparisonRowData | undefined) => {
    const value = row?.snapshot.value;
    if (!row || value == null) return "—";
    const { unit, symbol } = row.instrument;
    if (unit === "percent") return `${indexValue(value)}%`;
    return unit === "points" || isMarketIndex(symbol)
      ? indexValue(value)
      : money(value);
  };
  return (
    <Glass clear style={{ padding: 0, overflow: "hidden" }}>
      <View
        style={{ flexDirection: "row" }}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      >
        <View
          style={{
            width: cols.name,
            borderRightWidth: 1,
            borderColor: t.border,
          }}
        >
          <View style={[cell, { height: headHeight, backgroundColor: t.wash }]}>
            <Copy size={12} muted>
              标的 / 日期
            </Copy>
          </View>
          {instruments.map((instrument, index) => {
            const row = rows.data?.[index];
            const note = noteOf(instrument);
            return (
              <Pressable
                key={instrument.symbol}
                accessibilityRole={instrument.sourceUrl ? "link" : "button"}
                onPress={() => openInstrument(instrument)}
                {...hoverProps(instrument)}
                style={({ pressed }) => [
                  cell,
                  rowStyle(instrument),
                  { gap: desktop ? 2 : 0, opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <Copy size={13} bold lines={1} localize={false}>
                  {locale === "en" ? instrument.en : instrument.zh}
                </Copy>
                {row?.failed ? (
                  <Copy size={11} role="link" onPress={rows.refresh}>
                    暂不可用 · 重试
                  </Copy>
                ) : (
                  <Copy size={11} muted lines={1} localize={false}>
                    {`${instrument.symbol} · ${row?.snapshot.date ? row.snapshot.date.slice(5) : "—"}`}
                  </Copy>
                )}
                {!!note && (
                  <Copy size={11} muted lines={1} localize={false}>
                    {locale === "en" ? note.en : note.zh}
                  </Copy>
                )}
              </Pressable>
            );
          })}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View>
            <View
              style={{
                flexDirection: "row",
                height: headHeight,
                backgroundColor: t.wash,
              }}
            >
              <View style={[cell, end, { width: cols.value }]}>
                <Copy size={12} muted>
                  最新收盘
                </Copy>
              </View>
              {COMPARISON_PERIODS.map((item) => (
                <View key={item.key} style={[cell, end, { width: period }]}>
                  <Copy size={12} muted localize={false}>
                    {locale === "en" ? item.en : item.zh}
                  </Copy>
                </View>
              ))}
            </View>
            {instruments.map((instrument, index) => {
              const row = rows.data?.[index];
              const unit = row?.snapshot.unit;
              const suffix =
                unit === "percent"
                  ? "%"
                  : unit === "pp"
                    ? " pp"
                    : locale === "en"
                      ? " pts"
                      : " 点";
              return (
                <Pressable
                  key={instrument.symbol}
                  // The name column already offers this row to screen readers as a control.
                  accessible={false}
                  onPress={() => openInstrument(instrument)}
                  {...hoverProps(instrument)}
                  style={[rowStyle(instrument), { flexDirection: "row" }]}
                >
                  <View style={[cell, end, { width: cols.value }]}>
                    {pending ? (
                      <Skeleton width={56} height={14} />
                    ) : (
                      <Copy size={14} bold lines={1} localize={false}>
                        {closeText(row)}
                      </Copy>
                    )}
                  </View>
                  {COMPARISON_PERIODS.map((item) => {
                    const value = row?.snapshot.changes[item.key] ?? null;
                    const rounded =
                      value === null
                        ? null
                        : Math.round(Math.abs(value) * 100) / 100;
                    const direction = rounded ? (value! > 0 ? 1 : -1) : 0;
                    return (
                      <View
                        key={item.key}
                        style={[cell, end, { width: period }]}
                      >
                        {pending ? (
                          <Skeleton width={44} height={12} />
                        ) : (
                          <Copy
                            size={13}
                            lines={1}
                            localize={false}
                            color={
                              direction > 0
                                ? t.accent
                                : direction < 0
                                  ? t.negative
                                  : t.secondary
                            }
                          >
                            {rounded === null
                              ? "—"
                              : withSign(
                                  value!,
                                  (magnitude) =>
                                    `${magnitude.toFixed(2)}${suffix}`,
                                  { digits: 2 },
                                )}
                          </Copy>
                        )}
                      </View>
                    );
                  })}
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      </View>
    </Glass>
  );
}

/** The Web's Cards / List display switch: two icon-only segments. */
export function ViewToggle({
  value,
  onChange,
}: {
  value: "card" | "list";
  onChange: (value: "card" | "list") => void;
}) {
  const t = useTheme();
  const glass = useLiquidGlass();
  const desktop = useDesktop();
  // iOS draws the switch as the same native Liquid Glass track as the range tabs.
  if (glass && glassTabsAvailable && !desktop)
    return (
      <GlassTabs
        size="sm"
        values={[
          ["card", "卡片"],
          ["list", "列表"],
        ]}
        icons={{ card: "square.grid.2x2", list: "list.bullet" }}
        value={value}
        onChange={(key) => onChange(key as "card" | "list")}
      />
    );
  return (
    <View
      style={{
        flexDirection: "row",
        gap: 2,
        padding: 3,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: t.rim,
      }}
    >
      {(
        [
          ["card", "square.grid.2x2", "grid_view", "卡片"],
          ["list", "list.bullet", "list", "列表"],
        ] as const
      ).map(([key, ios, android, label]) => (
        <Pressable
          key={key}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ selected: value === key }}
          hitSlop={{ top: 8, bottom: 8 }}
          onPress={() => onChange(key)}
          style={{
            // Wide windows: the Web's labelled pills (卡片 / 列表).
            width: desktop ? undefined : phone(32),
            height: desktop ? 36 : phone(32),
            paddingHorizontal: desktop ? 14 : 0,
            flexDirection: "row",
            gap: 6,
            borderRadius: 999,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: value === key ? t.thumb : "transparent",
          }}
        >
          <SymbolView
            name={{ ios, android, web: android } as never}
            size={13}
            tintColor={value === key ? t.onThumb : t.text}
          />
          {desktop && (
            <Copy size={13} bold color={value === key ? t.onThumb : t.text}>
              {label}
            </Copy>
          )}
        </Pressable>
      ))}
    </View>
  );
}

/**
 * The Web's StockTrend: a stock's line over the market range. 1D shows only the current US
 * trading day from the previous regular close (dotted), extended sessions dimmed, and the
 * colour follows the line itself.
 */
export function MiniTrend({
  symbol,
  range,
  revision,
  height = phone(28),
  latest = null,
}: {
  symbol: string;
  range: RangeKey;
  revision: number;
  height?: number;
  latest?: ReturnType<typeof latestQuote>;
}) {
  const t = useTheme();
  const series = useResource(
    `mini-trend:${symbol}:${range}:${revision}`,
    (s) => loadSeries({ symbol, en: symbol, zh: symbol }, range, s),
    25_000,
  );
  const spec = MARKET_RANGES.find((item) => item.key === range)!;
  const intraday = /^\d+[mh]$/.test(spec.interval);
  const oneDay = intraday && spec.period === "1d";
  useMarketPolling(series.refresh, 60_000, intraday);
  if (series.loading && !series.data) return <Skeleton height={height} />;
  const points = trendPoints(series.data ?? [], spec.interval);
  const live = intraday ? augmentTrendWithQuote(points, latest) : points;
  const line = oneDay ? currentTradingDay(live) : live;
  if (line.length < 2)
    return (
      <View style={{ height, alignItems: "center", justifyContent: "center" }}>
        <Copy size={12} muted localize={false}>
          —
        </Copy>
      </View>
    );
  return (
    <TrendLine
      points={line}
      color={trendColor(line, t)}
      baseline={oneDay}
      height={height}
    />
  );
}
