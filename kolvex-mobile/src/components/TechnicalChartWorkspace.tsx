import { ReplayControls } from "./ChartReplay";
import {
  beginReplay,
  replayBars,
  replayWindow,
  seekReplay,
  type ReplaySession,
} from "../lib/chart/replay";
import {
  latestQuote,
  positive,
  quoteSessionLabel,
  shortSessionLabels,
  type ChartQuote,
} from "../lib/chartQuote";
import { useMarketPolling } from "../lib/useMarketPolling";
// The Web's fullscreen advanced chart (PriceChart's dialog around ChartView mode="advanced")
// laid out as it is on a phone: header, OHLC line, drawing toolbar, price header, plot,
// range bar with the interval menu, chart toggles, drawing layers and the oscillator.
import {
  ActionSheetIOS,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChartCardSkeleton } from "./Skeletons";
import {
  INITIAL_PLACEMENT,
  useChartGestures,
  type Placement,
} from "../lib/useChartGestures";
import { apiRequest } from "../lib/http";
import { useResource } from "../lib/useResource";
import { useStoredState } from "../lib/useStoredState";
import { validBars } from "../lib/technicalData";
import { useText } from "../lib/i18n";
import { useTheme } from "../lib/theme";
import {
  drawingColors,
  drawingGroupLabels,
  drawingGroups,
  type AiTechnicalAnalysis,
  type ChartVersion,
  type Drawing,
  type DrawingGroup,
  type DrawingTool,
  type PriceBar,
} from "../lib/technicalTypes";
import {
  indicatorMeta,
  indicatorOrder,
  type IndicatorKey,
} from "../lib/technicalIndicators";
import {
  advancedHistoryQuery,
  advancedRanges,
  chartIntervals,
  rangeForInterval,
  defaultInterval,
  extendedDayStart,
  intervalLabels,
  isIntraday,
  rangeIntervals,
  rangeLabels,
  rangeStart,
  type AdvancedRange,
  type ChartInterval,
} from "../lib/chartTimeframes";
import { analysisDrawings, planDrawings } from "../lib/aiDrawings";
import { keptAiDrawings, storedAfterEdit } from "../lib/removedAiDrawings";
import { useSyncedDrawings, syncLabels } from "../lib/useSyncedDrawings";
import { klineForecast, type KlineForecast } from "../lib/stockExtrasApi";
import { Button, Chip, Copy } from "./UI";
import { Filters } from "./Content";
import type { CallEvent } from "./CandleGraph";
import {
  AXIS,
  AdvancedChart,
  OscillatorPane,
  formatPrice,
  oscillatorLabels,
  priceDomain,
  useChartColors,
  type Oscillator,
  type PriceDomain,
} from "./AdvancedChart";
import {
  ChartControlStrip,
  ChartHeader,
  ChartToolbar,
  RangeTrack,
  ToolButton,
  TOOLS,
} from "./ChartToolbar";
import { ChartSettingsDialog } from "./ChartSettings";
import { Popover, SelectMenu } from "./DesktopControls";
import {
  DEFAULT_CHART_SETTINGS,
  parseChartSettings,
  type ChartSettings,
} from "../lib/chart/settings";
import { useAuth } from "../state/Auth";
import { usePreferences } from "../state/Preferences";
import { ChartAiPanel } from "./TechnicalAI";
import { signedPercent } from "../lib/format";
import {
  isMac,
  useChartFillsWindow,
  useContentDimensions,
  useDesktop,
} from "../lib/layout";
import { pinchWindow } from "../lib/chartWindow";
import { canFullscreen, setChartFullscreen } from "../lib/chartFullscreen";
import type { ChartKey } from "../../modules/kolvex-desktop";
import { ChartTerminalRail } from "./ChartTerminalRail";
import type { SidePanelLayout } from "../lib/chartSidePanels";
import { SearchPill } from "./SearchPill";
import { isSymbol } from "../lib/models";

const DEFAULT_INDICATORS: IndicatorKey[] = [
  "volume",
  "vwap",
  "ema20",
  "ema50",
  "ema200",
];
const MIN_BARS = 8;
/** The chart's side padding, and the gap between its header and the plot. */
const CHART_PADDING = 16;
const AREA_GAP = 4;
/** The oscillator's plot height; its tab row adds 28pt. */
const OSC_HEIGHT = 64;
const DESKTOP_OSC_HEIGHT = 80;
const fixedPrice = (v: number) =>
  v.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const formatVolume = (v: number) =>
  v >= 1e9
    ? `${(v / 1e9).toFixed(2)}B`
    : v >= 1e6
      ? `${(v / 1e6).toFixed(2)}M`
      : v >= 1e3
        ? `${(v / 1e3).toFixed(1)}K`
        : String(v);

function IconButton({
  icon,
  label,
  onPress,
  active = false,
  disabled = false,
  children,
}: {
  icon?: SymbolViewProps["name"];
  label: string;
  onPress: () => void;
  active?: boolean;
  disabled?: boolean;
  children?: React.ReactNode;
}) {
  const t = useTheme();
  const text = useText();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={text(label)}
      accessibilityState={{ selected: active, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: active
          ? t.washStrong
          : pressed
            ? t.wash
            : "transparent",
        opacity: disabled ? 0.4 : 1,
      })}
    >
      {children ?? (
        <SymbolView
          name={icon!}
          size={16}
          weight="medium"
          tintColor={active ? t.text : t.secondary}
        />
      )}
    </Pressable>
  );
}

function Sheet({
  visible,
  title,
  onClose,
  children,
}: React.PropsWithChildren<{
  visible: boolean;
  title: string;
  onClose: () => void;
}>) {
  const t = useTheme();
  const text = useText();
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={{ flex: 1, backgroundColor: t.background }}>
        <View style={{ alignItems: "center", paddingTop: 8 }}>
          <View
            style={{
              width: 36,
              height: 4,
              borderRadius: 2,
              backgroundColor: t.border,
            }}
          />
        </View>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 16,
            paddingTop: 6,
          }}
        >
          <Copy size={16} bold>
            {title}
          </Copy>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={text("关闭")}
            onPress={onClose}
            style={{
              width: 44,
              height: 44,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <SymbolView name="xmark" size={15} tintColor={t.secondary} />
          </Pressable>
        </View>
        <ScrollView
          contentContainerStyle={{
            padding: 16,
            paddingTop: 4,
            gap: 16,
            paddingBottom: 48,
          }}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      </View>
    </Modal>
  );
}

