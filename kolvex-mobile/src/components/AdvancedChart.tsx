// The Web's fullscreen chart for phones, ported from components/youtube/chart/ChartView.tsx
// (advanced plot), ChartDrawingLayer.tsx (shapes, labels and axis tags) and OscillatorPane.tsx.
import {
  createContext,
  Fragment,
  memo,
  use,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import Svg, {
  Circle,
  ClipPath,
  Defs,
  G,
  Line,
  LinearGradient,
  Path,
  Polygon,
  Polyline,
  Rect,
  Stop,
  Text as SvgText,
} from "react-native-svg";
import { panBuffer } from "../lib/chartWindow";
import {
  Animated,
  Pressable,
  Text,
  View,
  type GestureResponderEvent,
  type ViewStyle,
} from "react-native";
import { SymbolView } from "expo-symbols";
import { useText } from "../lib/i18n";
import { useTheme } from "../lib/theme";
import { usePreferences } from "../state/Preferences";
import type {
  Drawing,
  DrawingGroup,
  DrawingTool,
  PriceBar,
} from "../lib/technicalTypes";
import {
  computeIndicators,
  indicatorMeta,
  indicatorOrder,
  LINE_KEYS,
  type LineKey,
  kdj,
  macd,
  rsi,
  vwap,
  type IndicatorKey,
  type Series,
} from "../lib/technicalIndicators";
import type { KlineForecast } from "../lib/stockExtrasApi";
import {
  advancedPriceTickValues,
  dateTickIndices,
  zoomPriceDomain,
} from "../lib/chart/graph";
import {
  ChartPointerView,
  type ChartKey,
  type ChartPointerProps,
} from "../../modules/kolvex-desktop";
import {
  candlePaint,
  DEFAULT_CHART_SETTINGS,
  extendedRuns,
  snapCrosshair,
  type ChartSettings,
} from "../lib/chart/settings";
import {
  callMarkEdges,
  callMarks,
  callMarkPaths,
  type CallEvent,
} from "./CandleGraph";
import { Copy } from "./UI";
import { signedPercent } from "../lib/format";

export const AXIS = 56;
const TIME_AXIS = 26;
const TOP_PAD = 28;
const FONT_SIZE = 11;
const LINE_HEIGHT = 13;
const TAG_HEIGHT = 16;
/** The last-price tag is taller than a drawing's tag; placement reserves its drawn size. */
const LAST_TAG_HEIGHT = 20;
/** Space kept between axis tags, so neighbouring prices never touch or overlap. */
const TAG_GAP = 2;
const SNAP_PX = 12;
const HIT_PX = 14;
/** Below this plot width the Web treats the chart as a phone: fewer layers, shorter labels. */
const COMPACT_WIDTH = 480;
const KEY_FIB = [0, 0.382, 0.5, 0.618, 1];
const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
const LEGEND_PREVIEW = 2;

export type Oscillator = "kdj" | "macd" | "rsi";
export const oscillatorLabels: Record<Oscillator, string> = {
  kdj: "KDJ (9, 3, 3)",
  macd: "MACD (12, 26, 9)",
  rsi: "RSI (14)",
};
/** Visible window in bar indices, as the Web's GraphView: [start, end). */
export type ChartWindowView = { start: number; end: number };
type Point = { x: number; y: number };
type Anchor = { time: number; price: number };

const tiers: Record<
  DrawingGroup,
  { width: number; opacity: number; dash?: string }
> = {
  plan: { width: 1.5, opacity: 1 },
  levels: { width: 1, opacity: 0.85 },
  trend: { width: 1, opacity: 0.7, dash: "5,3" },
  fib: { width: 0.75, opacity: 0.45, dash: "3,3" },
  zones: { width: 0.75, opacity: 0.6, dash: "2,3" },
  pattern: { width: 1, opacity: 0.5 },
};

export const formatPrice = (value: number) =>
  `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fixed = (value: number) =>
  value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

function textWidth(text: string) {
  let width = 0;
  for (const char of text)
    width += /[⺀-￯]/.test(char) ? FONT_SIZE : FONT_SIZE * 0.6;
  return width;
}

let drawingSerial = 0;
const newId = () =>
  `mobile-${Date.now().toString(36)}-${(drawingSerial++).toString(36)}`;

/** Turns the Web's CSS colour tokens into concrete colours for react-native-svg. */
export function useChartColors() {
  const t = useTheme();
  return useMemo(() => {
    const level = t.dark ? "rgb(176,148,96)" : "rgb(148,112,48)";
    const resolve = (color: string) => {
      if (color.includes("--chart-level")) return level;
      if (color.includes("--chart-up") || color.includes("positive"))
        return t.chartUp;
      if (color.includes("--chart-down") || color.includes("negative"))
        return t.chartDown;
      if (color.includes("--foreground")) return t.text;
      if (color.includes("--muted-foreground")) return t.secondary;
      const token = color.match(
        /^rgb\(var\(--((?:sector|compare)-\d+)\)\)$/,
      )?.[1];
      if (token)
        return (
          t.chartSeries[token as keyof typeof t.chartSeries] ?? t.secondary
        );
      const m = color.match(/^rgb\((\d+)\s+(\d+)\s+(\d+)\)$/);
      return m ? `rgb(${m[1]},${m[2]},${m[3]})` : color;
    };
    return { level, resolve };
  }, [t]);
}

/** Time (ms) → fractional bar index, so drawings survive range and interval changes. */
function makeIndexAt(times: number[]) {
  return (time: number) => {
    const n = times.length;
    if (!n) return 0;
    if (n === 1) return 0;
    if (time <= times[0]) {
      const step = times[1] - times[0] || 1;
      return (time - times[0]) / step;
    }
    if (time >= times[n - 1]) {
      const step = times[n - 1] - times[n - 2] || 1;
      return n - 1 + (time - times[n - 1]) / step;
    }
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (times[mid] <= time) lo = mid;
      else hi = mid;
    }
    return lo + (time - times[lo]) / (times[hi] - times[lo] || 1);
  };
}
function makeTimeAt(times: number[]) {
  return (index: number) => {
    const n = times.length;
    if (!n) return 0;
    if (n === 1) return times[0];
    const step = n > 1 ? times[n - 1] - times[n - 2] : 86_400_000;
    if (index >= n - 1) return times[n - 1] + (index - (n - 1)) * step;
    if (index <= 0) return times[0] + index * (times[1] - times[0]);
    const lo = Math.floor(index);
    return times[lo] + (index - lo) * (times[lo + 1] - times[lo]);
  };
}

function segmentDistance(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const k = length
    ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length))
    : 0;
  return Math.hypot(p.x - (a.x + k * dx), p.y - (a.y + k * dy));
}

type LabelRequest = {
  key: string;
  drawingId: string;
  x: number;
  y: number;
  anchor: "start" | "end" | "middle";
  text: string;
  color: string;
  priority: number;
  price?: number;
  bold?: boolean;
  nudge?: boolean;
  mergeable?: boolean;
};
type AxisRequest = {
  key: string;
  drawingId: string;
  y: number;
  price: number;
  color: string;
  priority: number;
};
type Box = { x1: number; y1: number; x2: number; y2: number };
const overlaps = (a: Box, b: Box) =>
  a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;

/** Greedy placement by priority, exactly as the Web: axis tags first, then in-plot labels. */
function placeLabels(
  labels: LabelRequest[],
  tags: AxisRequest[],
  {
    width,
    height,
    compact,
    fixedYs,
  }: {
    width: number;
    height: number;
    compact: boolean;
    /** Centres of the last-price and session tags, which never move for a drawing's tag. */
    fixedYs: number[];
  },
) {
  const tagBoxes = fixedYs.map((y) => ({
    y1: y - LAST_TAG_HEIGHT / 2 - TAG_GAP,
    y2: y + LAST_TAG_HEIGHT / 2 + TAG_GAP,
  }));
  const placedTags: AxisRequest[] = [];
  const tagged = new Set<string>();
  for (const tag of [...tags].sort((a, b) => b.priority - a.priority)) {
    const box = { y1: tag.y - TAG_HEIGHT / 2, y2: tag.y + TAG_HEIGHT / 2 };
    if (box.y1 < -2 || box.y2 > height + 2) continue;
    if (tagBoxes.some((o) => box.y1 < o.y2 && o.y1 < box.y2)) continue;
    tagBoxes.push({ y1: box.y1 - TAG_GAP, y2: box.y2 + TAG_GAP });
    placedTags.push(tag);
    tagged.add(tag.key);
  }
  const placed: (LabelRequest & { box: Box })[] = [];
  const boxFor = (label: LabelRequest, text: string, y: number): Box => {
    const w = textWidth(text);
    let x1 =
      label.anchor === "start"
        ? label.x
        : label.anchor === "end"
          ? label.x - w
          : label.x - w / 2;
    x1 = Math.min(Math.max(x1, 2), Math.max(width - w - 2, 2));
    return { x1, y1: y - LINE_HEIGHT + 2, x2: x1 + w, y2: y + 2 };
  };
  const anchorX = (label: LabelRequest, box: Box) =>
    label.anchor === "start"
      ? box.x1
      : label.anchor === "end"
        ? box.x2
        : (box.x1 + box.x2) / 2;
  for (const request of [...labels].sort((a, b) => b.priority - a.priority)) {
    const fibRatio = !Number.isNaN(Number(request.text));
    const withPrice =
      request.price !== undefined &&
      !tagged.has(request.key) &&
      !(compact && fibRatio && request.priority < 1000);
    const text = withPrice
      ? `${request.text} ${formatPrice(request.price!)}`
      : request.text;
    const label = { ...request, text };
    for (const dy of label.nudge ? [0, -LINE_HEIGHT, LINE_HEIGHT] : [0]) {
      const y = Math.min(Math.max(label.y + dy, LINE_HEIGHT - 2), height - 3);
      const box = boxFor(label, label.text, y);
      const hit = placed.find((o) => overlaps(box, o.box));
      if (!hit) {
        placed.push({ ...label, y, x: anchorX(label, box), box });
        break;
      }
      if (
        label.mergeable &&
        hit.mergeable &&
        Math.abs(hit.y - y) < LINE_HEIGHT
      ) {
        const merged = `${hit.text} · ${request.text}`;
        const mergedBox = boxFor(hit, merged, hit.y);
        if (!placed.some((o) => o !== hit && overlaps(mergedBox, o.box))) {
          hit.text = merged;
          hit.box = mergedBox;
          hit.x = anchorX(hit, mergedBox);
          break;
        }
      }
    }
  }
  return { placedTags, placedLabels: placed };
}

/** Toggled-off AI layers are skipped; on phones only the levels nearest the last price stay. */
function visibleDrawings(
  drawings: Drawing[],
  selectedId: string | null,
  hidden: ReadonlySet<DrawingGroup>,
  compact: boolean,
  lastPrice: number | undefined,
) {
  const shown = drawings.filter(
    (d) => d.id === selectedId || !d.group || !hidden.has(d.group),
  );
  if (!compact || lastPrice === undefined) return shown;
  let above: Drawing | null = null;
  let below: Drawing | null = null;
  for (const d of shown) {
    if (d.group !== "levels" || !d.points[0]) continue;
    const price = d.points[0].price;
    if (price >= lastPrice && (!above || price < above.points[0].price))
      above = d;
    if (price < lastPrice && (!below || price > below.points[0].price))
      below = d;
  }
  return shown.filter(
    (d) =>
      d.group !== "levels" || d === above || d === below || d.id === selectedId,
  );
}

// Move the cached native plot independently of the price scale and grid.
// The two panes share one translation, including between candle boundaries.
// A hovering pointer re-renders the chart on every bar; `stamp` lists what the canvases
// depend on, so they are redrawn only when one of those values changed.
const sameStamp = (a: readonly unknown[], b: readonly unknown[]): boolean =>
  a.length === b.length &&
  a.every((value, i) => {
    const other = b[i];
    return (
      Object.is(value, other) ||
      (Array.isArray(value) &&
        Array.isArray(other) &&
        value.length === other.length &&
        value.every((item, k) => Object.is(item, other[k])))
    );
  });
const PlotSurface = memo(
  PlotCanvases,
  (a, b) =>
    a.width === b.width &&
    a.height === b.height &&
    a.shift === b.shift &&
    a.origin === b.origin &&
    sameStamp(a.stamp, b.stamp),
);

function PlotCanvases({
  width,
  height,
  shift,
  origin = 0,
  grid,
  axisTexts,
  overlay,
  texts,
  children,
}: {
  width: number;
  height: number;
  shift?: Animated.Value;
  /** The value of `shift` these candles were drawn for. */
  origin?: number;
  /** Every value the canvases are drawn from; arrays compare by their items. */
  stamp: readonly unknown[];
  grid: ReactNode;
  /** `ChartText` over the grid, such as the price axis. */
  axisTexts?: ReactNode;
  /** `ChartText` over the plot; it pans with it. */
  texts?: ReactNode;
  /** Tags drawn over the plot; they stay put while it pans. */
  overlay?: ReactNode;
  children: ReactNode;
}) {
  if (!shift)
    return (
      <>
        <Svg width={width} height={height}>
          {grid}
          {children}
        </Svg>
        <TextLayer width={width} height={height}>
          {axisTexts}
          {texts}
        </TextLayer>
        {!!overlay && (
          <View
            pointerEvents="none"
            style={{ position: "absolute", top: 0, left: 0 }}
          >
            <Svg width={width} height={height}>
              {overlay}
            </Svg>
          </View>
        )}
      </>
    );
  const plot = Math.max(1, width - AXIS);
  const pad = panBuffer(plot);
  return (
    <>
      <Svg width={width} height={height}>
        {grid}
      </Svg>
      <TextLayer width={width} height={height}>
        {axisTexts}
      </TextLayer>
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: plot,
          height,
          overflow: "hidden",
        }}
      >
        <PannedContent
          value={
            <View
              style={{
                position: "absolute",
                left: -pad - origin,
                top: 0,
                width: plot + 2 * pad,
                height,
              }}
            >
              <Svg width={plot + 2 * pad} height={height}>
                <G x={pad}>{children}</G>
              </Svg>
              <TextLayer left={pad} width={plot} height={height}>
                {texts}
              </TextLayer>
            </View>
          }
        >
          <PannedLayer shift={shift} />
        </PannedContent>
      </View>
      {!!overlay && (
        <View
          pointerEvents="none"
          style={{ position: "absolute", top: 0, left: 0 }}
        >
          <Svg width={width} height={height}>
            {overlay}
          </Svg>
        </View>
      )}
    </>
  );
}

const PannedContent = createContext<ReactNode>(null);
const PannedSlot = () => use(PannedContent);

/**
 * Moved natively while new candles are prepared. The content arrives by context so this view
 * never renders again: a commit would put back the position it had when rendering began.
 */
const PannedLayer = memo(function PannedLayer({
  shift,
}: {
  shift: Animated.Value;
}) {
  return (
    <Animated.View
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        transform: [{ translateX: shift }],
      }}
    >
      <PannedSlot />
    </Animated.View>
  );
});

function TextLayer({
  left = 0,
  width,
  height,
  children,
}: {
  left?: number;
  width: number;
  height: number;
  children: ReactNode;
}) {
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ position: "absolute", top: 0, left, width, height }}
    >
      {children}
    </View>
  );
}

/**
 * SVG text is laid out and drawn again whenever its canvas changes, which took most of every
 * zoom step. A text view keeps its pixels and only moves. `y` is the baseline, as in SVG.
 */
const ChartText = memo(function ChartText({
  x,
  y,
  anchor = "start",
  size = FONT_SIZE,
  weight = "400",
  color,
  halo,
  opacity = 1,
  children,
}: {
  x: number;
  y: number;
  anchor?: "start" | "middle" | "end";
  size?: number;
  weight?: "400" | "500" | "600" | "700";
  color: string;
  /** Background colour glowing around the glyphs, legible over candles. */
  halo?: string;
  opacity?: number;
  children: string;
}) {
  // Wider than the estimate, so a system font never truncates a label.
  const width = Math.ceil((textWidth(children) / FONT_SIZE) * size * 1.3) + 12;
  const line = Math.ceil(size * 1.4);
  const left =
    anchor === "start" ? x : anchor === "end" ? x - width : x - width / 2;
  const top = y - line / 2 - size * 0.36;
  return (
    <Text
      allowFontScaling={false}
      numberOfLines={1}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width,
        transform: [
          { translateX: Math.round(left * 2) / 2 },
          { translateY: Math.round(top * 2) / 2 },
        ],
        textAlign:
          anchor === "start" ? "left" : anchor === "end" ? "right" : "center",
        fontSize: size,
        lineHeight: line,
        fontWeight: weight,
        color,
        opacity,
        ...(halo && {
          textShadowColor: halo,
          textShadowRadius: 3,
          textShadowOffset: { width: 0, height: 0 },
        }),
      }}
    >
      {children}
    </Text>
  );
});

type PointerSpot = { index: number; x: number; y: number; hover?: boolean };

/** Pointer moves reach only the crosshair; the rest of the chart redraws once per bar. */
function createPointer() {
  let spot: PointerSpot | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => spot,
    set(next: PointerSpot | null) {
      spot = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

function Crosshair({
  pointer,
  index,
  bar,
  snap,
  yOf,
  priceAt,
  plotW,
  plotH,
}: {
  pointer: ReturnType<typeof createPointer>;
  index: number;
  bar: PriceBar;
  snap: ChartSettings["crosshairSnap"];
  yOf: (price: number) => number;
  priceAt: (y: number) => number;
  plotW: number;
  plotH: number;
}) {
  const t = useTheme();
  const spot = useSyncExternalStore(pointer.subscribe, pointer.get);
  if (!spot || spot.index !== index) return null;
  const snapped = snapCrosshair(snap, bar, spot.y, yOf);
  const y = snapped === null ? spot.y : yOf(snapped);
  if (y < 0 || y > plotH) return null;
  const tagY = Math.min(Math.max(y, 10), plotH - 10);
  return (
    <>
      <DashedLine length={plotW} color={t.secondary} x={0} y={y} />
      <CrosshairTag
        x={plotW + 1}
        y={tagY - 10}
        width={AXIS - 2}
        label={fixed(snapped ?? priceAt(y))}
      />
    </>
  );
}

/** Its own small canvas: following the pointer moves it without drawing anything again. */
function DashedLine({
  length,
  color,
  x,
  y,
  vertical = false,
}: {
  length: number;
  color: string;
  x: number;
  y: number;
  vertical?: boolean;
}) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: [{ translateX: x }, { translateY: y }],
      }}
    >
      <Svg width={vertical ? 1 : length} height={vertical ? length : 1}>
        <Line
          x1={vertical ? 0.5 : 0}
          x2={vertical ? 0.5 : length}
          y1={vertical ? 0 : 0.5}
          y2={vertical ? length : 0.5}
          stroke={color}
          strokeDasharray="3,3"
        />
      </Svg>
    </View>
  );
}

function CrosshairTag({
  x,
  y,
  width,
  label,
}: {
  x: number;
  y: number;
  width: number;
  label: string;
}) {
  const t = useTheme();
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: [{ translateX: x }, { translateY: y }],
        width,
        height: LAST_TAG_HEIGHT,
        borderRadius: 5,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: t.text,
      }}
    >
      <Copy size={11} bold localize={false} lines={1} color={t.background}>
        {label}
      </Copy>
    </View>
  );
}

// The Web's PriceGraph.tsx wheel and axis-drag speeds.
const ZOOM_PER_PX = 0.0015;
const AXIS_DRAG_ZOOM_PER_PX = 0.006;

/** What a mouse, trackpad or keyboard can do to the chart's window. */
export type ChartPointerControls = {
  onHover: (index: number | null) => void;
  zoom: (factor: number, index: number) => void;
  scroll: (phase: "began" | "changed" | "ended", dx: number) => void;
  panning: () => boolean;
  axisStart: () => void;
  axisZoom: (factor: number) => void;
  axisEnd: () => void;
  onDomain: (domain: PriceDomain | null) => void;
  onResetTime: () => void;
  onKey: (key: ChartKey) => void;
};

export type PriceDomain = { lo: number; hi: number };

/** The padded price scale that fits the bars in `[from, to]`. */
export function priceDomain(
  bars: PriceBar[],
  from: number,
  to: number,
): PriceDomain | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = Math.max(from, 0); i <= Math.min(to, bars.length - 1); i++) {
    lo = Math.min(lo, bars[i].low);
    hi = Math.max(hi, bars[i].high);
  }
  if (!Number.isFinite(lo)) return null;
  const pad = (hi - lo || hi * 0.01 || 1) * 0.06;
  return { lo: lo - pad, hi: hi + pad };
}

export function AdvancedChart({
  bars,
  view,
  height: totalHeight,
  width: knownWidth,
  intraday,
  domain,
  interval,
  dense = false,
  symbol,
  sessionTag,
  shadeSessions = false,
  settings = DEFAULT_CHART_SETTINGS,
  controls,
  indicators,
  drawings,
  hiddenGroups,
  selectedId,
  onSelectDrawing,
  onDrawingsChange,
  tool,
  color,
  magnet,
  onCommit,
  events,
  showCalls,
  containing,
  shift,
  origin,
  active,
  onActive,
  forecast,
  forecastNote,
  onDoubleTap,
  variant = "candles",
  readOnly = false,
}: {
  /** "line" is the Web's preview PriceGraph: a close line over the same drawings and tags. */
  variant?: "candles" | "line";
  /** Drawings show but cannot be selected or moved (the stock page preview). */
  readOnly?: boolean;
  bars: PriceBar[];
  view: ChartWindowView;
  height: number;
  /** Set where the page can work it out, so a resize does not wait to be measured. */
  width?: number;
  intraday: boolean;
  /** A held price scale; without one the scale follows the visible bars. */
  domain?: PriceDomain | null;
  interval?: string;
  /** Wide windows: the Web desktop chart's finer grid, named price tag and crosshair. */
  dense?: boolean;
  /** Names the last-price tag on a dense chart. */
  symbol?: string;
  /** A newer pre-market, after-hours or overnight price, on its own line and axis tag. */
  sessionTag?: { label: string; price: number } | null;
  shadeSessions?: boolean;
  settings?: ChartSettings;
  indicators: IndicatorKey[];
  drawings: Drawing[];
  hiddenGroups: ReadonlySet<DrawingGroup>;
  selectedId: string | null;
  onSelectDrawing: (id: string | null) => void;
  /** `recordFrom` is the undo snapshot; null while a drag is still moving. */
  onDrawingsChange: (next: Drawing[], recordFrom?: Drawing[] | null) => void;
  tool: DrawingTool;
  color: string;
  magnet: boolean;
  onCommit: (drawing: Drawing) => void;
  events: readonly CallEvent[];
  showCalls: boolean;
  containing: boolean;
  shift?: Animated.Value;
  origin?: number;
  active: number | null;
  onActive: (index: number | null) => void;
  /** Wide windows: hover, wheel, axis dragging and keys, as on the Web. */
  controls?: ChartPointerControls;
  forecast: KlineForecast | null;
  forecastNote?: ReactNode;
  onDoubleTap: () => void;
}) {
  const t = useTheme();
  const text = useText();
  const { locale } = usePreferences();
  const { level, resolve } = useChartColors();
  const [measuredWidth, setWidth] = useState(0);
  const width = knownWidth ?? measuredWidth;
  const [legendOpen, setLegendOpen] = useState(false);
  const [draft, setDraft] = useState<{
    drawing: Drawing;
    start: Point;
    awaitingSecond: boolean;
  } | null>(null);
  const edit = useRef<{
    id: string;
    handle: number | "body";
    origin: Anchor;
    before: Drawing[];
    moved: boolean;
  } | null>(null);
  const touch = useRef<{
    x: number;
    y: number;
    moved: boolean;
    mode: "draw" | "edit" | "tap";
  } | null>(null);
  const lastTap = useRef(0);
  /** Where the pointer last was, for the dense chart's horizontal crosshair. */
  const [pointer] = useState(createPointer);

  const count = bars.length;
  const times = useMemo(() => bars.map((b) => Date.parse(b.date)), [bars]);
  const indexAt = useMemo(() => makeIndexAt(times), [times]);
  const timeAt = useMemo(() => makeTimeAt(times), [times]);
  const series = useMemo(
    () => computeIndicators(bars, intraday),
    [bars, intraday],
  );
  const firstVisible = Math.max(Math.floor(view.start), 0);
  const lastVisible = Math.min(Math.ceil(view.end), count) - 1;
  const vwapSeries = useMemo(
    () => vwap(bars, intraday, intraday ? 0 : firstVisible),
    [bars, intraday, firstVisible],
  );
  const lines = { ...series, vwap: vwapSeries };
  const forecastBase = useMemo(() => {
    if (!forecast || !count) return -1;
    return bars.findLastIndex(
      (b) => b.date.slice(0, 10) <= forecast.context_end,
    );
  }, [forecast, bars, count]);

  const plotW = Math.max(width - AXIS, 1);
  const [legendHeight, setLegendHeight] = useState(0);
  const legend = indicatorOrder.filter(
    (k) => k !== "volume" && indicators.includes(k),
  );
  const height = Math.max(1, totalHeight - (legend.length ? legendHeight : 0));
  const plotH = Math.max(height - TIME_AXIS, 1);
  const showVolume = indicators.includes("volume");
  const priceTop = TOP_PAD;
  const priceBottomFull = plotH - 4;
  const volumeH = showVolume ? (priceBottomFull - priceTop) * 0.18 : 0;
  const priceBottom = Math.max(plotH - volumeH - 16, priceTop + 1);
  const slot = plotW / Math.max(view.end - view.start, 1e-6);
  const padX = shift ? panBuffer(plotW) : 0;
  const buffer = Math.ceil(padX / slot);
  const fromBar = Math.max(0, firstVisible - buffer);
  const toBar = Math.min(count - 1, lastVisible + buffer);
  const xOf = (index: number) => (index - view.start + 0.5) * slot;

  const { start: viewStart, end: viewEnd } = view;
  const yRange = useMemo(() => {
    if (!count) return { lo: 0, hi: 1, maxVolume: 1 };
    // Scale volume to the typical bar: one opening or closing auction would flatten the rest.
    const volumes: number[] = [];
    for (let i = Math.max(firstVisible, 0); i <= lastVisible; i++)
      if (bars[i].volume && bars[i].volume! > 0) volumes.push(bars[i].volume!);
    volumes.sort((x, y) => x - y);
    const maxVolume = volumes.length
      ? Math.max(
          Math.min(
            volumes[volumes.length - 1],
            volumes[Math.floor((volumes.length - 1) * 0.95)] * 3,
          ),
          1,
        )
      : 1;
    if (domain) return { ...domain, maxVolume };
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = Math.max(firstVisible, 0); i <= lastVisible; i++) {
      lo = Math.min(lo, bars[i].low);
      hi = Math.max(hi, bars[i].high);
    }
    if (forecast && forecastBase >= 0)
      forecast.points.forEach((p, k) => {
        const i = forecastBase + 1 + k;
        if (i >= viewStart && i < viewEnd) {
          lo = Math.min(lo, p.close_p10, p.low);
          hi = Math.max(hi, p.close_p90, p.high);
        }
      });
    if (!Number.isFinite(lo)) return { lo: 0, hi: 1, maxVolume };
    const pad = (hi - lo || hi * 0.01 || 1) * 0.06;
    return { lo: lo - pad, hi: hi + pad, maxVolume };
  }, [
    bars,
    count,
    domain,
    firstVisible,
    lastVisible,
    forecast,
    forecastBase,
    viewStart,
    viewEnd,
  ]);
  const yOf = (price: number) =>
    priceTop +
    ((yRange.hi - price) / (yRange.hi - yRange.lo || 1)) *
      (priceBottom - priceTop);
  const priceAt = (y: number) =>
    yRange.hi -
    ((y - priceTop) / (priceBottom - priceTop || 1)) * (yRange.hi - yRange.lo);
  const toPx = (a: Anchor): Point => ({
    x: xOf(indexAt(a.time)),
    y: yOf(a.price),
  });

  const last = bars[count - 1];
  const lastUp = !!last && last.close >= (bars[count - 2]?.close ?? last.open);
  const compact = plotW < COMPACT_WIDTH;
  // A held scale can leave the last price outside the plot; its tag stays at the edge.
  const clampTag = (price: number) =>
    Math.min(Math.max(yOf(price), 10), plotH - 10);
  const lastY = last ? clampTag(last.close) : undefined;
  let sessionY = sessionTag ? clampTag(sessionTag.price) : undefined;
  // The session tag steps away from the close so the two never overlap.
  if (
    sessionY !== undefined &&
    lastY !== undefined &&
    Math.abs(sessionY - lastY) < LAST_TAG_HEIGHT + TAG_GAP
  )
    sessionY =
      sessionY >= lastY
        ? lastY + LAST_TAG_HEIGHT + TAG_GAP
        : lastY - LAST_TAG_HEIGHT - TAG_GAP;
  const fixedYs = [lastY, sessionY].filter((y) => y !== undefined);
  const visible = visibleDrawings(
    drawings,
    selectedId,
    hiddenGroups,
    compact,
    last?.close,
  );
  const focused =
    selectedId !== null && visible.some((d) => d.id === selectedId);

  // --- drawing layer -----------------------------------------------------------------
  const labels: LabelRequest[] = [];
  const axisTags: AxisRequest[] = [];
  const priorityOf = (d: Drawing) =>
    d.id === selectedId ? 1000 : (d.priority ?? (d.source === "ai" ? 50 : 70));
  const displayColor = (d: Drawing) => {
    if (d.source !== "ai") return resolve(d.color);
    if (d.type === "fib" || d.color.includes("245 158 11")) return level;
    return resolve(d.color);
  };
  const levelLabel = (
    d: Drawing,
    key: string,
    y: number,
    label: string,
    price: number,
    c: string,
    priority: number,
    x?: number,
    anchor: "start" | "end" = "end",
  ) => {
    if (y < 0 || y > plotH) return;
    axisTags.push({ key, drawingId: d.id, y, price, color: c, priority });
    if (label)
      labels.push({
        key,
        drawingId: d.id,
        x: x ?? plotW - 4,
        y: y - 4,
        anchor,
        text: text(label),
        price,
        color: c,
        priority,
        mergeable: true,
      });
  };
  const far = (plotW + plotH) * 2;

  function render(d: Drawing, preview: boolean, index = 0) {
    const id = d.id;
    const c = displayColor(d);
    const pts = d.points.map(toPx);
    const a = pts[0];
    const b = pts[1] ?? a;
    const pa = d.points[0];
    const pb = d.points[1] ?? pa;
    if (!a) return null;
    const selected = id === selectedId;
    const ai = d.source === "ai";
    const tier = d.group ? tiers[d.group] : null;
    const priority = priorityOf(d);
    const stroke = {
      stroke: c,
      strokeWidth: selected ? 1.75 : (tier?.width ?? (ai ? 1 : 1.5)),
      strokeDasharray: selected ? undefined : tier?.dash,
    };
    const caption = (p: Point, anchor: "start" | "end" = "start", dy = -5) => {
      if (!d.label || (compact && ai && !selected)) return;
      labels.push({
        key: id,
        drawingId: id,
        x: p.x,
        y: p.y + dy,
        anchor,
        text: text(d.label),
        color: c,
        priority,
        bold: true,
        nudge: true,
      });
    };
    let body: ReactNode = null;
    switch (d.type) {
      case "polyline":
        caption(pts[pts.length - 1], "end");
        body = (
          <Polyline
            points={pts.map((p) => `${p.x},${p.y}`).join(" ")}
            fill="none"
            {...stroke}
          />
        );
        break;
      case "channel": {
        const cpt = pts[2] ?? b;
        const run = b.x - a.x;
        const dy =
          cpt.y - (run ? a.y + ((b.y - a.y) * (cpt.x - a.x)) / run : a.y);
        const k = far / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
        const end = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
        caption({ x: a.x, y: a.y + dy }, "start", dy < 0 ? -5 : 12);
        body = (
          <>
            <Polygon
              points={[
                a,
                end,
                { x: end.x, y: end.y + dy },
                { x: a.x, y: a.y + dy },
              ]
                .map((p) => `${p.x},${p.y}`)
                .join(" ")}
              fill={c}
              fillOpacity={0.05}
            />
            <Line x1={a.x} y1={a.y} x2={end.x} y2={end.y} {...stroke} />
            <Line
              x1={a.x}
              y1={a.y + dy}
              x2={end.x}
              y2={end.y + dy}
              {...stroke}
            />
          </>
        );
        break;
      }
      case "pitchfork": {
        const [p0, p1 = p0, p2 = p0] = pts;
        const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
        const k = far / (Math.hypot(mid.x - p0.x, mid.y - p0.y) || 1);
        const ext = (p: Point) => ({
          x: p.x + (mid.x - p0.x) * k,
          y: p.y + (mid.y - p0.y) * k,
        });
        caption(p0, "start");
        body = (
          <>
            <Line
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke={c}
              strokeWidth={stroke.strokeWidth}
              strokeOpacity={0.5}
              strokeDasharray="3,3"
            />
            {[p0, p1, p2].map((from, i) => {
              const to = ext(from);
              return (
                <Line
                  key={i}
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  {...stroke}
                  strokeDasharray={i === 0 ? undefined : stroke.strokeDasharray}
                />
              );
            })}
          </>
        );
        break;
      }
      case "trend":
        caption(b.x >= a.x ? b : a, "end");
        body = <Line x1={a.x} y1={a.y} x2={b.x} y2={b.y} {...stroke} />;
        break;
      case "ray": {
        const k = far / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
        caption(b, "start");
        body = (
          <Line
            x1={a.x}
            y1={a.y}
            x2={a.x + (b.x - a.x) * k}
            y2={a.y + (b.y - a.y) * k}
            {...stroke}
          />
        );
        break;
      }
      case "extended": {
        const k = far / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
        body = (
          <Line
            x1={a.x - (b.x - a.x) * k}
            y1={a.y - (b.y - a.y) * k}
            x2={b.x + (b.x - a.x) * k}
            y2={b.y + (b.y - a.y) * k}
            {...stroke}
          />
        );
        break;
      }
      case "vline":
        labels.push({
          key: id,
          drawingId: id,
          x: Math.max(4, Math.min(a.x + 5, plotW - 80)),
          y: 14,
          anchor: "start",
          text: new Date(pa.time).toLocaleDateString(
            locale === "en" ? "en-US" : "zh-CN",
          ),
          color: c,
          priority,
        });
        body = (
          <Line
            x1={a.x}
            x2={a.x}
            y1={0}
            y2={plotH}
            {...stroke}
            strokeDasharray="4,3"
          />
        );
        break;
      case "hline":
        levelLabel(d, id, a.y, d.label ?? "", pa.price, c, priority);
        body = (
          <Line x1={-padX} y1={a.y} x2={plotW + padX} y2={a.y} {...stroke} />
        );
        break;
      case "rect": {
        const x = Math.min(a.x, b.x);
        const y = Math.min(a.y, b.y);
        caption({ x, y });
        body = (
          <Rect
            x={x}
            y={y}
            width={ai ? Math.max(8, Math.abs(b.x - a.x)) : Math.abs(b.x - a.x)}
            height={Math.abs(b.y - a.y)}
            fill={c}
            fillOpacity={ai ? 0.06 : 0.1}
            {...stroke}
          />
        );
        break;
      }
      case "fib":
      case "fibext": {
        const left = Math.min(a.x, b.x);
        const right = Math.max(a.x, b.x);
        const extension = d.type === "fibext";
        const at = (lv: number) =>
          extension
            ? pa.price + (pb.price - pa.price) * lv
            : pb.price + (pa.price - pb.price) * lv;
        const levels = (
          extension ? [1, 1.272, 1.618, 2, 2.618] : FIB_LEVELS
        ).filter(
          (lv) => extension || !compact || selected || KEY_FIB.includes(lv),
        );
        const zoneTop = yOf(at(0.382));
        const zoneBottom = yOf(at(0.618));
        const lineRight = extension ? plotW + padX : right;
        body = (
          <>
            {!extension && (
              <Rect
                x={left}
                y={Math.min(zoneTop, zoneBottom)}
                width={Math.max(right - left, 1)}
                height={Math.abs(zoneBottom - zoneTop)}
                fill={c}
                fillOpacity={selected ? 0.1 : 0.06}
              />
            )}
            {levels.map((lv) => {
              const price = at(lv);
              const y = yOf(price);
              const edge = lv === 0 || lv === 1;
              const key = lv === 0.5 || edge;
              levelLabel(
                d,
                `${id}-${lv}`,
                y,
                String(lv),
                price,
                c,
                priority - (key ? 0 : 5) - (edge ? 0 : 2),
                Math.max(4, left + 4),
                "start",
              );
              return (
                <Line
                  key={lv}
                  x1={left}
                  y1={y}
                  x2={lineRight}
                  y2={y}
                  stroke={c}
                  strokeWidth={selected ? 1.25 : edge ? 1 : tiers.fib.width}
                  strokeOpacity={selected ? 0.9 : key ? 0.7 : tiers.fib.opacity}
                  strokeDasharray={
                    edge || selected ? undefined : tiers.fib.dash
                  }
                />
              );
            })}
          </>
        );
        break;
      }
      case "measure": {
        const change = pa.price ? ((pb.price - pa.price) / pa.price) * 100 : 0;
        const tone = change >= 0 ? t.chartUp : t.chartDown;
        const between = Math.round(
          Math.abs(indexAt(pb.time) - indexAt(pa.time)),
        );
        labels.push({
          key: id,
          drawingId: id,
          x: (a.x + b.x) / 2,
          y: b.y + (b.y >= a.y ? 15 : -7),
          anchor: "middle",
          color: tone,
          bold: true,
          priority,
          text: `${signedPercent(change)} · ${formatPrice(pb.price - pa.price)} · ${between} 根`,
        });
        body = (
          <>
            <Rect
              x={Math.min(a.x, b.x)}
              y={Math.min(a.y, b.y)}
              width={Math.abs(b.x - a.x)}
              height={Math.abs(b.y - a.y)}
              fill={tone}
              fillOpacity={0.14}
            />
            <Line
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke={tone}
              strokeWidth={1.5}
              strokeDasharray="4,3"
            />
          </>
        );
        break;
      }
    }
    const opacity = preview
      ? 0.8
      : focused && !selected
        ? 0.25
        : tier && d.type !== "fib"
          ? tier.opacity
          : 1;
    return (
      <G key={preview ? "draft" : `${id}:${index}`} opacity={opacity}>
        {body}
        {(selected || preview) &&
          pts.map((p, i) => (
            <Circle
              key={i}
              cx={p.x}
              cy={p.y}
              r={5}
              fill={t.background}
              stroke={c}
              strokeWidth={1.5}
            />
          ))}
      </G>
    );
  }

  const bodies = width ? visible.map((d, i) => render(d, false, i)) : null;
  const draftBody = draft && width ? render(draft.drawing, true) : null;
  const { placedTags, placedLabels } = placeLabels(labels, axisTags, {
    width: plotW,
    height: plotH,
    compact,
    fixedYs,
  });
  const tagYs = [...placedTags.map((tag) => tag.y), ...fixedYs];
  const dimmed = (id: string) =>
    focused && id !== selectedId && id !== draft?.drawing.id;

  // --- hit testing and gestures ------------------------------------------------------
  function locate(x: number, y: number, snap = magnet): Anchor {
    let index = x / slot + view.start - 0.5;
    let price = priceAt(y);
    if (snap && count) {
      index = Math.min(Math.max(Math.round(index), 0), count - 1);
      const bar = bars[index];
      const nearest = [bar.open, bar.high, bar.low, bar.close].reduce(
        (best, v) =>
          Math.abs(yOf(v) - y) < Math.abs(yOf(best) - y) ? v : best,
      );
      if (Math.abs(yOf(nearest) - y) <= SNAP_PX) price = nearest;
    }
    return { time: timeAt(index), price };
  }
  function hitTest(p: Point): { id: string; handle: number | "body" } | null {
    const order = [...visible].sort((x, y) =>
      x.id === selectedId ? -1 : y.id === selectedId ? 1 : 0,
    );
    for (const d of order) {
      const pts = d.points.map(toPx);
      if (d.id === selectedId) {
        const handle = pts.findIndex(
          (q) => Math.hypot(q.x - p.x, q.y - p.y) <= HIT_PX + 4,
        );
        if (handle >= 0) return { id: d.id, handle };
      }
      const a = pts[0];
      const b = pts[1] ?? a;
      if (!a) continue;
      let distance = Infinity;
      switch (d.type) {
        case "hline":
          distance = Math.abs(p.y - a.y);
          break;
        case "vline":
          distance = Math.abs(p.x - a.x);
          break;
        case "rect":
        case "measure":
          distance =
            p.x >= Math.min(a.x, b.x) - 4 &&
            p.x <= Math.max(a.x, b.x) + 4 &&
            p.y >= Math.min(a.y, b.y) - 4 &&
            p.y <= Math.max(a.y, b.y) + 4
              ? 0
              : Infinity;
          break;
        case "fib":
        case "fibext":
          distance =
            p.x >= Math.min(a.x, b.x) - 4 &&
            (d.type === "fibext" || p.x <= Math.max(a.x, b.x) + 4) &&
            p.y >= Math.min(a.y, b.y) - 4 &&
            p.y <= Math.max(a.y, b.y) + 4
              ? 0
              : Infinity;
          break;
        case "ray":
        case "extended": {
          const k = far / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
          const end = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
          const start =
            d.type === "extended"
              ? { x: a.x - (b.x - a.x) * k, y: a.y - (b.y - a.y) * k }
              : a;
          distance = segmentDistance(p, start, end);
          break;
        }
        default:
          for (let i = 1; i < pts.length; i++)
            distance = Math.min(
              distance,
              segmentDistance(p, pts[i - 1], pts[i]),
            );
          if (pts.length === 1) distance = Math.hypot(p.x - a.x, p.y - a.y);
      }
      if (distance <= HIT_PX) return { id: d.id, handle: "body" };
    }
    return null;
  }
  const drawing = tool !== "cursor";
  const commit = (d: Drawing) => {
    setDraft(null);
    onCommit(d);
  };
  const barAt = (x: number) =>
    Math.max(
      firstVisible,
      Math.min(lastVisible, Math.floor(x / slot + view.start)),
    );

  const onGrant = (event: GestureResponderEvent) => {
    const { locationX: x, locationY: y } = event.nativeEvent;
    if (drawing) {
      const anchor = locate(x, y);
      const type = tool as Drawing["type"];
      touch.current = { x, y, moved: false, mode: "draw" };
      if (type === "hline" || type === "vline")
        commit({ id: newId(), type, points: [anchor], color });
      else if (draft?.awaitingSecond)
        commit({ ...draft.drawing, points: [draft.drawing.points[0], anchor] });
      else
        setDraft({
          drawing: { id: newId(), type, points: [anchor, anchor], color },
          start: { x, y },
          awaitingSecond: false,
        });
      return;
    }
    const hit = readOnly ? null : hitTest({ x, y });
    if (hit) {
      onSelectDrawing(hit.id);
      const target = drawings.find((d) => d.id === hit.id);
      // AI drawings come from the saved analysis; only manual drawings move.
      if (target && target.source !== "ai")
        edit.current = {
          id: hit.id,
          handle: hit.handle,
          origin: locate(x, y, false),
          before: drawings,
          moved: false,
        };
      touch.current = { x, y, moved: false, mode: "edit" };
      return;
    }
    touch.current = { x, y, moved: false, mode: "tap" };
  };
  const onMove = (event: GestureResponderEvent) => {
    const { locationX: x, locationY: y } = event.nativeEvent;
    const state = touch.current;
    if (state && Math.hypot(x - state.x, y - state.y) > 5) state.moved = true;
    const e = edit.current;
    if (e) {
      const anchor = locate(x, y);
      const free = locate(x, y, false);
      const shift = indexAt(free.time) - indexAt(e.origin.time);
      const lift = free.price - e.origin.price;
      const next = e.before.map((d) => {
        if (d.id !== e.id) return d;
        const points =
          e.handle === "body"
            ? d.points.map((p) => ({
                time: timeAt(indexAt(p.time) + shift),
                price: p.price + lift,
              }))
            : d.points.map((p, i) => (i === e.handle ? anchor : p));
        return { ...d, points };
      });
      e.moved = true;
      onDrawingsChange(next, null);
      return;
    }
    if (draft && !draft.awaitingSecond)
      setDraft({
        ...draft,
        drawing: {
          ...draft.drawing,
          points: [draft.drawing.points[0], locate(x, y)],
        },
      });
    else if (state?.mode === "tap" && !drawing) {
      pointer.set({ index: barAt(x), x, y });
      onActive(barAt(x));
    }
  };
  const onRelease = (event: GestureResponderEvent) => {
    const { locationX: x, locationY: y } = event.nativeEvent;
    const e = edit.current;
    edit.current = null;
    const state = touch.current;
    touch.current = null;
    if (e?.moved) onDrawingsChange(drawings, e.before);
    if (draft && !draft.awaitingSecond) {
      if (Math.hypot(x - draft.start.x, y - draft.start.y) > 5)
        commit({
          ...draft.drawing,
          points: [draft.drawing.points[0], locate(x, y)],
        });
      else setDraft({ ...draft, awaitingSecond: true });
      return;
    }
    if (state?.mode === "tap" && !state.moved) {
      const now = event.nativeEvent.timestamp;
      if (now - lastTap.current < 300) {
        lastTap.current = 0;
        onDoubleTap();
        return;
      }
      lastTap.current = now;
      onSelectDrawing(null);
      // On a wide window a second click on the inspected bar puts the live quote back.
      // Under a hovering pointer every bar is already inspected, so there the click keeps it.
      const index = barAt(x);
      const hovering = pointer.get()?.hover === true;
      pointer.set({ index, x, y, hover: hovering });
      onActive(dense && !hovering && index === active ? null : index);
    }
  };
  const onTerminate = () => {
    const e = edit.current;
    edit.current = null;
    touch.current = null;
    if (e?.moved) onDrawingsChange(e.before, null);
    if (draft && !draft.awaitingSecond) setDraft(null);
  };

  // --- pointer, wheel and keys (wide windows) ------------------------------------------
  const hoverAt = (x: number, y: number) => {
    if (!controls || !count) return;
    // Over an axis or past the last bar nothing is inspected.
    const inside = x >= 0 && x <= plotW && y >= 0 && y <= plotH;
    const index = Math.floor(view.start + x / slot);
    // The bar under the pointer changes all the time in a pan; it is inspected at the end.
    if (inside && controls.panning()) {
      pointer.set({ index, x, y, hover: true });
      return;
    }
    if (!inside || index < 0 || index >= count) return leave();
    pointer.set({ index, x, y, hover: true });
    if (index !== active) controls.onHover(index);
  };
  const leave = () => {
    // A bar picked by click on a build without hover stays picked.
    if (!pointer.get()?.hover) return;
    pointer.set(null);
    controls?.onHover(null);
  };
  // The crosshair stays under a resting pointer while the view moves beneath it.
  const followPointer = useEffectEvent(() => {
    const spot = pointer.get();
    if (spot?.hover) hoverAt(spot.x, spot.y);
  });
  useEffect(() => followPointer(), [view.start, view.end, plotW]);

  // Several wheel events can arrive before the new scale is drawn; each builds on the last.
  const pendingDomain = useRef<PriceDomain | null>(null);
  useLayoutEffect(() => {
    pendingDomain.current = null;
  }, [yRange]);
  const fitted = priceDomain(bars, firstVisible, lastVisible);
  const referenceSpan = fitted ? fitted.hi - fitted.lo : yRange.hi - yRange.lo;
  const zoomPrice = (base: PriceDomain, factor: number, ratio: number) => {
    const next = zoomPriceDomain(base, factor, ratio, referenceSpan);
    pendingDomain.current = next;
    controls?.onDomain(next);
  };
  const zoomAt = (x: number, y: number, factor: number) => {
    if (x > plotW)
      zoomPrice(
        pendingDomain.current ?? yRange,
        factor,
        Math.min(Math.max((y - priceTop) / (priceBottom - priceTop), 0), 1),
      );
    else controls?.zoom(factor, view.start + x / slot);
  };
  /** A scroll keeps the direction it started in, so a pan never turns into a zoom. */
  const scrollMode = useRef<"pan" | "zoom" | null>(null);
  const onScroll: ChartPointerProps["onScroll"] = ({ nativeEvent: e }) => {
    if (e.phase === "ended") {
      if (scrollMode.current === "pan") controls?.scroll("ended", 0);
      scrollMode.current = null;
      return;
    }
    if (!e.dx && !e.dy) return;
    const onAxis = e.x > plotW || e.y > plotH;
    if (!scrollMode.current) {
      scrollMode.current =
        !onAxis && Math.abs(e.dx) > Math.abs(e.dy) ? "pan" : "zoom";
      if (scrollMode.current === "pan") controls?.scroll("began", 0);
    }
    if (scrollMode.current === "pan") controls?.scroll("changed", e.dx);
    else {
      // Content moving up is the Web's positive deltaY: zoom out.
      const delta = -(e.dy || e.dx);
      zoomAt(
        e.x,
        e.y,
        Math.exp(Math.min(Math.max(delta * ZOOM_PER_PX, -2), 2)),
      );
    }
  };
  const onKey = (key: ChartKey) => {
    if (key === "escape" && draft) setDraft(null);
    else controls?.onKey(key);
  };

  // --- marks -------------------------------------------------------------------------
  const visibleBars = count ? bars.slice(fromBar, toBar + 1) : [];
  const marks = showCalls
    ? callMarks(visibleBars, events, containing, 20, (i) => xOf(fromBar + i))
    : [];
  // One path per colour, not a shape per bar: panning redraws these often.
  const markPaths = { bearish: "", bullish: "", other: "" };
  for (const { index, entry } of marks) {
    const bar = visibleBars[index];
    const paths = callMarkPaths(
      xOf(fromBar + index),
      yOf(bar.high),
      yOf(bar.low),
      entry,
      priceBottom,
    );
    markPaths.bearish += paths.bearish;
    markPaths.bullish += paths.bullish;
    markPaths.other += paths.other;
  }
  const extremes = (() => {
    if (lastVisible < firstVisible) return null;
    let high = firstVisible;
    let low = firstVisible;
    for (let i = firstVisible; i <= lastVisible; i++) {
      if (bars[i].high > bars[high].high) high = i;
      if (bars[i].low < bars[low].low) low = i;
    }
    return { high, low };
  })();
  const path = (values: Series) => {
    let d = "";
    let pen = false;
    for (
      let i = Math.max(fromBar - 1, 0);
      i <= Math.min(toBar + 1, count - 1);
      i++
    ) {
      const v = values[i];
      if (v === null || v === undefined) {
        pen = false;
        continue;
      }
      d += `${pen ? "L" : "M"}${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`;
      pen = true;
    }
    return d;
  };
  const band = () => {
    const upper: string[] = [];
    const lower: string[] = [];
    for (
      let i = Math.max(fromBar - 1, 0);
      i <= Math.min(toBar + 1, count - 1);
      i++
    ) {
      const top = series.bb.upper[i];
      const bottom = series.bb.lower[i];
      if (top === null || bottom === null) continue;
      upper.push(`${xOf(i).toFixed(1)},${yOf(top).toFixed(1)}`);
      lower.unshift(`${xOf(i).toFixed(1)},${yOf(bottom).toFixed(1)}`);
    }
    return upper.length ? `M${upper.join("L")}L${lower.join("L")}Z` : "";
  };
  const ticks = (() => {
    if (dense) return advancedPriceTickValues(priceAt, plotH);
    const lo = priceAt(priceBottom);
    const hi = priceAt(priceTop);
    const raw = (hi - lo) / 4;
    const power = 10 ** Math.floor(Math.log10(raw || 1));
    const step =
      [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw) ?? raw;
    const out: number[] = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v);
    return out;
  })();
  const dateLabel = (i: number) => {
    const bar = bars[i];
    if (!bar) return "";
    if (dense && intraday) return bar.date.slice(11, 16);
    if (dense && (interval === "1wk" || interval === "1mo")) {
      const [year, month] = bar.date.split("-").map(Number);
      return new Date(year, month - 1, 1).toLocaleDateString(
        locale === "en" ? "en-US" : "zh-CN",
        { year: "2-digit", month: "short" },
      );
    }
    const date = new Date(bar.date);
    if (intraday && view.end - view.start < 120)
      return (
        bar.date.slice(11, 16) ||
        date.toLocaleTimeString("en-US", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        })
      );
    return date.toLocaleDateString(locale === "en" ? "en-US" : "zh-CN", {
      month: "short",
      day: "numeric",
    });
  };
  const timeLabels = dense
    ? dateTickIndices(
        view,
        count,
        Math.max(Math.min(Math.floor(plotW / 110), 12), 2),
      ).filter((i) => xOf(i) > 20 && xOf(i) < plotW - 14)
    : lastVisible > firstVisible
      ? [0.12, 0.45, 0.78].map((p) =>
          Math.round(firstVisible + (lastVisible - firstVisible) * p),
        )
      : [];

  const shownIndex = active ?? Math.min(lastVisible, count - 1);
  const legendValue = (k: IndicatorKey) => {
    const v =
      k === "bb"
        ? series.bb.middle[shownIndex]
        : lines[k as LineKey][shownIndex];
    return v === null || v === undefined ? "—" : v.toFixed(2);
  };
  const legendColor = (k: IndicatorKey) => resolve(indicatorMeta[k].color);

  const extendedColor = t.chartSeries["compare-4"];
  const lastColor = lastUp ? t.chartUp : t.chartDown;
  /** A filled name box ending at the axis, beside its price tag. */
  const nameTag = (name: string, y: number, fill: string) => {
    const w = textWidth(name) + 12;
    return (
      <G>
        <Rect
          x={plotW + 1 - w}
          y={y - LAST_TAG_HEIGHT / 2}
          width={w + 4}
          height={LAST_TAG_HEIGHT}
          rx={5}
          fill={fill}
        />
        <SvgText
          x={plotW + 1 - w / 2}
          y={y + 4}
          textAnchor="middle"
          fontSize={11}
          fontWeight="600"
          fill="#FFFFFF"
        >
          {name}
        </SvgText>
      </G>
    );
  };
  const inspected =
    dense && active !== null && active >= firstVisible && active <= lastVisible
      ? bars[active]
      : undefined;
  const inspectedLabel = inspected
    ? `${inspected.date.slice(0, 10).replaceAll("-", "/")}${intraday ? ` ${inspected.date.slice(11, 16)}` : ""}`
    : "";
  const inspectedWidth = textWidth(inspectedLabel) + 14;
  const overlay = dense ? (
    <>
      {!!symbol && lastY !== undefined && nameTag(symbol, lastY, lastColor)}
      {sessionTag &&
        sessionY !== undefined &&
        nameTag(sessionTag.label, sessionY, extendedColor)}
    </>
  ) : undefined;
  const axisTexts = (
    <>
      {ticks.map(
        (v) =>
          // An axis number under a price tag would show through it; the tag wins.
          !tagYs.some((y) => Math.abs(y - yOf(v)) < TAG_HEIGHT) && (
            <ChartText key={v} x={plotW + 8} y={yOf(v) + 4} color={t.secondary}>
              {fixed(v)}
            </ChartText>
          ),
      )}
      {placedTags.map((tag, i) => (
        <ChartText
          key={`${tag.key}:${i}`}
          x={plotW + AXIS / 2}
          y={tag.y + 3.75}
          anchor="middle"
          size={10.5}
          weight="600"
          color="#FFFFFF"
          opacity={dimmed(tag.drawingId) ? 0.35 : 1}
        >
          {tag.price.toFixed(Math.abs(tag.price) >= 1000 ? 0 : 2)}
        </ChartText>
      ))}
      {last && lastY !== undefined && (
        <ChartText
          x={plotW + AXIS / 2}
          y={lastY + 4}
          anchor="middle"
          weight="700"
          color="#FFFFFF"
        >
          {last.close.toFixed(!dense && Math.abs(last.close) >= 1000 ? 0 : 2)}
        </ChartText>
      )}
      {sessionTag && sessionY !== undefined && (
        <ChartText
          x={plotW + AXIS / 2}
          y={sessionY + 4}
          anchor="middle"
          weight="700"
          color="#FFFFFF"
        >
          {sessionTag.price.toFixed(2)}
        </ChartText>
      )}
    </>
  );
  const plotTexts = (
    <>
      {marks.map(({ index, entry }) => {
        const bar = visibleBars[index];
        const x = xOf(fromBar + index);
        const { top, bottom } = callMarkEdges(
          yOf(bar.high),
          yOf(bar.low),
          priceBottom,
        );
        return (
          <Fragment key={`call${index}`}>
            {entry.bearish > 1 && (
              <ChartText
                x={x}
                y={top - 7}
                anchor="middle"
                size={7}
                weight="600"
                color={t.chartDown}
              >
                {String(entry.bearish)}
              </ChartText>
            )}
            {entry.bullish > 1 && (
              <ChartText
                x={x}
                y={bottom + 12}
                anchor="middle"
                size={7}
                weight="600"
                color={t.chartUp}
              >
                {String(entry.bullish)}
              </ChartText>
            )}
          </Fragment>
        );
      })}
      {/* Saved drawings can share an id, so the position is part of every key. */}
      {placedLabels.map((label, i) => (
        <ChartText
          key={`${label.key}:${i}`}
          x={label.x}
          y={label.y}
          anchor={label.anchor}
          weight={label.bold ? "600" : "500"}
          color={label.color}
          halo={t.background}
          opacity={dimmed(label.drawingId) ? 0.35 : 1}
        >
          {label.text}
        </ChartText>
      ))}
      {extremes &&
        (variant === "line"
          ? (["high"] as const)
          : (["high", "low"] as const)
        ).map((side) => {
          const i = side === "high" ? extremes.high : extremes.low;
          const value = side === "high" ? bars[i].high : bars[i].low;
          const label = fixed(value);
          const w = textWidth(label) + 12;
          const cx = Math.min(Math.max(xOf(i), w / 2 + 2), plotW - w / 2 - 2);
          const y =
            side === "high"
              ? Math.max(yOf(value) - 6, 1) - 18
              : Math.min(yOf(value) + 6, plotH - 18);
          return (
            <Fragment key={side}>
              <View
                style={{
                  position: "absolute",
                  left: cx - w / 2,
                  top: y,
                  width: w,
                  height: 18,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: t.border,
                  backgroundColor: t.background,
                  opacity: 0.9,
                }}
              />
              <ChartText
                x={cx}
                y={y + 13}
                anchor="middle"
                color={t.text}
                opacity={0.8}
              >
                {label}
              </ChartText>
            </Fragment>
          );
        })}
      {timeLabels.map((i) => (
        <ChartText
          key={`d${i}`}
          x={xOf(i)}
          y={height - 8}
          anchor="middle"
          color={t.secondary}
        >
          {dateLabel(i)}
        </ChartText>
      ))}
    </>
  );
  const crosshair = active !== null &&
    active >= firstVisible &&
    active <= lastVisible && (
      <>
        <DashedLine
          vertical
          length={plotH}
          color={t.secondary}
          x={xOf(active) - 0.5}
          y={0}
        />
        {inspected && (
          <>
            <Crosshair
              pointer={pointer}
              index={active}
              bar={inspected}
              snap={settings.crosshairSnap}
              yOf={yOf}
              priceAt={priceAt}
              plotW={plotW}
              plotH={plotH}
            />
            <CrosshairTag
              x={Math.min(
                Math.max(xOf(active) - inspectedWidth / 2, 0),
                plotW - inspectedWidth,
              )}
              y={height - 22}
              width={inspectedWidth}
              label={inspectedLabel}
            />
          </>
        )}
      </>
    );
  return (
    <View
      style={{ height: totalHeight }}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      {legend.length > 0 && (
        <View
          onLayout={(e) => setLegendHeight(e.nativeEvent.layout.height)}
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            columnGap: 12,
            rowGap: 3,
            paddingVertical: 4,
          }}
        >
          {(compact && !legendOpen
            ? legend.slice(0, LEGEND_PREVIEW)
            : legend
          ).map((k) => (
            <Copy key={k} size={11} localize={false}>
              <Copy size={11} muted localize={false}>
                {indicatorMeta[k].label}{" "}
              </Copy>
              <Copy size={11} bold localize={false} color={legendColor(k)}>
                {legendValue(k)}
              </Copy>
            </Copy>
          ))}
          {compact && legend.length > LEGEND_PREVIEW && (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: legendOpen }}
              hitSlop={10}
              onPress={() => setLegendOpen((v) => !v)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 2,
                minHeight: 20,
              }}
            >
              <Copy size={11} bold muted>
                {legendOpen ? "收起" : `+${legend.length - LEGEND_PREVIEW} 个`}
              </Copy>
              <SymbolView
                name={legendOpen ? "chevron.up" : "chevron.down"}
                size={9}
                tintColor={t.secondary}
              />
            </Pressable>
          )}
        </View>
      )}
      <PointerArea
        style={{ height }}
        enabled={!!controls}
        onPointer={({ nativeEvent: e }) =>
          e.inside ? hoverAt(e.x, e.y) : leave()
        }
        onScroll={onScroll}
        onMagnify={({ nativeEvent: e }) => zoomAt(e.x, e.y, 1 / e.scale)}
        onKey={({ nativeEvent: e }) => onKey(e.key)}
      >
        {!!width && (
          <PlotSurface
            width={width}
            height={height}
            shift={shift}
            origin={origin}
            stamp={[
              bars,
              view.start,
              view.end,
              yRange,
              plotH,
              intraday,
              interval,
              dense,
              symbol,
              sessionTag?.label,
              sessionTag?.price,
              shadeSessions,
              settings,
              indicators,
              drawings,
              [...hiddenGroups],
              selectedId,
              draft,
              events,
              showCalls,
              containing,
              forecast,
              variant,
              locale,
              t,
              level,
            ]}
            overlay={overlay}
            axisTexts={axisTexts}
            texts={plotTexts}
            grid={
              <>
                {ticks.map((v) => (
                  <G key={v}>
                    <Line
                      x1={0}
                      x2={plotW}
                      y1={yOf(v)}
                      y2={yOf(v)}
                      stroke={t.border}
                      strokeOpacity={0.6}
                    />
                  </G>
                ))}
                {placedTags.map((tag, i) => (
                  <G
                    key={`${tag.key}:${i}`}
                    opacity={dimmed(tag.drawingId) ? 0.35 : 1}
                  >
                    <Rect
                      x={plotW + 1}
                      y={tag.y - TAG_HEIGHT / 2}
                      width={AXIS - 2}
                      height={TAG_HEIGHT}
                      rx={5}
                      fill={tag.color}
                    />
                  </G>
                ))}
                {last && lastY !== undefined && (
                  <G>
                    <Rect
                      x={plotW + 1}
                      y={lastY - LAST_TAG_HEIGHT / 2}
                      width={AXIS - 2}
                      height={LAST_TAG_HEIGHT}
                      rx={6}
                      fill={lastColor}
                    />
                  </G>
                )}
                {sessionTag && sessionY !== undefined && (
                  <G>
                    <Rect
                      x={plotW + 1}
                      y={sessionY - LAST_TAG_HEIGHT / 2}
                      width={AXIS - 2}
                      height={LAST_TAG_HEIGHT}
                      rx={6}
                      fill={extendedColor}
                    />
                  </G>
                )}
              </>
            }
          >
            <Defs>
              <ClipPath id="plot">
                <Rect x={-padX} y={0} width={plotW + 2 * padX} height={plotH} />
              </ClipPath>
            </Defs>
            <G clipPath="url(#plot)">
              {shadeSessions &&
                !!interval &&
                extendedRuns(
                  bars.map((bar) => bar.date),
                  interval,
                  fromBar,
                  toBar,
                  bars.map((bar) => bar.session),
                ).map((run) => (
                  <Rect
                    key={`s${run.start}`}
                    x={xOf(run.start) - slot / 2}
                    y={0}
                    width={(run.end - run.start + 1) * slot}
                    height={plotH}
                    fill={t.text}
                    fillOpacity={
                      run.session === "overnight"
                        ? 0.09
                        : run.session === "pre"
                          ? 0.045
                          : 0.06
                    }
                  />
                ))}
              {dense &&
                timeLabels.map((i) => (
                  <Line
                    key={`v${i}`}
                    x1={xOf(i)}
                    x2={xOf(i)}
                    y1={0}
                    y2={plotH}
                    stroke={t.border}
                    strokeOpacity={0.6}
                  />
                ))}
              {indicators.includes("bb") && (
                <>
                  <Path
                    d={band()}
                    fill={legendColor("bb")}
                    fillOpacity={0.07}
                  />
                  <Path
                    d={path(series.bb.upper)}
                    fill="none"
                    stroke={legendColor("bb")}
                    strokeWidth={1}
                  />
                  <Path
                    d={path(series.bb.lower)}
                    fill="none"
                    stroke={legendColor("bb")}
                    strokeWidth={1}
                  />
                  <Path
                    d={path(series.bb.middle)}
                    fill="none"
                    stroke={legendColor("bb")}
                    strokeWidth={1}
                    strokeDasharray="3,3"
                  />
                </>
              )}
              {variant === "line" &&
                visibleBars.length > 1 &&
                (() => {
                  const first = visibleBars[0].close;
                  const lastClose = visibleBars[visibleBars.length - 1].close;
                  const tone = lastClose >= first ? t.chartUp : t.chartDown;
                  const line = visibleBars
                    .map(
                      (bar, k) =>
                        `${k ? "L" : "M"}${xOf(firstVisible + k).toFixed(1)},${yOf(bar.close).toFixed(1)}`,
                    )
                    .join("");
                  const left = xOf(firstVisible).toFixed(1);
                  const right = xOf(
                    firstVisible + visibleBars.length - 1,
                  ).toFixed(1);
                  return (
                    <G>
                      <Defs>
                        <LinearGradient
                          id="lineArea"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <Stop
                            offset="0"
                            stopColor={tone}
                            stopOpacity={0.22}
                          />
                          <Stop offset="1" stopColor={tone} stopOpacity={0} />
                        </LinearGradient>
                      </Defs>
                      <Line
                        x1={0}
                        x2={plotW}
                        y1={yOf(first)}
                        y2={yOf(first)}
                        stroke={t.secondary}
                        strokeOpacity={0.4}
                        strokeDasharray="2,4"
                      />
                      <Path
                        d={`${line}L${right},${plotH}L${left},${plotH}Z`}
                        fill="url(#lineArea)"
                      />
                      <Path
                        d={line}
                        fill="none"
                        stroke={tone}
                        strokeWidth={2}
                        strokeLinejoin="round"
                      />
                    </G>
                  );
                })()}
              {variant === "candles" &&
                (() => {
                  // Batch by direction so a window change updates a handful of native paths,
                  // even when the user has zoomed out to several years of candles.
                  const groups = [true, false].map((up) => {
                    const paint = candlePaint(settings, up);
                    return {
                      volumeFill: up ? t.chartUp : t.chartDown,
                      fill: resolve(paint.fill),
                      stroke: resolve(paint.stroke),
                      wick: resolve(paint.wick),
                      bodies: "",
                      outlines: "",
                      wicks: "",
                      volume: "",
                    };
                  });
                  const w = Math.max(slot * 0.62, 1);
                  const widthText = w.toFixed(2);
                  const inner = Math.max(w - 1, 1).toFixed(2);
                  visibleBars.forEach((bar, k) => {
                    const group = groups[bar.close >= bar.open ? 0 : 1];
                    const cx = xOf(fromBar + k);
                    const left = (cx - w / 2).toFixed(2);
                    const top = yOf(Math.max(bar.open, bar.close));
                    const bottom = yOf(Math.min(bar.open, bar.close));
                    const tall = Math.max(bottom - top, 1);
                    // The wick stops at the body, so a hollow candle stays empty.
                    group.wicks += `M${cx.toFixed(2)},${yOf(bar.high).toFixed(2)}V${top.toFixed(2)}M${cx.toFixed(2)},${bottom.toFixed(2)}V${yOf(bar.low).toFixed(2)}`;
                    group.bodies += `M${left},${top.toFixed(2)}h${widthText}v${tall.toFixed(2)}h-${widthText}Z`;
                    group.outlines += `M${(cx - w / 2 + 0.5).toFixed(2)},${(top + 0.5).toFixed(2)}h${inner}v${Math.max(tall - 1, 1).toFixed(2)}h-${inner}Z`;
                    if (volumeH > 0 && bar.volume && bar.volume > 0) {
                      const vol =
                        Math.min(bar.volume / yRange.maxVolume, 1) * volumeH;
                      group.volume += `M${left},${plotH}h${widthText}v-${vol.toFixed(2)}h-${widthText}Z`;
                    }
                  });
                  return groups.map((group, index) =>
                    group.bodies ? (
                      <G key={index}>
                        {!!group.volume && (
                          <Path
                            d={group.volume}
                            fill={group.volumeFill}
                            opacity={0.28}
                          />
                        )}
                        <Path
                          d={group.wicks}
                          stroke={group.wick}
                          strokeWidth={1}
                          fill="none"
                        />
                        {group.fill !== "none" && (
                          <Path d={group.bodies} fill={group.fill} />
                        )}
                        {/* A border in the body's own colour would change nothing. */}
                        {group.stroke !== "none" &&
                          group.stroke !== group.fill && (
                            <Path
                              d={group.outlines}
                              fill="none"
                              stroke={group.stroke}
                              strokeWidth={1}
                            />
                          )}
                      </G>
                    ) : null,
                  );
                })()}
              {LINE_KEYS.map((k) =>
                indicators.includes(k) ? (
                  <Path
                    key={k}
                    d={path(lines[k])}
                    fill="none"
                    stroke={legendColor(k)}
                    strokeWidth={1.5}
                    strokeLinejoin="round"
                  />
                ) : null,
              )}
              {forecast &&
                forecastBase >= 0 &&
                bars[forecastBase] &&
                (() => {
                  const base = forecastBase;
                  const anchor = `${xOf(base).toFixed(1)},${yOf(bars[base].close).toFixed(1)}`;
                  const upper = [anchor];
                  const lower = [anchor];
                  let median = `M${anchor}`;
                  forecast.points.forEach((p, k) => {
                    const x = xOf(base + 1 + k).toFixed(1);
                    upper.push(`${x},${yOf(p.close_p90).toFixed(1)}`);
                    lower.unshift(`${x},${yOf(p.close_p10).toFixed(1)}`);
                    median += `L${x},${yOf(p.close).toFixed(1)}`;
                  });
                  const tone =
                    forecast.summary.median_return >= 0
                      ? t.chartUp
                      : t.chartDown;
                  const w = Math.max(slot * 0.5, 1);
                  return (
                    <G>
                      <Line
                        x1={xOf(base + 0.5)}
                        x2={xOf(base + 0.5)}
                        y1={0}
                        y2={priceBottom}
                        stroke={t.text}
                        strokeOpacity={0.25}
                        strokeDasharray="2,4"
                      />
                      <Path
                        d={`M${upper.join("L")}L${lower.join("L")}Z`}
                        fill={tone}
                        fillOpacity={0.12}
                      />
                      {forecast.points.map((p, k) => {
                        const cx = xOf(base + 1 + k);
                        const top = yOf(Math.max(p.open, p.close));
                        const bottom = yOf(Math.min(p.open, p.close));
                        const f = p.close >= p.open ? t.chartUp : t.chartDown;
                        return (
                          <G key={p.date} opacity={0.35}>
                            <Line
                              x1={cx}
                              x2={cx}
                              y1={yOf(p.high)}
                              y2={yOf(p.low)}
                              stroke={f}
                              strokeWidth={1}
                            />
                            <Rect
                              x={cx - w / 2}
                              y={top}
                              width={w}
                              height={Math.max(bottom - top, 1)}
                              fill="none"
                              stroke={f}
                              strokeWidth={1}
                            />
                          </G>
                        );
                      })}
                      <Path
                        d={median}
                        fill="none"
                        stroke={tone}
                        strokeWidth={1.5}
                        strokeDasharray="5,4"
                      />
                    </G>
                  );
                })()}
              {last && (
                <Line
                  x1={-padX}
                  x2={plotW + padX}
                  y1={yOf(last.close)}
                  y2={yOf(last.close)}
                  stroke={lastUp ? t.chartUp : t.chartDown}
                  strokeOpacity={0.45}
                />
              )}
              {sessionTag && (
                <Line
                  x1={-padX}
                  x2={plotW + padX}
                  y1={yOf(sessionTag.price)}
                  y2={yOf(sessionTag.price)}
                  stroke={extendedColor}
                  strokeOpacity={0.8}
                  strokeDasharray="1,3"
                />
              )}
              {bodies}
              {draftBody}
              {(
                [
                  ["bearish", t.chartDown],
                  ["bullish", t.chartUp],
                  ["other", t.secondary],
                ] as const
              ).map(
                ([kind, fill]) =>
                  !!markPaths[kind] && (
                    <Path key={kind} d={markPaths[kind]} fill={fill} />
                  ),
              )}
            </G>
          </PlotSurface>
        )}
        {!!width && crosshair}
        {/* Touch surface over the plot: draw, select and drag drawings, tap to inspect a bar. */}
        <View
          accessibilityLabel={text(drawing ? "在图表上绘制画线" : "价格图表")}
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: plotW,
            height: plotH,
          }}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => drawing || !!edit.current}
          onResponderTerminationRequest={() => !drawing && !edit.current}
          onResponderGrant={onGrant}
          onResponderMove={onMove}
          onResponderRelease={onRelease}
          onResponderTerminate={onTerminate}
        />
        {!!controls && (
          <>
            <AxisStrip
              axis="price"
              domain={yRange}
              style={{ left: plotW, top: 0, width: AXIS, height: plotH }}
              onStart={() => {
                controls.axisStart();
                leave();
              }}
              onDrag={(factor, from) => zoomPrice(from, factor, 0.5)}
              onEnd={controls.axisEnd}
              onReset={() => controls.onDomain(null)}
            />
            <AxisStrip
              axis="time"
              domain={yRange}
              style={{ left: 0, top: plotH, width: plotW, height: TIME_AXIS }}
              onStart={() => {
                controls.axisStart();
                leave();
              }}
              onDrag={(factor) => controls.axisZoom(1 / factor)}
              onEnd={controls.axisEnd}
              onReset={controls.onResetTime}
            />
          </>
        )}
        {forecastNote && (
          <View
            pointerEvents="box-none"
            style={{
              position: "absolute",
              left: 6,
              bottom: TIME_AXIS + 4,
              maxWidth: plotW - 12,
            }}
          >
            {forecastNote}
          </View>
        )}
      </PointerArea>
    </View>
  );
}

/** An axis to drag: the price scale or the bars stretch. A double click puts it back. */
function AxisStrip({
  axis,
  domain,
  style,
  onStart,
  onDrag,
  onEnd,
  onReset,
}: {
  axis: "time" | "price";
  /** The price scale on screen; a drag works from the one it started on. */
  domain: PriceDomain;
  style: ViewStyle;
  onStart: () => void;
  onDrag: (factor: number, from: PriceDomain) => void;
  onEnd: () => void;
  onReset: () => void;
}) {
  const drag = useRef<{
    origin: number;
    domain: PriceDomain;
    moved: boolean;
  } | null>(null);
  const tapped = useRef(0);
  const at = (e: GestureResponderEvent) =>
    axis === "time" ? e.nativeEvent.pageX : e.nativeEvent.pageY;
  return (
    <View
      style={[{ position: "absolute" }, style]}
      onStartShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => {
        drag.current = { origin: at(e), domain, moved: false };
        onStart();
      }}
      onResponderMove={(e) => {
        const from = drag.current;
        if (!from) return;
        const distance = at(e) - from.origin;
        if (!from.moved && Math.abs(distance) < 4) return;
        from.moved = true;
        onDrag(
          Math.exp(Math.min(Math.max(distance * AXIS_DRAG_ZOOM_PER_PX, -8), 8)),
          from.domain,
        );
      }}
      onResponderRelease={(e) => {
        const moved = drag.current?.moved;
        drag.current = null;
        onEnd();
        if (moved) return;
        const now = e.nativeEvent.timestamp;
        // macOS's default double-click interval.
        if (now - tapped.current < 500) {
          tapped.current = 0;
          onReset();
        } else tapped.current = now;
      }}
      onResponderTerminate={() => {
        drag.current = null;
        onEnd();
      }}
    />
  );
}

/** The native pointer view where the build has one, otherwise a plain view. */
function PointerArea({
  enabled,
  children,
  style,
  ...events
}: ChartPointerProps & { enabled: boolean }) {
  return enabled && ChartPointerView ? (
    <ChartPointerView style={style} {...events}>
      {children}
    </ChartPointerView>
  ) : (
    <View style={style}>{children}</View>
  );
}

/** The Web's KDJ / MACD / RSI strip under the time axis, sharing the price chart's window. */
export function OscillatorPane({
  bars,
  kind,
  onChange,
  view,
  shift,
  origin,
  active,
  onActive,
  height: HEIGHT = 92,
  width: knownWidth,
  dense = false,
}: {
  bars: PriceBar[];
  kind: Oscillator;
  onChange: (next: Oscillator | null) => void;
  view: ChartWindowView;
  shift?: Animated.Value;
  origin?: number;
  active: number | null;
  onActive: (index: number | null) => void;
  /** Plot height; the tab row above it adds 28pt. */
  height?: number;
  width?: number;
  /** Wide windows name the parameters beside the tabs. */
  dense?: boolean;
}) {
  const t = useTheme();
  const text = useText();
  const { level, resolve } = useChartColors();
  const [measuredWidth, setWidth] = useState(0);
  const width = knownWidth ?? measuredWidth;
  const data = useMemo(() => {
    const closes = bars.map((b) => b.close);
    if (kind === "rsi")
      return {
        lines: [
          {
            name: "RSI",
            values: rsi(closes),
            color: resolve(indicatorMeta.ema20.color),
          },
        ],
        histogram: null,
      };
    if (kind === "macd") {
      const v = macd(closes);
      return {
        lines: [
          {
            name: "DIF",
            values: v.dif,
            color: resolve(indicatorMeta.ema50.color),
          },
          { name: "DEA", values: v.dea, color: level },
        ],
        histogram: v.histogram,
      };
    }
    const v = kdj(bars);
    return {
      lines: [
        { name: "K", values: v.k, color: resolve(indicatorMeta.ema50.color) },
        { name: "D", values: v.d, color: level },
        { name: "J", values: v.j, color: resolve(indicatorMeta.ema20.color) },
      ],
      histogram: null as Series | null,
    };
  }, [bars, kind, level, resolve]);
  const first = Math.max(0, Math.floor(view.start));
  const last = Math.min(bars.length - 1, Math.ceil(view.end) - 1);
  const plotW = Math.max(width - AXIS, 1);
  const slot = plotW / Math.max(view.end - view.start, 1);
  const buffer = shift ? Math.ceil(panBuffer(plotW) / slot) : 0;
  const fromBar = Math.max(0, first - buffer);
  const toBar = Math.min(bars.length - 1, last + buffer);
  const x = (i: number) => (i - view.start + 0.5) * slot;
  const values: number[] = [];
  for (let i = first; i <= last; i++) {
    for (const l of data.lines)
      if (l.values[i] != null) values.push(l.values[i]!);
    if (data.histogram?.[i] != null) values.push(data.histogram[i]!);
  }
  const max = Math.max(kind === "macd" ? 0 : 100, ...values);
  const min = Math.min(0, ...values);
  const pad = 6;
  const y = (v: number) =>
    pad + ((max - v) / (max - min || 1)) * (HEIGHT - pad * 2);
  const selected = active ?? last;
  const thresholds =
    kind === "macd" ? [0] : kind === "rsi" ? [30, 70] : [20, 80];
  const pathOf = (vals: Series) => {
    let d = "";
    let pen = false;
    for (
      let i = Math.max(fromBar - 1, 0);
      i <= Math.min(toBar + 1, bars.length - 1);
      i++
    ) {
      const v = vals[i];
      if (v == null) {
        pen = false;
        continue;
      }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    }
    return d;
  };
  const histogramPath = (series: Series, up: boolean) => {
    let d = "";
    const w = Math.max(1, slot * 0.6).toFixed(2);
    for (let i = fromBar; i <= toBar; i++) {
      const v = series[i];
      if (v == null || v >= 0 !== up) continue;
      const top = Math.min(y(v), y(0)).toFixed(2);
      const tall = Math.max(1, Math.abs(y(v) - y(0))).toFixed(2);
      d += `M${(x(i) - slot * 0.3).toFixed(2)},${top}h${w}v${tall}h-${w}Z`;
    }
    return d;
  };
  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", height: 28 }}>
        {(["kdj", "macd", "rsi"] as const).map((value) => (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityState={{ selected: kind === value }}
            accessibilityLabel={oscillatorLabels[value]}
            onPress={() => onChange(value)}
            hitSlop={8}
            style={{
              height: 28,
              paddingHorizontal: 8,
              justifyContent: "center",
            }}
          >
            <View
              style={{
                borderBottomWidth: 2,
                borderBottomColor: kind === value ? t.text : "transparent",
              }}
            >
              <Copy
                size={13}
                bold={kind === value}
                muted={kind !== value}
                localize={false}
              >
                {value.toUpperCase()}
              </Copy>
            </View>
          </Pressable>
        ))}
        <View
          style={{
            flex: 1,
            flexDirection: "row",
            flexWrap: "wrap",
            columnGap: 8,
            paddingLeft: 4,
          }}
        >
          {dense && (
            <Copy size={11} muted localize={false}>
              {oscillatorLabels[kind]}
            </Copy>
          )}
          {data.lines.map((l) => (
            <Copy key={l.name} size={11} localize={false} color={l.color}>
              {`${l.name} ${l.values[selected]?.toFixed(2) ?? "—"}`}
            </Copy>
          ))}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={text("隐藏副图")}
          onPress={() => onChange(null)}
          hitSlop={8}
          style={{
            width: 32,
            height: 28,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <SymbolView name="xmark" size={13} tintColor={t.secondary} />
        </Pressable>
      </View>
      <View
        style={{ height: HEIGHT }}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onResponderGrant={(e) => {
          const px = e.nativeEvent.locationX;
          onActive(
            px > plotW
              ? null
              : Math.max(
                  first,
                  Math.min(Math.floor(view.start + px / slot), last),
                ),
          );
        }}
        onResponderMove={(e) => {
          const px = e.nativeEvent.locationX;
          onActive(
            px > plotW
              ? null
              : Math.max(
                  first,
                  Math.min(Math.floor(view.start + px / slot), last),
                ),
          );
        }}
        onResponderTerminationRequest={() => true}
      >
        {!!width && (
          <PlotSurface
            width={width}
            height={HEIGHT}
            shift={shift}
            origin={origin}
            stamp={[bars, kind, view.start, view.end, t, level]}
            grid={thresholds.map((v) => (
              <G key={v}>
                <Line
                  x1={0}
                  x2={plotW}
                  y1={y(v)}
                  y2={y(v)}
                  stroke={t.border}
                  strokeDasharray="3,3"
                />
                <SvgText
                  x={plotW + 8}
                  y={y(v) + 4}
                  fontSize={10}
                  fill={t.secondary}
                >
                  {String(v)}
                </SvgText>
              </G>
            ))}
          >
            {data.histogram &&
              [true, false].map((up) => {
                const d = histogramPath(data.histogram!, up);
                return (
                  !!d && (
                    <Path
                      key={String(up)}
                      d={d}
                      fill={up ? t.chartUp : t.chartDown}
                      opacity={0.55}
                    />
                  )
                );
              })}
            {data.lines.map((l) => (
              <Path
                key={l.name}
                d={pathOf(l.values)}
                stroke={l.color}
                strokeWidth={1.25}
                fill="none"
              />
            ))}
          </PlotSurface>
        )}
        {active !== null && active >= first && active <= last && (
          <DashedLine
            vertical
            length={HEIGHT}
            color={t.secondary}
            x={x(active) - 0.5}
            y={0}
          />
        )}
      </View>
    </View>
  );
}