function ToggleRow({
  icon,
  label,
  detail,
  value,
  onChange,
}: {
  icon: SymbolViewProps["name"];
  label: string;
  detail?: string;
  value: boolean;
  onChange: (next: boolean) => void;
}) {
  const t = useTheme();
  const text = useText();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: 52,
      }}
    >
      <SymbolView name={icon} size={17} tintColor={t.secondary} />
      <View style={{ flex: 1 }}>
        <Copy size={15}>{label}</Copy>
        {detail && (
          <Copy size={12} muted>
            {detail}
          </Copy>
        )}
      </View>
      <Switch
        accessibilityLabel={text(label)}
        value={value}
        onValueChange={onChange}
        trackColor={{ true: t.brand }}
        thumbColor={value ? t.knob : undefined}
      />
    </View>
  );
}

const anySettings = (v: unknown): v is ChartSettings => !!v;

function CallsLegend() {
  const t = useTheme();
  return (
    <Copy size={12} muted>
      <Copy size={12} color={t.chartUp} localize={false}>
        ▲
      </Copy>
      看多{" "}
      <Copy size={12} color={t.chartDown} localize={false}>
        ▼
      </Copy>
      看空 为博主观点
    </Copy>
  );
}

export function TechnicalChartWorkspace({
  symbol,
  onSelectSymbol,
  panelLayout,
  onPanelChange,
}: {
  symbol: string;
  onSelectSymbol?: (symbol: string) => void;
  panelLayout?: SidePanelLayout;
  onPanelChange?: (layout: SidePanelLayout) => void;
}) {
  const t = useTheme();
  const text = useText();
  const { locale } = usePreferences();
  const insets = useSafeAreaInsets();
  const paddingTop = insets.top + 2;
  const paddingBottom = Math.max(insets.bottom - 8, 8);
  const screen = useContentDimensions();
  const desktop = useDesktop();
  const terminal = !!onSelectSymbol && !!panelLayout && !!onPanelChange;
  const [replay, setReplay] = useState<ReplaySession | null>(null);
  const withRail = terminal && desktop && !replay;
  const windowWidth = useWindowDimensions().width;
  // The Web's clamp(19rem, 24vw, 26rem) column beside its 44px icon rail.
  const railWidth = panelLayout?.open.length
    ? Math.min(Math.max(windowWidth * 0.24, 304), 416) + 44
    : 44;
  const fillsWindow = useChartFillsWindow();
  const [savedSettings, setSettings] = useStoredState<ChartSettings>(
    "kolvex:chart-settings",
    DEFAULT_CHART_SETTINGS,
    anySettings,
  );
  const settings = useMemo(
    () => parseChartSettings(savedSettings),
    [savedSettings],
  );
  const [ticker, setTicker] = useState(symbol);
  const [invalidTicker, setInvalidTicker] = useState(false);
  const submitTicker = () => {
    const candidate = ticker.trim().replace(/^\$/, "").toUpperCase();
    if (!isSymbol(candidate)) {
      setInvalidTicker(true);
      return false;
    }
    setTicker(candidate);
    onSelectSymbol?.(candidate);
    return true;
  };
  const { resolve } = useChartColors();
  const session = useAuth().session;
  const user = session?.user.id;

  // --- timeframe and history ---------------------------------------------------------
  const [range, setRange] = useState<AdvancedRange>("3M");
  const [interval, setChartInterval] = useState<ChartInterval>(
    defaultInterval["3M"],
  );
  const query = advancedHistoryQuery(range, interval);
  const intraday = isIntraday(interval);
  const wholeSession = range === "1D" && intraday;
  const extendedHours = intraday && settings.extendedHours;
  const displayQuery = extendedHours ? `${query}&prepost=true` : query;
  const history = useResource(
    `advanced:${symbol}:${displayQuery}`,
    async (signal) => {
      const data = await apiRequest<{ data: PriceBar[] }>(
        `/market/history/${encodeURIComponent(symbol)}?${displayQuery}`,
        { signal },
      );
      return validBars(data.data);
    },
  );
  const bars = useMemo(
    () => (replay ? replayBars(replay) : (history.data ?? [])),
    [history.data, replay],
  );
  const count = bars.length;
  useMarketPolling(history.refresh, 60_000, intraday && !replay);
  const quote = useResource(`chart-quote:${symbol}`, (signal) =>
    apiRequest<ChartQuote>(`/market/quote/${encodeURIComponent(symbol)}`, {
      signal,
    }),
  );
  useMarketPolling(quote.refresh, 15_000, !replay);
  const opinions = useResource(`chart-calls:${symbol}`, (signal) =>
    apiRequest<{ opinions?: CallEvent[] }>(
      `/youtube-opinions/stocks/${encodeURIComponent(symbol)}`,
      { signal, timeout: 30_000 },
    ).then((data) => data.opinions ?? []),
  );

  // --- view window (count / offset from the newest bar), like the Web's GraphView --------
  const [win, setWin] = useState<{ count: number; offset: number } | null>(
    null,
  );
  const [placement, setPlacement] = useState(INITIAL_PLACEMENT);
  const defaultCount = useMemo(() => {
    if (!count) return 0;
    const extendedStart =
      wholeSession &&
      extendedHours &&
      quote.data?.exchange_timezone_name === "America/New_York"
        ? extendedDayStart(
            bars.map((bar) => bar.date),
            interval,
          )
        : null;
    const from =
      extendedStart ?? rangeStart(range, Date.parse(bars[count - 1].date));
    if (from === null) return count;
    const first = bars.findIndex((b) => Date.parse(b.date) >= from);
    return Math.max(
      Math.min(MIN_BARS, count),
      first < 0 ? count : count - first,
    );
  }, [
    bars,
    count,
    range,
    interval,
    wholeSession,
    extendedHours,
    quote.data?.exchange_timezone_name,
  ]);
  const windowCount = replay
    ? count - replayWindow(replay.span, count - 1).start
    : Math.max(1, Math.min(count, win?.count ?? defaultCount));
  const offset = Math.max(
    0,
    Math.min(replay?.offset ?? win?.offset ?? 0, count - windowCount),
  );
  /** Auto-scale off holds the price scale that was on screen, as the Web does. */
  const [domain, setDomain] = useState<PriceDomain | null>(null);
  const autoScale = !domain;
  const [panMode, setPanMode] = useState(false);
  const resetView = () => {
    if (replay) {
      setReplay({ ...replay, span: defaultCount, offset: 0 });
      setDomain(null);
      return;
    }
    setWin(null);
    setDomain(null);
    setActive(null);
  };
  const gestureWindow = useMemo(
    () => ({
      length: count,
      count: windowCount,
      offset,
      min: MIN_BARS,
      max: count,
    }),
    [count, windowCount, offset],
  );
  const onGesture = useCallback(
    (next: { count: number; offset: number }, placed?: Placement) => {
      if (placed) setPlacement(placed);
      if (replay)
        setReplay(
          (s) =>
            s && {
              ...s,
              span: next.count,
              offset: next.offset,
              playing: false,
            },
        );
      else setWin({ count: next.count, offset: next.offset });
    },
    [replay, setWin],
  );

  // --- preferences -------------------------------------------------------------------
  const [indicators, setIndicators] = useStoredState<IndicatorKey[]>(
    "kolvex:chart-indicators:advanced",
    DEFAULT_INDICATORS,
    (v): v is IndicatorKey[] =>
      Array.isArray(v) && v.every((k) => k in indicatorMeta),
  );
  const [oscillator, setOscillator] = useStoredState<Oscillator | null>(
    "kolvex:chart-oscillator",
    "kdj",
    (v): v is Oscillator | null =>
      v === null || v === "kdj" || v === "macd" || v === "rsi",
  );
  const [layerPrefs, setLayerPrefs] = useStoredState<
    Partial<Record<DrawingGroup, boolean>>
  >(
    "kolvex:chart-layers",
    {},
    (v): v is Partial<Record<DrawingGroup, boolean>> =>
      !!v && typeof v === "object",
  );
  const narrow = screen.width - 32 - 56 < 480;
  const layerOn = (g: DrawingGroup) =>
    layerPrefs[g] ?? !(narrow && (g === "trend" || g === "pattern"));
  const hiddenGroups = new Set(drawingGroups.filter((g) => !layerOn(g)));

  // --- drawings ----------------------------------------------------------------------
  const synced = useSyncedDrawings(symbol, user);
  const [tool, setTool] = useState<DrawingTool>("cursor");
  const [color, setColor] = useState(drawingColors[0]);
  const [magnet, setMagnet] = useState(true);
  const [showCalls, setShowCalls] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [liveActive, setActive] = useState<number | null>(null);
  const active = replay
    ? ((desktop ? liveActive : null) ??
      (replay.choosing ? replay.position : null))
    : liveActive;
  // The crosshair would stay behind while the candles move under it.
  // No `useCallback` here: the compiler cannot keep it, and then skips this whole component,
  // which redraws the page for every bar the pointer crosses.
  const clearActive = () => setActive(null);
  const inspect = (index: number | null) => {
    if (!replay) setActive(index);
    else if (index !== null && replay.choosing)
      setReplay((s) => s && seekReplay(s, index));
  };

  // --- saved AI analysis and drawings (the current version, as the Web loads it) ------
  const [analysis, setAnalysis] = useState<AiTechnicalAnalysis | null>(null);
  const [aiDrawingsResult, setAiDrawingsResult] =
    useState<AiTechnicalAnalysis | null>(null);
  const [drawingsHidden, setDrawingsHidden] = useState(false);
  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    for (const kind of ["technical", "drawings"] as const)
      apiRequest<{ current: ChartVersion | null }>(
        `/market/analysis-history/${symbol}?kind=${kind}&limit=1&offset=0`,
        { signal: controller.signal, authenticated: true, expectedUser: user },
      )
        .then((data) => {
          const current = data.current;
          if (!current) return;
          const payload = { ...current.payload, version_id: current.id };
          if (kind === "technical") setAnalysis(payload);
          else setAiDrawingsResult(payload);
        })
        .catch(() => {});
    return () => controller.abort();
  }, [symbol, user]);
  const aiDrawings = useMemo(
    () =>
      keptAiDrawings(synced.drawings, [
        ...(analysis ? planDrawings(analysis) : []),
        ...(aiDrawingsResult ? analysisDrawings(aiDrawingsResult) : []),
      ]),
    [synced.drawings, analysis, aiDrawingsResult],
  );
  const manual = synced.drawings.filter((d) => d.source !== "ai");
  const shownAi = drawingsHidden ? [] : aiDrawings;
  const allDrawings = [...manual, ...shownAi];
  // Deleting an AI line stores a marker in the user's own drawings. A drag (`recordFrom` given)
  // never deletes, so AI lines that arrive while one is in progress are left alone.
  const setDrawings = (next: Drawing[], recordFrom?: Drawing[] | null) =>
    synced.setDrawings(
      storedAfterEdit(
        synced.drawings,
        recordFrom === undefined ? shownAi : [],
        next,
      ),
      recordFrom && storedAfterEdit(synced.drawings, [], recordFrom),
    );
  const selected = allDrawings.find((d) => d.id === selectedId) ?? null;

  // --- forecast ----------------------------------------------------------------------
  const [showForecast, setShowForecast] = useState(false);
  const forecastable = interval === "1d" || interval === "1wk";
  const forecastOn = forecastable && showForecast;
  const savedForecast =
    analysis?.forecast?.interval === interval ? analysis.forecast : null;
  const fetchForecast = forecastOn && !savedForecast && !!user;
  const forecastResource = useResource<KlineForecast | null>(
    `forecast:${symbol}:${interval}:${fetchForecast}`,
    (signal) =>
      fetchForecast
        ? klineForecast(symbol, interval, user!, signal)
        : Promise.resolve(null),
  );
  const forecast =
    !replay && forecastOn
      ? (savedForecast ?? forecastResource.data ?? null)
      : null;
  const forecastError = fetchForecast && !!forecastResource.error;

  // --- derived window values ---------------------------------------------------------
  const end = count - offset;
  const start = Math.max(0, end - windowCount);
  const extra = forecast && offset === 0 ? forecast.points.length + 2 : 0;
  const view = { start, end: end + extra };
  const setAutoScale = (on: boolean) =>
    setDomain(on ? null : priceDomain(bars, start, end - 1));
  /** Below 1 zooms in. The right-anchored setting keeps the newest shown bar in place. */
  const zoomBy = (factor: number) => {
    const next = pinchWindow(gestureWindow, 1 / factor);
    onGesture(
      settings.zoomAnchor === "right" ? { count: next.count, offset } : next,
    );
  };
  const gestures = useChartGestures({
    value: gestureWindow,
    onChange: onGesture,
    axis: isMac && !forecast ? AXIS : 0,
    request: placement.request,
    onPanStart: clearActive,
  });
  const lastVisible = Math.max(0, end - 1);
  const activeBar = active === null ? null : (bars[active] ?? null);
  const shownBar = activeBar ?? bars[lastVisible] ?? null;
  const firstShown = bars[start];
  const latest = latestQuote(quote.data, false);
  const extended = latestQuote(quote.data);
  const showQuote = !replay && !activeBar && !!latest && offset === 0;
  const baseline =
    !replay && range === "1D" && positive(quote.data?.previous_close)
      ? quote.data!.previous_close!
      : firstShown?.close;
  const displayedPrice = showQuote ? latest!.price : shownBar?.close;
  const vsPrevious = range === "1D" && baseline === quote.data?.previous_close;
  const displayedChange =
    displayedPrice !== undefined && baseline
      ? showQuote && vsPrevious && latest!.changePercent !== null
        ? latest!.changePercent
        : ((displayedPrice - baseline) / baseline) * 100
      : null;
  const showExtended = !replay && !!extended && extended.session !== "regular";
  const callsByBar = useMemo(() => {
    const map = new Map<
      number,
      { bullish: number; bearish: number; other: number }
    >();
    const events = opinions.data ?? [];
    if (!count) return map;
    const containing = interval === "1wk" || interval === "1mo";
    const starts = bars.map((b) => b.date.slice(0, 10));
    for (const o of events) {
      const date = o.opinion_date?.slice(0, 10);
      if (!date || date < starts[0]) continue;
      let index = containing
        ? starts.findLastIndex((s) => s <= date)
        : starts.findIndex((s) => s >= date);
      if (index === -1) {
        if (
          containing ||
          (Date.parse(date) - Date.parse(starts[starts.length - 1])) /
            86_400_000 >
            4
        )
          continue;
        index = starts.length - 1;
      }
      const entry = map.get(index) ?? { bullish: 0, bearish: 0, other: 0 };
      entry[
        o.sentiment === "bullish"
          ? "bullish"
          : o.sentiment === "bearish"
            ? "bearish"
            : "other"
      ] += 1;
      map.set(index, entry);
    }
    return map;
  }, [opinions.data, bars, count, interval]);
  const activeCalls =
    !replay && active !== null && showCalls
      ? callsByBar.get(active)
      : undefined;
  const presentGroups = drawingGroups.filter((g) =>
    aiDrawings.some((d) => d.group === g),
  );
  const [sheet, setSheet] = useState<
    "ai" | "settings" | "tools" | "colors" | "interval" | null
  >(null);
  // Beside the side panels the chart fills the window, so its size is known as soon as the
  // window's is. Measuring it first would draw the whole chart at the old size once more,
  // past the edges of a window that just left full screen.
  const [headerHeight, setHeaderHeight] = useState(0);
  const [measuredHeight, setMeasuredHeight] = useState(0);
  const areaHeight =
    withRail && headerHeight
      ? screen.height - paddingTop - headerHeight - AREA_GAP - paddingBottom
      : measuredHeight;
  const chartWidth = withRail
    ? screen.width - railWidth - 2 * CHART_PADDING
    : undefined;
  /** Desktop: the control strip and the replay bar sit between the plot and the oscillator. */
  const [stripHeight, setStripHeight] = useState(0);
  const oscHeight = desktop ? DESKTOP_OSC_HEIGHT : OSC_HEIGHT;
  const plotHeight = Math.max(
    200,
    areaHeight -
      (oscillator ? oscHeight + 28 : 0) -
      (desktop ? stripHeight : 0),
  );
  const barLabel = (bar: PriceBar) =>
    `${bar.date.slice(0, 10).replaceAll("-", "/")}${intraday ? ` ${bar.date.slice(11, 16)}` : ""}`;

  const changeRange = (next: AdvancedRange) => {
    setRange(next);
    if (!rangeIntervals[next].includes(interval))
      setChartInterval(defaultInterval[next]);
    setWin(null);
    setDomain(null);
    setActive(null);
  };
  const chooseInterval = (next: ChartInterval) => {
    if (!rangeIntervals[range].includes(next)) setRange(rangeForInterval[next]);
    setChartInterval(next);
    setWin(null);
    setDomain(null);
    setActive(null);
    setSheet(null);
  };
  const pickInterval = () => {
    if (Platform.OS === "ios" && !desktop && !terminal)
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: [
            ...chartIntervals.map((option) => text(intervalLabels[option])),
            text("取消"),
          ],
          cancelButtonIndex: chartIntervals.length,
        },
        (i) => {
          if (i < chartIntervals.length) chooseInterval(chartIntervals[i]);
        },
      );
    else setSheet("interval");
  };
  const toggleIndicator = (k: IndicatorKey) =>
    setIndicators(
      indicators.includes(k)
        ? indicators.filter((x) => x !== k)
        : [...indicators, k],
    );
  const pickColor = (value: string) => {
    setColor(value);
    if (selected && selected.source !== "ai")
      setDrawings(
        allDrawings.map((d) =>
          d.id === selected.id ? { ...d, color: value } : d,
        ),
      );
  };
  const removeSelected = () => {
    if (!selectedId) return;
    setDrawings(allDrawings.filter((d) => d.id !== selectedId));
    setSelectedId(null);
  };
  /** The Web chart's keys, plus stepping and playing while a replay is open. */
  const onKey = (key: ChartKey) => {
    if (sheet) return;
    if (key === "in") zoomBy(0.8);
    else if (key === "out") zoomBy(1.25);
    else if (key === "reset") resetView();
    else if (replay) {
      const last = replay.bars.length - 1;
      if (key === "left" || key === "right") {
        setActive(null);
        setReplay(
          (s) => s && seekReplay(s, s.position + (key === "left" ? -1 : 1)),
        );
      } else if (key === "space") {
        if (replay.choosing) setReplay(seekReplay(replay, replay.position));
        else if (replay.position < last)
          setReplay({ ...replay, playing: !replay.playing });
      } else if (key === "escape") {
        setActive(null);
        setDomain(null);
        setReplay(null);
      }
    } else if (key === "left" || key === "right") {
      const from = active ?? lastVisible;
      const next = from + (key === "left" ? -1 : 1);
      setActive(Math.max(0, Math.min(next, count - 1)));
    } else if (key === "undo") {
      if (synced.canUndo) synced.undo();
    } else if (key === "delete") {
      removeSelected();
    } else if (key === "escape") {
      if (tool !== "cursor") setTool("cursor");
      else if (selectedId) setSelectedId(null);
      else if (fillsWindow) void setChartFullscreen(false);
      else setActive(null);
    }
  };
  const toolMeta = TOOLS.find((x) => x.value === tool) ?? TOOLS[0];
  const syncIcon: SymbolViewProps["name"] =
    synced.status === "offline"
      ? "icloud.slash"
      : "arrow.triangle.2.circlepath.icloud";
  const close = () =>
    router.canGoBack() ? router.back() : router.replace("/");

  const aiPanel = !!session && (
    <ChartAiPanel
      symbol={symbol}
      query={Object.fromEntries(new URLSearchParams(query))}
      interval={interval}
      viewStart={bars[start]?.date}
      viewEnd={bars[lastVisible]?.date}
      analysis={analysis}
      onResult={(operation, result) => {
        if (operation === "drawings") {
          setAiDrawingsResult(result);
          setDrawingsHidden(false);
        } else setAnalysis(result);
      }}
      forecastVisible={forecastOn}
      onToggleForecast={
        savedForecast && forecastable
          ? () => setShowForecast(!showForecast)
          : undefined
      }
    />
  );

  const pickTool = (next: DrawingTool) => {
    setTool(next);
    if (next !== "cursor") setSelectedId(null);
  };
  const clearDrawings = () => {
    setDrawings([]);
    setSelectedId(null);
  };
  const callsLegend = showCalls && callsByBar.size > 0 && <CallsLegend />;
  const sessionTag =
    showExtended &&
    extended &&
    extended.session !== "regular" &&
    count > 0 &&
    Math.abs(extended.price - bars[count - 1].close) >= 0.005
      ? {
          label: text(shortSessionLabels[extended.session]),
          price: extended.price,
        }
      : null;
  const quoteTime = (seconds: number) =>
    new Date(seconds * 1000).toLocaleString(
      locale === "en" ? "en-US" : "zh-CN",
      {
        timeZone: quote.data?.exchange_timezone_name || "America/New_York",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        timeZoneName: "short",
      },
    );

  /** The Web's desktop rows over the plot: bar header, drawing toolbar, price line. */
  const desktopTop = (
    <>
      <ChartHeader
        symbol={symbol}
        bar={shownBar}
        barLabel={shownBar ? barLabel(shownBar) : ""}
        calls={activeCalls}
        price={formatPrice}
        volume={formatVolume}
        search={
          terminal &&
          !replay && (
            <Popover
              width={240}
              trigger={(open) => (
                <ToolButton
                  icon="magnifyingglass"
                  label="输入股票代码"
                  onPress={open}
                />
              )}
            >
              {(close) => (
                <View style={{ padding: 6, gap: 6 }}>
                  <SearchPill
                    value={ticker}
                    onChange={(value) => {
                      setTicker(value);
                      setInvalidTicker(false);
                    }}
                    placeholder="输入股票代码"
                    width="100%"
                    compact
                    autoFocus
                    onSubmit={() => {
                      if (submitTicker()) close();
                    }}
                  />
                  {invalidTicker && (
                    <Copy size={12} color={t.negative}>
                      股票代码无效。
                    </Copy>
                  )}
                </View>
              )}
            </Popover>
          )
        }
        actions={
          <>
            <ToolButton
              icon={replay ? "xmark" : "arrow.counterclockwise"}
              label={replay ? "退出回放" : "K 线回放"}
              caption={replay ? "退出回放" : "K 线回放"}
              selected={!!replay}
              disabled={!replay && count < 2}
              onPress={() => {
                setActive(null);
                setDomain(null);
                setReplay(replay ? null : beginReplay(bars, { start, end }));
              }}
            />
            {!!session && !withRail && !replay && (
              <ToolButton
                icon="sparkles"
                label="AI 分析"
                caption="AI 分析"
                onPress={() => setSheet("ai")}
              />
            )}
            {terminal ? (
              <ToolButton
                icon={
                  fillsWindow
                    ? "arrow.down.right.and.arrow.up.left"
                    : "arrow.up.left.and.arrow.down.right"
                }
                label={
                  canFullscreen
                    ? fillsWindow
                      ? "退出全屏"
                      : "全屏显示"
                    : fillsWindow
                      ? "退出占满窗口"
                      : "图表占满窗口"
                }
                selected={fillsWindow}
                onPress={() => void setChartFullscreen(!fillsWindow)}
              />
            ) : (
              <ToolButton icon="xmark" label="关闭" onPress={close} />
            )}
          </>
        }
      />
      <ChartToolbar
        locked={!!replay}
        tool={tool}
        onTool={pickTool}
        color={selected?.color ?? color}
        onColor={pickColor}
        magnet={magnet}
        onMagnet={setMagnet}
        showCalls={showCalls}
        onShowCalls={setShowCalls}
        indicators={indicators}
        onToggleIndicator={toggleIndicator}
        oscillator={oscillator}
        onOscillator={setOscillator}
        onSettings={() => setSheet("settings")}
        sync={{
          icon:
            synced.status === "local"
              ? "internaldrive"
              : synced.status === "synced"
                ? "checkmark.icloud"
                : syncIcon,
          label: syncLabels[synced.status],
          busy: synced.status === "loading" || synced.status === "syncing",
          failed: synced.status === "offline",
        }}
        canUndo={synced.canUndo}
        onUndo={synced.undo}
        canDelete={!!selected}
        onDelete={removeSelected}
        canClear={allDrawings.length > 0}
        onClear={clearDrawings}
      />
      <View
        style={{
          // The padding plus a 28pt button: the quote's info button leaves while a bar is
          // inspected, and the chart below must not move with it.
          minHeight: 32,
          paddingTop: 4,
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          alignContent: "center",
          columnGap: 8,
        }}
      >
        {displayedPrice !== undefined && (
          <Copy size={16} bold localize={false}>
            {formatPrice(displayedPrice)}
          </Copy>
        )}
        {displayedChange !== null && (
          <Copy
            size={14}
            bold
            localize={false}
            color={
              displayedChange > 0
                ? t.chartUp
                : displayedChange < 0
                  ? t.chartDown
                  : t.secondary
            }
          >
            {signedPercent(displayedChange)}
          </Copy>
        )}
        {displayedChange !== null && (
          <Copy size={12} muted>
            {vsPrevious ? "常规交易 · 较昨收" : "所选区间"}
          </Copy>
        )}
        {showQuote && (
          <Popover
            width={280}
            trigger={(open) => (
              <ToolButton
                icon="info.circle"
                label="报价来源和时间"
                onPress={open}
              />
            )}
          >
            {() => (
              <View style={{ padding: 8, gap: 4 }}>
                <Copy size={12} localize={false}>
                  {`${quote.data?.source || "Yahoo Finance"}${latest!.time ? ` · ${quoteTime(latest!.time)}` : ""}`}
                </Copy>
                {showExtended && !!extended?.time && (
                  <Copy size={12} localize={false}>
                    {`${text(quoteSessionLabel(extended, true))} · ${extended.session === "overnight" && quote.data?.overnight_market_source ? `${quote.data.overnight_market_source} · ` : ""}${quoteTime(extended.time)}`}
                  </Copy>
                )}
                {showExtended && !extendedHours && (
                  <Copy size={12} muted>
                    图表为常规交易时段
                  </Copy>
                )}
              </View>
            )}
          </Popover>
        )}
        {showExtended && extended && (
          <Copy size={12} muted localize={false}>
            {`${text(quoteSessionLabel(extended, true))} ${formatPrice(extended.price)}${extended.changePercent !== null ? ` (${signedPercent(extended.changePercent)})` : ""}`}
          </Copy>
        )}
        {!replay && !!quote.error && (
          <>
            <Copy size={12} muted>
              {latest ? "报价更新失败" : "报价暂不可用"}
            </Copy>
            <ToolButton label="重试" caption="重试" onPress={quote.refresh} />
          </>
        )}
        {tool !== "cursor" && !replay && (
          <Copy size={12} muted>
            {tool === "hline" || tool === "vline"
              ? "点击图表放置水平线或时间线"
              : "拖动或依次点击两个点完成绘制"}
          </Copy>
        )}
      </View>
    </>
  );

  const desktopStrip = (
    <View onLayout={(e) => setStripHeight(e.nativeEvent.layout.height)}>
      <ChartControlStrip
        left={
          <>
            <RangeTrack
              values={advancedRanges.map((r) => [r, rangeLabels[r]] as const)}
              value={range}
              disabled={!!replay}
              onChange={changeRange}
            />
            <SelectMenu
              compact
              label="K线周期"
              value={interval}
              disabled={!!replay}
              options={chartIntervals.map(
                (option) => [option, intervalLabels[option]] as const,
              )}
              onChange={chooseInterval}
            />
          </>
        }
        replaying={!!replay}
        groups={presentGroups}
        layerOn={layerOn}
        onLayer={(g) => setLayerPrefs({ ...layerPrefs, [g]: !layerOn(g) })}
        drawingsHidden={drawingsHidden}
        onHideDrawings={aiDrawingsResult ? setDrawingsHidden : undefined}
        legend={callsLegend}
        autoScale={autoScale}
        onAutoScale={() => setAutoScale(!autoScale)}
        forecast={
          forecastable
            ? {
                on: showForecast,
                loading: forecastOn && !forecast && !forecastError && !!user,
                onToggle: () => setShowForecast(!showForecast),
              }
            : undefined
        }
        onZoom={zoomBy}
        modified={!!win || !autoScale || active !== null || !!replay}
        onReset={resetView}
      />
      {replay && (
        <ReplayControls session={replay} update={setReplay} hideExit />
      )}
    </View>
  );

  const phoneTop = (
    <>
      {/* Header: symbol and price on the left, AI actions and close on the right. */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          height: 44,
        }}
      >
        <View
          style={{
            flex: 1,
            flexDirection: "row",
            alignItems: "baseline",
            gap: 8,
          }}
        >
          {terminal && !replay ? (
            <SearchPill
              value={ticker}
              onChange={(value) => {
                setTicker(value);
                setInvalidTicker(false);
              }}
              placeholder="输入股票代码"
              width={144}
              compact
              onSubmit={submitTicker}
            />
          ) : (
            <Copy size={18} bold localize={false}>
              {symbol}
            </Copy>
          )}
          {displayedPrice !== undefined && (
            <Copy size={16} bold localize={false}>
              {formatPrice(displayedPrice)}
            </Copy>
          )}
          {displayedChange !== null && (
            <Copy
              size={13}
              bold
              localize={false}
              color={
                displayedChange > 0
                  ? t.chartUp
                  : displayedChange < 0
                    ? t.chartDown
                    : t.secondary
              }
            >
              {signedPercent(displayedChange)}
            </Copy>
          )}
        </View>
        {!!session && !withRail && !replay && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={text("AI 图表操作")}
            onPress={() => setSheet("ai")}
            hitSlop={6}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              height: 32,
              paddingHorizontal: 12,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: t.rim,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <SymbolView name="sparkles" size={12} tintColor={t.text} />
            <Copy size={12} bold>
              AI
            </Copy>
          </Pressable>
        )}
        {(!terminal || !desktop) && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={text(terminal ? "返回" : "关闭")}
            onPress={close}
            hitSlop={6}
            style={({ pressed }) => ({
              width: 32,
              height: 32,
              borderRadius: 16,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: t.wash,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <SymbolView
              name={terminal ? "chevron.left" : "xmark"}
              size={13}
              weight="bold"
              tintColor={t.text}
            />
          </Pressable>
        )}
      </View>

      {!replay && invalidTicker && (
        <View accessibilityRole="alert">
          <Copy size={12} color={t.negative}>
            股票代码无效。
          </Copy>
        </View>
      )}

      {/* One quiet line: the inspected bar, or the window label with after-hours. */}
      <View
        style={{
          height: 20,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
        }}
      >
        {shownBar && (activeBar || !showExtended) ? (
          <Copy size={11} muted localize={false} lines={1}>
            {`${barLabel(shownBar)}  ${text("开")} ${fixedPrice(shownBar.open)}  ${text("高")} ${fixedPrice(shownBar.high)}  ${text("低")} ${fixedPrice(shownBar.low)}  ${text("收")} ${fixedPrice(shownBar.close)}${shownBar.volume ? `  ${text("量")} ${formatVolume(shownBar.volume)}` : ""}${activeCalls ? `  ▲${activeCalls.bullish} ▼${activeCalls.bearish}` : ""}`}
          </Copy>
        ) : showExtended && extended ? (
          <Copy size={11} muted localize={false} lines={1}>
            {`${text("所选区间")} · ${text(quoteSessionLabel(extended, true))} ${formatPrice(extended.price)}${extended.changePercent !== null ? ` (${signedPercent(extended.changePercent)})` : ""}`}
          </Copy>
        ) : null}
      </View>

      {/* Drawing toolbar: tools left, edits and chart settings right. */}
      {replay ? (
        <ReplayControls session={replay} update={setReplay} />
      ) : (
        <View
          style={{
            height: 40,
            flexDirection: "row",
            alignItems: "center",
            borderBottomWidth: 1,
            borderBottomColor: t.border,
          }}
        >
          <IconButton
            icon={toolMeta.icon}
            label="画图工具"
            active={tool !== "cursor"}
            onPress={() => setSheet("tools")}
          />
          <IconButton label="画线颜色" onPress={() => setSheet("colors")}>
            <View
              style={{
                width: 14,
                height: 14,
                borderRadius: 7,
                backgroundColor: resolve(selected?.color ?? color),
              }}
            />
          </IconButton>
          <View style={{ flex: 1, paddingHorizontal: 4 }}>
            {tool === "cursor" && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={text("K 线回放")}
                disabled={count < 2}
                onPress={() => setReplay(beginReplay(bars, { start, end }))}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  minHeight: 32,
                  alignSelf: "flex-start",
                  opacity: count < 2 ? 0.4 : 1,
                }}
              >
                <SymbolView
                  name={{
                    ios: "backward.end",
                    android: "replay",
                    web: "replay",
                  }}
                  tintColor={t.text}
                  size={15}
                />
                <Copy size={12} bold lines={1}>
                  {screen.width < 550 ? "回放" : "K 线回放"}
                </Copy>
              </Pressable>
            )}
            {tool !== "cursor" && (
              <Copy size={11} muted lines={1}>
                {tool === "hline" || tool === "vline"
                  ? "点击图表放置水平线或时间线"
                  : "拖动或依次点击两个点完成绘制"}
              </Copy>
            )}
          </View>
          {(synced.status === "syncing" || synced.status === "offline") && (
            <SymbolView
              name={syncIcon}
              size={14}
              tintColor={
                synced.status === "offline" ? t.chartDown : t.secondary
              }
            />
          )}
          <IconButton
            icon="arrow.uturn.backward"
            label="撤销"
            disabled={!synced.canUndo}
            onPress={synced.undo}
          />
          <IconButton
            icon="xmark"
            label="删除选中画线"
            disabled={!selected}
            onPress={removeSelected}
          />
          <IconButton
            icon="trash"
            label="清除全部画线"
            disabled={!allDrawings.length}
            onPress={clearDrawings}
          />
          <IconButton
            icon="slider.horizontal.3"
            label="图表设置"
            onPress={() => setSheet("settings")}
          />
        </View>
      )}
    </>
  );

  const chart = (
    <View
      style={{
        flex: 1,
        minWidth: 0,
        backgroundColor: t.background,
        paddingTop,
        paddingBottom,
        paddingHorizontal: CHART_PADDING,
        overflow: "hidden",
      }}
    >
      {desktop ? (
        <View onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}>
          {desktopTop}
        </View>
      ) : (
        phoneTop
      )}
      {/* The plot and the oscillator share whatever height is left. */}
      <View
        style={{ flex: 1, marginTop: AREA_GAP }}
        onLayout={(e) => setMeasuredHeight(e.nativeEvent.layout.height)}
      >
        {!count ? (
          <View
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              gap: 12,
            }}
          >
            {history.error ? (
              <>
                <Copy muted>价格数据暂不可用。</Copy>
                <Button size="sm" onPress={history.refresh}>
                  重试
                </Button>
              </>
            ) : history.loading ? (
              <ChartCardSkeleton />
            ) : (
              <Copy muted>数据源未提供此周期 K 线</Copy>
            )}
          </View>
        ) : (
          areaHeight > 0 && (
            <>
              <View
                {...(tool === "cursor" ? gestures.panHandlers : {})}
                onLayout={gestures.onLayout}
              >
                <AdvancedChart
                  key={replay ? "replay" : "live"}
                  readOnly={!!replay}
                  bars={bars}
                  view={view}
                  height={plotHeight}
                  width={chartWidth}
                  intraday={intraday}
                  domain={domain}
                  interval={interval}
                  dense={desktop}
                  symbol={symbol}
                  sessionTag={sessionTag}
                  shadeSessions={
                    extendedHours &&
                    settings.highlightSession &&
                    quote.data?.exchange_timezone_name === "America/New_York" &&
                    /^[A-Z][A-Z0-9]*(?:-[A-Z])?$/.test(symbol)
                  }
                  settings={settings}
                  controls={
                    desktop
                      ? {
                          onHover: setActive,
                          zoom: (factor, index) =>
                            gestures.zoom(
                              factor,
                              settings.zoomAnchor === "right" ? end : index,
                            ),
                          scroll: gestures.scroll,
                          panning: gestures.panning,
                          axisStart: gestures.axisStart,
                          axisZoom: gestures.axisZoom,
                          axisEnd: gestures.axisEnd,
                          onDomain: setDomain,
                          onResetTime: () =>
                            replay
                              ? setReplay({
                                  ...replay,
                                  span: defaultCount,
                                  offset: 0,
                                })
                              : setWin(null),
                          onKey,
                        }
                      : undefined
                  }
                  indicators={indicators}
                  drawings={replay ? [] : allDrawings}
                  hiddenGroups={hiddenGroups}
                  selectedId={replay ? null : selectedId}
                  onSelectDrawing={replay || panMode ? () => {} : setSelectedId}
                  onDrawingsChange={setDrawings}
                  tool={tool}
                  color={color}
                  magnet={magnet}
                  onCommit={(d) => {
                    setDrawings([...allDrawings, d]);
                    setSelectedId(d.id);
                    setTool("cursor");
                  }}
                  events={replay ? [] : (opinions.data ?? [])}
                  showCalls={!replay && showCalls}
                  containing={interval === "1wk" || interval === "1mo"}
                  shift={gestures.shift}
                  origin={placement.origin}
                  zooming={gestures.zooming}
                  active={active}
                  onActive={inspect}
                  forecast={forecast}
                  onDoubleTap={resetView}
                  forecastNote={
                    !replay && forecastOn && (forecast || forecastError) ? (
                      <View
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 3,
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: t.border,
                          backgroundColor: t.dark
                            ? "rgba(0,0,0,0.85)"
                            : "rgba(255,255,255,0.85)",
                        }}
                      >
                        <Copy size={11} muted localize={false}>
                          {forecast
                            ? `Kronos · ${forecast.horizon} 根 · 中位数 ${(forecast.summary.median_return * 100).toFixed(1)}% · 上涨概率 ${Math.round(forecast.summary.prob_up * 100)}%`
                            : text("预测暂时不可用，请稍后重试。")}
                        </Copy>
                      </View>
                    ) : undefined
                  }
                />
              </View>
              {desktop && desktopStrip}
              {oscillator && (
                <OscillatorPane
                  bars={bars}
                  kind={oscillator}
                  onChange={setOscillator}
                  view={{ start, end }}
                  shift={gestures.shift}
                  origin={placement.origin}
                  zooming={gestures.zooming}
                  active={active}
                  onActive={inspect}
                  height={oscHeight}
                  width={chartWidth}
                  dense={desktop}
                />
              )}
            </>
          )
        )}
      </View>

      {/* Range bar with the interval menu. */}
      {!replay && !desktop && (
        <View
          style={{
            height: 44,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
          }}
        >
          <View style={{ flex: 1 }}>
            <Filters
              size="sm"
              maxWidth={screen.width - 32 - 86}
              values={advancedRanges.map((r) => [r, rangeLabels[r]] as const)}
              value={range}
              onChange={(v) => changeRange(v as AdvancedRange)}
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={text("K线周期")}
            onPress={pickInterval}
            hitSlop={6}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              height: 32,
              paddingHorizontal: 10,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: t.rim,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Copy size={12} bold>
              {intervalLabels[interval]}
            </Copy>
            <SymbolView name="chevron.down" size={9} tintColor={t.text} />
          </Pressable>
        </View>
      )}
      <Sheet
        visible={sheet === "ai"}
        title="AI 图表操作"
        onClose={() => setSheet(null)}
      >
        {!withRail && aiPanel}
      </Sheet>
      <Sheet
        visible={sheet === "interval"}
        title="K线周期"
        onClose={() => setSheet(null)}
      >
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {chartIntervals.map((option) => (
            <Chip
              key={option}
              selected={interval === option}
              onPress={() => chooseInterval(option)}
            >
              {intervalLabels[option]}
            </Chip>
          ))}
        </View>
      </Sheet>
      <ChartSettingsDialog
        visible={desktop && sheet === "settings"}
        onClose={() => setSheet(null)}
        settings={settings}
        onChange={setSettings}
        intraday={intraday}
      />
      <Sheet
        visible={!desktop && sheet === "settings"}
        title="图表设置"
        onClose={() => setSheet(null)}
      >
        <View>
          <ToggleRow
            icon={autoScale ? "lock" : "lock.open"}
            label="自动缩放"
            value={autoScale}
            onChange={setAutoScale}
          />
          {forecastable && (
            <ToggleRow
              icon="sparkles"
              label="预测"
              detail="实验性 Kronos 模型对未来 20 根K线的预测"
              value={showForecast}
              onChange={setShowForecast}
            />
          )}
          <ToggleRow
            icon="scope"
            label="磁吸到K线开高低收"
            value={magnet}
            onChange={setMagnet}
          />
          <ToggleRow
            icon="eye"
            label="在K线上显示博主看多/看空"
            value={showCalls}
            onChange={setShowCalls}
          />
          <ToggleRow
            icon="arrow.left.and.right"
            label="拖动平移"
            value={panMode}
            onChange={setPanMode}
          />
          <Pressable
            accessibilityRole="button"
            disabled={!win && autoScale}
            onPress={() => {
              resetView();
              setSheet(null);
            }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              minHeight: 48,
              opacity: !win && autoScale ? 0.4 : 1,
            }}
          >
            <SymbolView
              name="arrow.counterclockwise"
              size={17}
              tintColor={t.secondary}
            />
            <Copy size={15}>重置缩放</Copy>
          </Pressable>
          {callsLegend}
        </View>
        {(presentGroups.length > 0 ||
          (drawingsHidden && !!aiDrawingsResult)) && (
          <View style={{ gap: 10 }}>
            <Copy size={12} bold muted>
              画线图层
            </Copy>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {presentGroups.map((g) => (
                <Chip
                  key={g}
                  size="sm"
                  selected={layerOn(g) && !drawingsHidden}
                  onPress={() =>
                    setLayerPrefs({ ...layerPrefs, [g]: !layerOn(g) })
                  }
                >
                  {drawingGroupLabels[g]}
                </Chip>
              ))}
            </View>
            {!!aiDrawingsResult && (
              <ToggleRow
                icon="eye.slash"
                label="隐藏画线"
                value={drawingsHidden}
                onChange={setDrawingsHidden}
              />
            )}
          </View>
        )}
        {!!session && (
          <Copy size={12} muted>
            {syncLabels[synced.status]}
          </Copy>
        )}
        <Copy size={12} bold muted>
          技术指标
        </Copy>
        <View>
          {indicatorOrder.map((k) => {
            const on = indicators.includes(k);
            return (
              <Pressable
                key={k}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                onPress={() => toggleIndicator(k)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  minHeight: 48,
                }}
              >
                <SymbolView
                  name={on ? "checkmark.square.fill" : "square"}
                  size={20}
                  tintColor={on ? t.accent : t.secondary}
                />
                <View
                  style={{
                    width: 14,
                    height: 3,
                    borderRadius: 2,
                    backgroundColor: resolve(indicatorMeta[k].color),
                  }}
                />
                <Copy size={15} localize={k === "volume"}>
                  {k === "volume" ? "成交量" : indicatorMeta[k].label}
                </Copy>
              </Pressable>
            );
          })}
        </View>
        <Copy size={12} bold muted>
          副图指标
        </Copy>
        <View>
          {(["kdj", "macd", "rsi"] as const).map((k) => (
            <Pressable
              key={k}
              accessibilityRole="button"
              accessibilityState={{ selected: oscillator === k }}
              onPress={() => setOscillator(oscillator === k ? null : k)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                minHeight: 48,
              }}
            >
              <Copy size={15} localize={false}>
                {oscillatorLabels[k]}
              </Copy>
              {oscillator === k && (
                <SymbolView name="checkmark" size={15} tintColor={t.accent} />
              )}
            </Pressable>
          ))}
        </View>
        <Copy size={12} muted>
          指标使用与 Web 相同的计算。缺少完整预热区间时以 — 显示；VWAP
          在日线及更长周期以首根为锚。
        </Copy>
      </Sheet>
      <Sheet
        visible={sheet === "tools"}
        title="画图工具"
        onClose={() => setSheet(null)}
      >
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          {TOOLS.map((item) => (
            <Pressable
              key={item.value}
              accessibilityRole="button"
              accessibilityState={{ selected: tool === item.value }}
              onPress={() => {
                pickTool(item.value);
                setSheet(null);
              }}
              style={{
                width: "50%",
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                minHeight: 48,
                paddingHorizontal: 10,
                borderRadius: 24,
                backgroundColor:
                  tool === item.value ? t.washStrong : "transparent",
              }}
            >
              <SymbolView name={item.icon} size={16} tintColor={t.text} />
              <View style={{ flex: 1 }}>
                <Copy size={13} bold={tool === item.value}>
                  {item.label}
                </Copy>
              </View>
            </Pressable>
          ))}
        </View>
      </Sheet>
      <Sheet
        visible={sheet === "colors"}
        title="画线颜色"
        onClose={() => setSheet(null)}
      >
        <View style={{ flexDirection: "row", gap: 8 }}>
          {drawingColors.map((value, i) => {
            const current = (selected?.color ?? color) === value;
            return (
              <Pressable
                key={value}
                accessibilityRole="radio"
                accessibilityState={{ checked: current }}
                accessibilityLabel={`${text("画线颜色")} ${i + 1}`}
                onPress={() => {
                  pickColor(value);
                  setSheet(null);
                }}
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 24,
                  alignItems: "center",
                  justifyContent: "center",
                  borderWidth: current ? 2 : 0,
                  borderColor: t.text,
                }}
              >
                <View
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 11,
                    backgroundColor: resolve(value),
                  }}
                />
              </Pressable>
            );
          })}
        </View>
      </Sheet>
    </View>
  );
  return terminal ? (
    <View style={{ flex: 1, flexDirection: "row" }}>
      {chart}
      {withRail && (
        <ChartTerminalRail
          symbol={symbol}
          layout={panelLayout}
          width={railWidth}
          onChange={onPanelChange}
          onSelectSymbol={onSelectSymbol}
          ai={aiPanel}
        />
      )}
    </View>
  ) : (
    chart
  );
}
