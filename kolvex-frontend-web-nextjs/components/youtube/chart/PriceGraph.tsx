"use client";

/**
 * PriceGraph — the one stock line graph of Kolvex.
 *
 * Image 1 (what this replaces) drew a heavy 2.5px single-colour line, no fill, a boxed axis, six-plus
 * crowded date labels and a legend line under the plot. This follows the Finsepa / Apple-Stocks
 * reference instead: a quiet plot with no left axis and no frame, a soft gradient area under a
 * ~2px line, a faint dashed baseline at the price the window opened at, a right-hand axis with
 * small numerals, one quiet floating tag on the peak, the current price as a filled pill on the
 * axis, three or four short date labels and nothing else.
 *
 * The graph owns its controls so both hosts behave the same:
 *  - a range bar (`1D 1W 1M 3M 6M YTD 1Y 5Y All` + a custom chip) that shows ONLY the chosen
 *    window, with a short crossfade between the old and the new path (≤190ms) on change;
 *  - zoom (⌘/Ctrl + wheel, two-finger pinch) and pan (horizontal drag) with a double-click / double-tap
 *    reset; "Reset zoom" appears only while the view is modified;
 *  - scrub on hover or touch: a dashed guide, a dot on the line and a small pill tooltip that stays
 *    inside the plot;
 *  - creator-call triangles above / below the bar (▲ bullish, ▼ bearish, · neutral, with a count).
 *
 * Compact mode opens the advanced chart only from its "Advanced" button; the plot itself just
 * pans and scrubs. Advanced mode is a `role="slider"` the host
 * keyboard-scrubs through `activeIndex` / `onActiveChange`, and hosts candlesticks through
 * `renderPlot`, a drawing overlay, an oscillator pane and its own toolbar through the slots below.
 *
 * Exports used by the advanced chart, the oscillator pane and the drawing layer:
 *  - `PriceGraph` (default) — see `PriceGraphProps`;
 *  - `graphGeometry({ bars, times, view, width, height, intraday, interval, timeAxis, topPad })`;
 *  - `defaultGraphView({ count, times, rangeStart, anchor })` — the window a host starts from;
 *  - `GraphGeometry` — px columns plus `xOf / yOf / indexAt / timeAt / priceAt / toPx / barsBetween`.
 * Colors come from `rgb(var(--chart-up))` (green) and `rgb(var(--chart-down))` (red/orange).
 */

import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { LocateFixed, Maximize2, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { snapCrosshair, type CrosshairSnap, type ZoomAnchor } from "@/lib/chart/settings";
import { Skeleton } from "@/components/ui/skeleton";
import { InfoTip } from "@/components/ui/info-tip";
import { cn } from "@/lib/utils";
import { formatChangePercent, formatPrice, type PriceBar, type StockQuote } from "@/lib/stockApi";
import { latestChartQuote, sessionLabel } from "@/lib/chart/quote";
import { windowStartFor } from "@/lib/chart/range";
import {
  GRAPH_AXIS_WIDTH,
  GRAPH_MIN_BARS,
  GRAPH_TIME_AXIS,
  GRAPH_TOP_PAD,
  clampGraphView,
  advancedPriceTickValues,
  dateTickIndices,
  graphPanBounds,
  priceDomain,
  priceTickValues,
  viewForRange,
  zoomGraphView,
  zoomPriceDomain,
  type GraphView,
  type PriceRangeKey,
} from "@/lib/chart/graph";
import type { Anchor } from "../chartDrawings";
import type { StrengthTone } from "../strength";
import { callGroupAt, mergeNearbyCalls, type CallCounts } from "@/lib/chart/calls";
import { eventBadges, type BarEvents } from "@/lib/chart/events";
import { EventBadge } from "./ChartEvents";
import { CallMarker, ExtremeTag, PriceTag } from "./ChartMarkers";
import PlotCanvas, { type CanvasPainter } from "./PlotCanvas";
import {
  SPRING_RESPONSE,
  VelocityTracker,
  animateSpring,
  projectRelease,
  rubberBandClamp,
  type SpringAnimation,
} from "@/lib/motion/spring";
import { Button } from "@/components/ui/button";

type Translate = (key: string, params?: Record<string, string>) => string;
export type GraphMode = "compact" | "advanced";
export type PriceRangeOption = { value: PriceRangeKey; label: string; disabled?: boolean };
export type { GraphView, PriceRangeKey };

/** Wheel-zoom strength per px of trackpad scroll. */
const ZOOM_PER_PX = 0.0015;
const AXIS_DRAG_ZOOM_PER_PX = 0.006;
const DRAG_THRESHOLD = 5;
/** One date label per this many px of plot, capped at four. */
const BARS_PER_LABEL = 84;
const FADE_MS = 190;
/** Event badges closer than this many px merge into one with a count. */
const EVENT_MIN_GAP = 26;
const AXIS_BLOCK = { x: 0, y: 0, w: GRAPH_AXIS_WIDTH, h: 0 };
type PriceDomain = ReturnType<typeof priceDomain>;
type ScaleAxis = "time" | "price";

function scaleAxisAt(target: EventTarget | null): ScaleAxis | null {
  const axis =
    target instanceof Element
      ? target.closest<HTMLElement>("[data-scale-axis]")?.dataset.scaleAxis
      : undefined;
  return axis === "time" || axis === "price" ? axis : null;
}

const toneColor: Record<StrengthTone, string> = {
  positive: "rgb(var(--chart-up))",
  negative: "rgb(var(--chart-down))",
  neutral: "rgb(var(--foreground) / 0.55)",
};

/* ------------------------------------------------------------------ geometry */

export interface GraphGeometry {
  width: number;
  height: number;
  /** Plot columns: `width - axisBlock.w` (the right axis is reserved). */
  plotWidth: number;
  /** Plot rows: `height - (timeAxis ?? GRAPH_TIME_AXIS)`. */
  plotHeight: number;
  /** Top of the price scale, inside the plot. */
  priceTop: number;
  /** Bottom of the price scale, inside the plot (the time axis row follows). */
  priceBottom: number;
  /** Width of the right price axis (GRAPH_AXIS_WIDTH). */
  axisWidth: number;
  /** Rows reserved under the plot for date labels (GRAPH_TIME_AXIS). */
  timeAxis: number;
  /** Box handed to ChartDrawingLayer: plot columns × price rows. */
  axisBlock: { x: number; y: number; w: number; h: number };
  view: GraphView;
  /** Highest visible value on the price scale. */
  priceHigh: number;
  /** Lowest visible value on the price scale. */
  priceLow: number;
  count: number;
  /** First / last whole bar inside the view (inclusive). */
  firstIndex: number;
  lastIndex: number;
  xOf: (index: number) => number;
  yOf: (price: number) => number;
  indexAt: (time: number) => number;
  timeAt: (index: number) => number;
  priceAt: (y: number) => number;
  /** Drawing anchor (time × price) to plot px. */
  toPx: (anchor: Anchor) => { x: number; y: number };
  /** Whole bars between two drawing anchors. */
  barsBetween: (a: Anchor, b: Anchor) => number;
}

/**
 * Pixel geometry shared by the line graph, the advanced candlesticks, indicators, the oscillator
 * pane and the drawing layer. The price scale is driven by the visible window; for daily, weekly
 * and monthly bars it spans the visible `close` values, otherwise the visible `high`/`low`.
 */
export function graphGeometry({
  bars,
  times,
  view,
  width,
  height,
  intraday = false,
  interval = "1d",
  timeAxis = GRAPH_TIME_AXIS,
  topPad = GRAPH_TOP_PAD,
  priceExtent = null,
  priceDomainOverride = null,
}: {
  bars: PriceBar[] | null | undefined;
  /** `Date.parse(bar.date)` per bar; parsed from `bars` when omitted. */
  times?: number[];
  view: GraphView;
  width: number;
  height: number;
  intraday?: boolean;
  interval?: string;
  timeAxis?: number;
  topPad?: number;
  /** Prices outside the bars the scale must still fit (forecast band). */
  priceExtent?: { lo: number; hi: number } | null;
  priceDomainOverride?: PriceDomain | null;
}): GraphGeometry {
  const list = bars || [];
  const count = list.length;
  const stamps = times && times.length === count ? times : list.map((bar) => Date.parse(bar.date));
  const plotWidth = Math.max(width - GRAPH_AXIS_WIDTH, 1);
  const plotHeight = Math.max(height - timeAxis, 1);
  const span = Math.max(view.end - view.start, 1e-6);
  const slot = plotWidth / span;

  const closeOnly = interval === "1d" || interval === "1wk" || interval === "1mo";
  const firstIndex = Math.max(Math.floor(view.start), 0);
  const lastIndex = Math.min(Math.ceil(view.end) - 1, count - 1);
  const domain =
    priceDomainOverride ?? priceDomain(list, count ? view : { start: 0, end: 1 }, priceExtent);
  let priceHigh = -Infinity;
  let priceLow = Infinity;
  for (let index = firstIndex; index <= lastIndex; index++) {
    const bar = list[index];
    if (!bar) continue;
    priceHigh = Math.max(priceHigh, closeOnly ? bar.close : bar.high);
    priceLow = Math.min(priceLow, closeOnly ? bar.close : bar.low);
  }
  if (priceDomainOverride || !Number.isFinite(priceHigh) || priceHigh <= priceLow) {
    priceHigh = domain.hi;
    priceLow = domain.lo;
  }
  const priceTop = topPad;
  const priceBottom = Math.max(plotHeight - Math.max(topPad * 0.5, 8), priceTop + 1);
  const yOf = (price: number) =>
    priceTop + ((domain.hi - price) / (domain.hi - domain.lo)) * (priceBottom - priceTop);
  const priceAt = (y: number) =>
    domain.hi - ((y - priceTop) / (priceBottom - priceTop)) * (domain.hi - domain.lo);
  const xOf = (index: number) => (index - view.start + 0.5) * slot;

  const msPerBar = count > 1 ? (stamps[count - 1] - stamps[0]) / (count - 1) : 86_400_000;
  const indexAt = (time: number) => {
    if (!count) return 0;
    if (time <= stamps[0]) return (time - stamps[0]) / msPerBar;
    if (time >= stamps[count - 1]) return count - 1 + (time - stamps[count - 1]) / msPerBar;
    let low = 0;
    let high = count - 1;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (stamps[middle] <= time) low = middle;
      else high = middle;
    }
    return low + (time - stamps[low]) / (stamps[high] - stamps[low] || 1);
  };
  const timeAt = (index: number) => {
    if (!count) return 0;
    if (index <= 0 || count < 2) return stamps[0] + index * msPerBar;
    if (index >= count - 1) return stamps[count - 1] + (index - count + 1) * msPerBar;
    const base = Math.floor(index);
    return stamps[base] + (index - base) * (stamps[base + 1] - stamps[base]);
  };

  return {
    width,
    height,
    plotWidth,
    plotHeight,
    priceTop,
    priceBottom,
    axisWidth: GRAPH_AXIS_WIDTH,
    timeAxis,
    axisBlock: { ...AXIS_BLOCK, w: plotWidth, h: Math.max(priceBottom, 1) },
    view,
    priceHigh,
    priceLow,
    count,
    firstIndex,
    lastIndex,
    xOf,
    yOf,
    indexAt,
    timeAt,
    priceAt,
    toPx: (anchor: Anchor) => ({ x: xOf(indexAt(anchor.time)), y: yOf(anchor.price) }),
    barsBetween: (a: Anchor, b: Anchor) => Math.round(indexAt(b.time) - indexAt(a.time)),
  };
}

/**
 * The view a host starts from before the user zooms or pans.
 *
 * - `anchor` (a saved snapshot or an opinion window) shows that window plus `anchor.barsChange`
 *   bars of context on both sides — unless `anchorWins` is false and the range should win.
 * - otherwise the `rangeStart` (ms) window is shown: exactly its bars, extended backwards to
 *   GRAPH_MIN_BARS when the window holds fewer.
 * `range` is accepted so hosts can pass their range key through; the window itself always comes
 * from `rangeStart` (use `rangeWindowStart(range, lastBarTime)` when it is not known yet).
 * Returns `null` for fewer than three loaded bars, so the host keeps its own default.
 */
export function defaultGraphView({
  count,
  times,
  rangeStart = null,
  range: _range,
  anchor = null,
  anchorWins = true,
  minBars = GRAPH_MIN_BARS,
}: {
  count: number;
  times: number[];
  /** Window start in ms; `null`/`undefined` shows every loaded bar. */
  rangeStart?: number | null;
  /** Range key, for hosts that pass it alongside `rangeStart`; does not change the result. */
  range?: PriceRangeKey;
  /** Explicit [start, end] window in ms plus optional context bars. */
  anchor?: { start: number; end: number; barsChange?: number } | null;
  /** When false the range wins over `anchor`. */
  anchorWins?: boolean;
  minBars?: number;
}): GraphView | null {
  if (count < 3) return null;
  if (anchor && anchorWins) return viewForRange({ count, times, kind: "anchor", anchor, minBars });
  return viewForRange({ count, times, kind: "range", rangeStart, minBars });
}

/**
 * Window start (ms) for a range key, measured back from the last bar; `null` = every loaded bar.
 * The advanced chart's rule, so both charts open a range on the same first bar.
 */
export function rangeWindowStart(range: PriceRangeKey, lastBarTime: number): number | null {
  return windowStartFor(range, lastBarTime);
}

/* ------------------------------------------------------------------ helpers */

const reducedMotion = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const axisNumber = (value: number) =>
  value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Never hand `Intl` a placeholder: a missing i18n key resolves to itself and would throw. */
function safeLocale(locale: string | undefined) {
  if (!locale || !/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(locale)) return "en-US";
  try {
    return new Intl.DateTimeFormat(locale).resolvedOptions().locale;
  } catch {
    return "en-US";
  }
}

function shortDate(date: string, locale: string) {
  const [year, month, day] = date.split("-").map(Number);
  const local = new Date(year, (month || 1) - 1, day || 1);
  if (!Number.isFinite(local.getTime())) return date;
  return new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }).format(local);
}

function tickLabel(bar: PriceBar, intraday: boolean, interval: string, locale: string) {
  const date = bar.date.slice(0, 10);
  const [year, month, day] = date.split("-").map(Number);
  const local = new Date(year, (month || 1) - 1, day || 1);
  // Intraday bars carry the exchange's local time and offset.
  if (intraday) return bar.date.slice(11, 16);
  if (interval === "1wk" || interval === "1mo") {
    return new Intl.DateTimeFormat(locale, { year: "2-digit", month: "short" }).format(local);
  }
  return shortDate(date, locale);
}

/* -------------------------------------------------------------------- props */

export interface PriceGraphProps {
  mode: GraphMode;
  /** Height classes for the plot box, e.g. `h-[16.25rem] sm:h-[20rem]` (workspace `h-[20rem] sm:h-[26.25rem]`). */
  heightClass: string;
  bars: PriceBar[] | null;
  quote?: StockQuote | null;
  quoteEnabled?: boolean;
  extendedHours?: boolean;
  quoteLoading?: boolean;
  quoteError?: boolean;
  onQuoteRetry?: () => void;
  historyStale?: boolean;
  loading?: boolean;
  /** New bars are loading while the previous ones stay on screen (range / interval switch). */
  refreshing?: boolean;
  error?: boolean;
  onRetry?: () => void;
  /** Controlled horizontal window (bars); `null` = "the selected range's own window". */
  view: GraphView | null;
  onViewChange: (view: GraphView | null) => void;
  range: PriceRangeKey;
  onRangeChange: (range: PriceRangeKey) => void;
  /** Custom (date picker) state, owned by the host; the host renders the picker itself. */
  rangeOpen?: boolean;
  onRangeOpenChange?: (open: boolean) => void;
  rangeOptions: PriceRangeOption[];
  /** Label of the active window for the custom chip, e.g. "Sep 26 – Oct 30". */
  rangeLabel?: string;
  /** Window start (ms) of `range`; omitted derives it from `range` + the last bar, `null` = all bars. */
  rangeStart?: number | null;
  calls?: Map<number, CallCounts>;
  showCalls?: boolean;
  /** Earnings and rating changes, badged along the bottom of the plot. */
  events?: ReadonlyMap<number, BarEvents>;
  /** Advanced: what happened on the active bar, added to the slider's value text. */
  activeNote?: string;
  /** Host content for the active bar popover (market events); the price pill is always drawn. */
  renderEventPopover?: (index: number) => ReactNode;
  activeIndex: number | null;
  onActiveChange: (index: number | null) => void;
  onOpenAdvanced?: () => void;
  /** A plot tap or Enter selects a bar, while a drag still pans. */
  onPickBar?: (index: number) => void;
  /**
   * A plot tap or Enter reports the bars behind the creator-call marker it hit, `null` for none.
   * `onPickBar` takes precedence.
   */
  onPickCalls?: (bars: number[] | null, plot: HTMLElement) => void;
  /** Content above the drawing surface, in the normal layout flow. */
  plotHeader?: ReactNode;
  /** Absolutely positioned nodes inside the plot box. */
  overlay?: ReactNode;
  /** Drawing layer rendered inside the plot, clipped to the plot box. */
  drawingLayer?: ReactNode | ((geometry: GraphGeometry) => ReactNode);
  /** Advanced: drawing tools may claim a pointer before it starts a graph gesture. */
  drawingInteraction?: {
    onPointerDown: (event: PointerEvent<HTMLDivElement>, geometry: GraphGeometry) => boolean;
    onPointerMove: (event: PointerEvent<HTMLDivElement>, geometry: GraphGeometry) => void;
    onPointerUp: (event: PointerEvent<HTMLDivElement>, geometry: GraphGeometry) => void;
    onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  };
  /** Advanced: candles / indicators on the shared geometry, drawn instead of the close line. */
  renderPlot?: (geometry: GraphGeometry) => ReactNode;
  /** Advanced: bitmap layer under `renderPlot` (candles, volume); it also takes over the grid. */
  renderCanvas?: CanvasPainter;
  /** Rendered under the time axis (advanced: oscillator pane). */
  subPane?: ReactNode;
  /** Sits at the end of the range row (the interval pill), Robinhood-style. */
  rangeTrailing?: ReactNode;
  /** Controls placed in the graph's control row before the range bar. */
  leadingControls?: ReactNode;
  /** Controls placed in the graph's control row after the range bar. */
  trailingControls?: ReactNode;
  /** Called with the geometry after every resize / view / data change (drawing host hooks). */
  onGeometry?: (geometry: GraphGeometry) => void;
  /** Prices outside the bars the scale must still fit (forecast band). */
  priceExtent?: { lo: number; hi: number } | null;
  /** Advanced: an explicit price scale shared with chart drawings and indicators. */
  priceDomainOverride?: PriceDomain | null;
  onPriceDomainChange?: (domain: PriceDomain | null) => void;
  formatDate: (date: string) => string;
  t: Translate;
  symbol: string;
  interval?: string;
  intraday?: boolean;
  /** Inline popover for the active bar; only rendered when `renderEventPopover` is absent. */
  eventsAt?: (index: number) => ReactNode;
  /** Shown right after the change percent, e.g. "所选区间". */
  rangeChangeLabel?: string;
  /** Accessible name of the range bar; defaults to `youtubeOpinions.graph.rangeLabel`. */
  rangeAriaLabel?: string;
  /** Accessible name of the plot in compact mode; defaults to `youtubeOpinions.graph.plotLabel`. */
  plotAriaLabel?: string;
  /** Small leading line in the header (symbol / company); optional. */
  headerLabel?: ReactNode;
  /** Crossfade the line on range change; defaults to on (`prefers-reduced-motion` still wins). */
  animate?: boolean;
  /** Advanced: wheel / button zoom keeps the cursor or the right edge fixed. */
  zoomAnchor?: ZoomAnchor;
  /** Advanced: the crosshair's horizontal line follows the pointer or snaps to the bar. */
  crosshairSnap?: CrosshairSnap;
}

/* ---------------------------------------------------------------- component */

export default function PriceGraph({
  mode,
  heightClass,
  bars,
  quote,
  quoteEnabled = false,
  extendedHours = false,
  quoteLoading = false,
  quoteError = false,
  onQuoteRetry,
  historyStale = false,
  loading = false,
  refreshing = false,
  error = false,
  onRetry,
  view,
  onViewChange,
  range,
  onRangeChange,
  rangeOpen = false,
  onRangeOpenChange,
  rangeOptions,
  rangeLabel,
  rangeStart,
  calls,
  showCalls = true,
  events,
  activeNote,
  renderEventPopover,
  activeIndex,
  onActiveChange,
  onOpenAdvanced,
  onPickBar,
  onPickCalls,
  plotHeader,
  overlay,
  drawingLayer,
  drawingInteraction,
  renderPlot,
  renderCanvas,
  subPane,
  rangeTrailing,
  leadingControls,
  trailingControls,
  onGeometry,
  priceExtent = null,
  priceDomainOverride = null,
  onPriceDomainChange,
  formatDate,
  t,
  symbol,
  interval = "1d",
  intraday = false,
  eventsAt,
  rangeChangeLabel,
  rangeAriaLabel,
  plotAriaLabel,
  headerLabel,
  animate = true,
  zoomAnchor = "cursor",
  crosshairSnap = "off",
}: PriceGraphProps) {
  const advanced = mode === "advanced";
  const clipId = `pricegraph-clip-${useId().replace(/:/g, "")}`;
  const gradientId = `pricegraph-area-${useId().replace(/:/g, "")}`;
  const plotRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [dragging, setDragging] = useState(false);
  const [draggingAxis, setDraggingAxis] = useState<ScaleAxis | null>(null);
  const axisGesture = useRef<{
    axis: ScaleAxis;
    pointer: number;
    origin: number;
    view: GraphView;
    domain: PriceDomain;
    referenceSpan: number;
    moved: boolean;
  } | null>(null);
  /** Advanced crosshair: the pointer inside the plot, in plot pixels. */
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  const [fading, setFading] = useState<{ bars: PriceBar[]; view: GraphView } | null>(null);
  const gesture = useRef<
    | { kind: "pan"; x: number; moved: boolean; view: GraphView; last: number }
    | { kind: "pinch"; distance: number; mid: number; view: GraphView }
    | null
  >(null);
  /** Release velocity of a pan, in bars per second. */
  const tracker = useRef(new VelocityTracker());
  /** The spring that carries a released pan to rest (or back inside the data). */
  const settling = useRef<SpringAnimation | null>(null);
  /** Unclamped start while a trackpad scroll is pushing past an edge, and its settle timer. */
  const wheelPan = useRef<{ raw: number; timer: number } | null>(null);
  const drawingPointer = useRef<number | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const lastSnapshot = useRef<{ key: string; bars: PriceBar[]; view: GraphView } | null>(null);
  const rangeKey = `${range}|${bars?.length ?? 0}`;

  const count = bars?.length ?? 0;
  const times = useMemo(() => (bars || []).map((bar) => Date.parse(bar.date)), [bars]);
  const locale = safeLocale(t("common.intlLocale"));

  /* plot box size */
  useEffect(() => {
    const box = plotRef.current;
    if (!box) return;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      const height = entry.contentRect.height;
      setSize((previous) =>
        previous.width === width && previous.height === height ? previous : { width, height },
      );
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, [error]);

  /* the window the range asks for */
  const requestedStart = useMemo(() => {
    if (rangeStart !== undefined) return rangeStart;
    if (!count || !times.length || !Number.isFinite(times[count - 1])) return null;
    return rangeWindowStart(range, times[count - 1]);
  }, [rangeStart, range, count, times]);

  const defaultView = useMemo<GraphView | null>(() => {
    if (!count) return { start: 0, end: 1 };
    return defaultGraphView({ count, times, rangeStart: requestedStart });
  }, [count, times, requestedStart]);
  const current = useMemo<GraphView>(
    () => view || defaultView || { start: 0, end: Math.max(count, 1) },
    [view, defaultView, count],
  );
  /** The "Reset zoom" affordance; ±0.5 bars of slack absorbs float drift. */
  const modified = Boolean(
    priceDomainOverride ||
    (defaultView &&
      view &&
      (Math.abs(view.start - defaultView.start) > 0.5 ||
        Math.abs(view.end - defaultView.end) > 0.5)),
  );

  const automaticDomain = useMemo(
    () => priceDomain(bars ?? [], current, priceExtent),
    [bars, current, priceExtent],
  );
  const activeDomain = priceDomainOverride ?? automaticDomain;
  const referencePriceSpan = automaticDomain.hi - automaticDomain.lo;
  const geometry = useMemo(
    () =>
      graphGeometry({
        bars,
        times,
        view: current,
        width: size.width,
        height: size.height,
        intraday,
        interval,
        topPad: advanced ? GRAPH_TOP_PAD : GRAPH_TOP_PAD - 6,
        priceExtent,
        priceDomainOverride,
      }),
    [
      bars,
      times,
      current,
      size.width,
      size.height,
      intraday,
      interval,
      advanced,
      priceExtent,
      priceDomainOverride,
    ],
  );
  const loaded = Boolean(count && size.width >= 40 && size.height >= 40);
  /**
   * Hosts that draw their own candles / drawings / oscillator align them to this geometry. The
   * geometry object is memoized, so the callback only fires when the box, the data or the view
   * actually change — not on every render.
   */
  const reportedGeometry = useRef<GraphGeometry | null>(null);
  useEffect(() => {
    if (!loaded || reportedGeometry.current === geometry) return;
    reportedGeometry.current = geometry;
    onGeometry?.(geometry);
  }, [geometry, loaded, onGeometry]);

  /* ---------------------------------------------------------------- fading */

  // `lastSnapshot` always holds the last *drawn* frame and the range key it belonged to. When the
  // key changes (new range, or a reload with a different bar count) the old frame is re-drawn for
  // one fade-out; pinning the key keeps the following zoom / pan renders from refiring the fade.
  useEffect(() => {
    if (!animate || !loaded || !bars) return;
    const previous = lastSnapshot.current;
    lastSnapshot.current = { key: rangeKey, bars, view: current };
    if (!previous || previous.key === rangeKey || !previous.bars.length || reducedMotion()) return;
    setFading({ bars: previous.bars, view: previous.view });
    const timer = window.setTimeout(() => setFading(null), FADE_MS);
    return () => window.clearTimeout(timer);
    // Only a range / reload change crossfades, not zoom or pan.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rangeKey, loaded, animate]);

  /* ---------------------------------------------------------------- views */

  /**
   * Gestures fire faster than React paints (a trackpad sends several wheel events per frame).
   * Each step builds on `liveView` — the latest view asked for, not the last one rendered — so
   * no step is lost, and `queueView` hands React at most one view per animation frame.
   */
  const liveView = useRef<GraphView>(current);
  const queuedView = useRef<{ view: GraphView | null } | null>(null);
  const viewFrame = useRef(0);
  useLayoutEffect(() => {
    if (!queuedView.current) liveView.current = current;
  });
  useEffect(() => () => cancelAnimationFrame(viewFrame.current), []);
  const queueView = (next: GraphView | null) => {
    queuedView.current = { view: next };
    if (next) liveView.current = next;
    if (viewFrame.current) return;
    viewFrame.current = requestAnimationFrame(() => {
      viewFrame.current = 0;
      const queued = queuedView.current;
      queuedView.current = null;
      if (queued) onViewChange(queued.view);
    });
  };
  const commit = (next: GraphView) => queueView(clampGraphView(next, count));
  const zoomBy = (factor: number, anchorRatio: number) => {
    if (!count) return;
    const anchor = advanced && zoomAnchor === "right" ? 1 : anchorRatio;
    commit(zoomGraphView(liveView.current, factor, Math.min(Math.max(anchor, 0), 1), count));
  };
  const panBy = (bars: number) => {
    if (!count) return;
    const base = liveView.current;
    commit({ start: base.start + bars, end: base.end + bars });
  };
  const resetAxis = (axis?: ScaleAxis) => {
    stopSettling();
    if (axis !== "price") {
      cancelAnimationFrame(viewFrame.current);
      viewFrame.current = 0;
      queuedView.current = null;
      onViewChange(null);
    }
    if (axis !== "time") onPriceDomainChange?.(null);
    onActiveChange(null);
  };
  const resetView = () => resetAxis();
  const zoomPriceBy = (factor: number, ratio: number) => {
    onPriceDomainChange?.(zoomPriceDomain(activeDomain, factor, ratio, referencePriceSpan));
  };

  /* -------------------------------------------------------------- physics */

  // Pans past the data stretch with a rubber band instead of stopping dead, and a release keeps
  // the hand's speed: a critically damped spring (lib/motion/spring.ts) carries the view to where
  // the flick would come to rest, clamped to the data, so a hard flick into an edge springs back.
  function stopSettling() {
    settling.current?.stop();
    settling.current = null;
    if (wheelPan.current) window.clearTimeout(wheelPan.current.timer);
    wheelPan.current = null;
  }
  const showStart = (start: number, span: number) => queueView({ start, end: start + span });
  const elastic = (start: number, span: number) => {
    const { min, max } = graphPanBounds(span, count);
    return rubberBandClamp(start, min, max, span);
  };
  function settle(from: number, span: number, velocity: number) {
    if (!count) return;
    const { min, max } = graphPanBounds(span, count);
    const to = Math.min(Math.max(projectRelease(from, velocity), min), max);
    settling.current?.stop();
    settling.current = animateSpring({
      from,
      to,
      velocity,
      response: SPRING_RESPONSE.gentle,
      precision: Math.max(span * 1e-4, 1e-3),
      onUpdate: (value) => showStart(rubberBandClamp(value, min, max, span), span),
      onComplete: () => {
        settling.current = null;
      },
    });
  }
  // A new range or data set must not be pushed around by a spring from the old one.
  useEffect(() => stopSettling, [rangeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  /* wheel: horizontal pans, ⌘/Ctrl wheel (pinch) zooms; advanced zooms on a plain wheel too. */
  useEffect(() => {
    const box = plotRef.current;
    if (!box || !loaded) return;
    const onWheel = (event: WheelEvent) => {
      const rect = box.getBoundingClientRect();
      const ratio =
        advanced && zoomAnchor === "right"
          ? 1
          : Math.min(Math.max((event.clientX - rect.left) / geometry.plotWidth, 0), 1);
      const axis = scaleAxisAt(event.target);
      if (axis) {
        event.preventDefault();
        if (axisGesture.current) return;
        stopSettling();
        const delta = event.deltaY || event.deltaX;
        const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? geometry.plotHeight : 1;
        const factor = Math.exp(Math.min(Math.max(delta * units * ZOOM_PER_PX, -2), 2));
        if (axis === "time") zoomBy(factor, ratio);
        else {
          const priceRatio = Math.min(
            Math.max(
              (event.clientY - rect.top - geometry.priceTop) /
                (geometry.priceBottom - geometry.priceTop),
              0,
            ),
            1,
          );
          zoomPriceBy(factor, priceRatio);
        }
        return;
      }
      const base = liveView.current;
      const span = base.end - base.start || 1;
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
        event.preventDefault();
        if (!count) return;
        settling.current?.stop();
        settling.current = null;
        // Trackpad scrolling past an edge stretches, then springs back once the scroll stops.
        const pan = wheelPan.current ?? { raw: base.start, timer: 0 };
        window.clearTimeout(pan.timer);
        pan.raw += (event.deltaX / geometry.plotWidth) * span;
        const shown = elastic(pan.raw, span);
        showStart(shown, span);
        pan.timer = window.setTimeout(() => {
          wheelPan.current = null;
          settle(shown, span, 0);
        }, 140);
        wheelPan.current = pan;
        return;
      }
      if (!advanced && !event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      stopSettling();
      zoomBy(Math.exp(event.deltaY * ZOOM_PER_PX * (event.ctrlKey ? 4 : 1)), ratio);
    };
    box.addEventListener("wheel", onWheel, { passive: false });
    return () => box.removeEventListener("wheel", onWheel);
  });

  /* ------------------------------------------------------------- pointers */

  const indexAtClientX = (clientX: number) => {
    const rect = plotRef.current!.getBoundingClientRect();
    const px = clientX - rect.left;
    const slot = geometry.plotWidth / Math.max(current.end - current.start, 1e-6);
    return { px, index: Math.round(px / slot + current.start - 0.5) };
  };

  const scrub = (clientX: number, clientY: number) => {
    const rect = plotRef.current!.getBoundingClientRect();
    const { px, index } = indexAtClientX(clientX);
    const py = clientY - rect.top;
    const inside = px >= 0 && px <= geometry.plotWidth && py >= 0 && py <= geometry.plotHeight;
    if (!inside || index < 0 || index >= count) {
      if (activeIndex !== null) onActiveChange(null);
      if (pointer) setPointer(null);
      return;
    }
    if (index !== activeIndex) onActiveChange(index);
    if (advanced) setPointer({ x: px, y: py });
  };

  // The crosshair stays under a resting pointer while a pan settles or the view zooms.
  useEffect(() => {
    if (!pointer || !count) return;
    const slot = geometry.plotWidth / Math.max(current.end - current.start, 1e-6);
    const index = Math.round(pointer.x / slot + current.start - 0.5);
    const next = index >= 0 && index < count ? index : null;
    if (next !== activeIndex) onActiveChange(next);
    // Only a view change moves the bar under the pointer; pointer moves already scrub.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, geometry.plotWidth]);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!loaded || drawingPointer.current !== null || axisGesture.current) return;
    const axis = scaleAxisAt(event.target);
    if (axis) {
      if (event.button !== 0 || pointers.current.size || !(event.target instanceof Element)) return;
      stopSettling();
      onActiveChange(null);
      event.target.setPointerCapture(event.pointerId);
      axisGesture.current = {
        axis,
        pointer: event.pointerId,
        origin: axis === "time" ? event.clientX : event.clientY,
        view: current,
        domain: activeDomain,
        referenceSpan: referencePriceSpan,
        moved: false,
      };
      setDraggingAxis(axis);
      return;
    }
    // Catch the view where it is: a touch stops a settling spring, as a finger stops a scroll.
    stopSettling();
    tracker.current.reset();
    if (
      !pointers.current.size &&
      event.button === 0 &&
      drawingInteraction?.onPointerDown(event, geometry)
    ) {
      drawingPointer.current = event.pointerId;
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = Array.from(pointers.current.values());
      const rect = plotRef.current!.getBoundingClientRect();
      gesture.current = {
        kind: "pinch",
        distance: Math.abs(a.x - b.x) || 1,
        mid: Math.min(Math.max(((a.x + b.x) / 2 - rect.left) / geometry.plotWidth, 0), 1),
        view: current,
      };
      return;
    }
    if (event.button !== 0) return;
    if (advanced) event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = {
      kind: "pan",
      x: event.clientX,
      moved: false,
      view: current,
      last: current.start,
    };
    scrub(event.clientX, event.clientY);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!loaded) return;
    const scale = axisGesture.current;
    if (scale) {
      if (scale.pointer !== event.pointerId) return;
      const distance = (scale.axis === "time" ? event.clientX : event.clientY) - scale.origin;
      if (!scale.moved && Math.abs(distance) < DRAG_THRESHOLD) return;
      scale.moved = true;
      const factor = Math.exp(Math.min(Math.max(distance * AXIS_DRAG_ZOOM_PER_PX, -8), 8));
      if (scale.axis === "time") commit(zoomGraphView(scale.view, 1 / factor, 1, count));
      else onPriceDomainChange?.(zoomPriceDomain(scale.domain, factor, 0.5, scale.referenceSpan));
      return;
    }
    if (scaleAxisAt(event.target) && !gesture.current && drawingPointer.current === null) {
      if (activeIndex !== null) onActiveChange(null);
      if (pointer) setPointer(null);
      return;
    }
    if (drawingPointer.current !== null) {
      if (drawingPointer.current === event.pointerId) {
        drawingInteraction?.onPointerMove(event, geometry);
        scrub(event.clientX, event.clientY);
      }
      return;
    }
    if (!gesture.current) drawingInteraction?.onPointerMove(event, geometry);
    if (pointers.current.has(event.pointerId))
      pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const now = gesture.current;
    if (now?.kind === "pinch" && pointers.current.size === 2) {
      const [a, b] = Array.from(pointers.current.values());
      const ratio = now.distance / (Math.abs(a.x - b.x) || 1);
      const base = now.view.end - now.view.start;
      const anchor = now.view.start + base * now.mid;
      commit({
        start: anchor - base * ratio * now.mid,
        end: anchor + base * ratio * (1 - now.mid),
      });
      return;
    }
    scrub(event.clientX, event.clientY);
    if (now?.kind !== "pan") return;
    // Dragging empty plot pans in every mode; drawing tools and drawings claim their own drags
    // first through `drawingInteraction.onPointerDown`.
    const dx = event.clientX - now.x;
    if (!now.moved && Math.abs(dx) < DRAG_THRESHOLD) return;
    now.moved = true;
    setDragging(true);
    const span = now.view.end - now.view.start;
    const slot = geometry.plotWidth / Math.max(span, 1e-6);
    const shown = elastic(now.view.start - dx / slot, span);
    now.last = shown;
    tracker.current.add(shown, event.timeStamp);
    showStart(shown, span);
  };

  const pickCalls = (index: number, x: number) => {
    if (!onPickCalls || !calls || !showCalls) return;
    onPickCalls(callGroupAt(calls, geometry, index, x)?.bars ?? null, plotRef.current!);
  };

  const tapPlot = (event: PointerEvent<HTMLDivElement>) => {
    const { px, index } = indexAtClientX(event.clientX);
    const py = event.clientY - plotRef.current!.getBoundingClientRect().top;
    if (px < 0 || py < 0 || py >= geometry.plotHeight) return;
    if (!onPickBar) pickCalls(index, px);
    else if (px < geometry.plotWidth && index >= 0 && index < count) onPickBar(index);
  };

  const endGesture = (event: PointerEvent<HTMLDivElement>) => {
    if (axisGesture.current?.pointer === event.pointerId) {
      // The latest bar sits against the price axis, which a finger aimed at its marker often hits.
      if (!axisGesture.current.moved && event.type === "pointerup" && !onPickBar) tapPlot(event);
      axisGesture.current = null;
      setDraggingAxis(null);
      return;
    }
    if (drawingPointer.current !== null) {
      if (drawingPointer.current === event.pointerId) {
        drawingPointer.current = null;
        drawingInteraction?.onPointerUp(event, geometry);
      }
      return;
    }
    if (!pointers.current.delete(event.pointerId)) return;
    const now = gesture.current;
    if (now?.kind === "pinch") {
      if (pointers.current.size < 2) gesture.current = null;
      return;
    }
    gesture.current = null;
    setDragging(false);
    if (now?.kind === "pan" && !now.moved && event.type === "pointerup") tapPlot(event);
    if (now?.kind === "pan" && now.moved) {
      // A cancelled pointer has no meaningful speed; it only springs back inside the data.
      const velocity =
        event.type === "pointercancel" ? 0 : tracker.current.velocity(event.timeStamp);
      settle(now.last, now.view.end - now.view.start, velocity);
    }
  };

  const onPointerLeave = (event: PointerEvent<HTMLDivElement>) => {
    if (gesture.current || event.buttons) return;
    if (activeIndex !== null) onActiveChange(null);
    if (pointer) setPointer(null);
  };

  const onPlotDoubleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const axis = scaleAxisAt(event.target);
    if (!count || (onPickBar && !axis)) return;
    resetAxis(axis ?? undefined);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const axis = scaleAxisAt(event.target);
    if (axis) {
      if (event.key === "0") resetAxis(axis);
      else {
        const factor =
          event.key === "+" || event.key === "=" ? 0.8 : event.key === "-" ? 1.25 : null;
        if (factor === null) return;
        stopSettling();
        if (axis === "time") zoomBy(factor, 0.5);
        else zoomPriceBy(factor, 0.5);
      }
      event.preventDefault();
      return;
    }
    drawingInteraction?.onKeyDown(event);
    if (event.defaultPrevented) return;
    const base = activeIndex ?? Math.max(Math.min(geometry.lastIndex, count - 1), 0);
    if (event.key === "Enter" && onPickBar && event.target === plotRef.current && count)
      onPickBar(base);
    else if (event.key === "Enter" && activeIndex !== null && event.target === plotRef.current)
      pickCalls(activeIndex, geometry.xOf(activeIndex));
    else if (event.key === "ArrowLeft") onActiveChange(Math.max(base - 1, 0));
    else if (event.key === "ArrowRight") onActiveChange(Math.min(base + 1, count - 1));
    else if (event.key === "+" || event.key === "=") zoomBy(0.8, 0.5);
    else if (event.key === "-") zoomBy(1.25, 0.5);
    else if (event.key === "0") resetView();
    else if (event.key === "Escape") {
      if (activeIndex === null) return;
      onActiveChange(null);
    } else return;
    event.preventDefault();
  };

  /* -------------------------------------------------------------- data */

  const activeBar = activeIndex === null ? null : bars?.[activeIndex] || null;
  const lastBar = count ? bars![Math.min(geometry.lastIndex, count - 1)] || bars![count - 1] : null;
  const firstBar = count ? bars![Math.min(Math.max(geometry.firstIndex, 0), count - 1)] : null;
  const headerBar = activeBar || lastBar;
  const baseline =
    range === "1D" && quote && Number.isFinite(quote.previousClose) && quote.previousClose! > 0
      ? quote.previousClose!
      : firstBar?.close;
  const headerChange = headerBar && baseline ? ((headerBar.close - baseline) / baseline) * 100 : 0;
  const latest = quoteEnabled ? latestChartQuote(quote, false) : null;
  const extended = quoteEnabled ? latestChartQuote(quote) : null;
  const showQuote = !activeBar && !!latest;
  const displayedPrice = showQuote ? latest.price : headerBar?.close;
  // Change follows the selected range: 1D compares with the previous close (the quote's own
  // change), every other range compares the latest price with the first bar of the window.
  const quoteVsPreviousClose = range === "1D" && baseline === quote?.previousClose;
  const quoteRangeChange =
    showQuote && baseline
      ? quoteVsPreviousClose && latest.changePercent !== null
        ? latest.changePercent
        : ((latest.price - baseline) / baseline) * 100
      : null;
  const displayedChange = showQuote ? quoteRangeChange : headerChange;
  const quoteTime = latest?.time
    ? new Date(latest.time * 1000).toLocaleString(t("common.intlLocale"), {
        timeZone: quote?.exchangeTimezone || "America/New_York",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        timeZoneName: "short",
      })
    : t("youtubeOpinions.quoteTimeUnknown");
  const toneChange = displayedChange ?? headerChange;
  const tone: StrengthTone = toneChange > 0 ? "positive" : toneChange < 0 ? "negative" : "neutral";
  const color = toneColor[tone];
  const barLabel = (bar: PriceBar) =>
    `${formatDate(bar.date.slice(0, 10))}${intraday ? ` ${bar.date.slice(11, 16)}` : ""}`;

  const line = useMemo(() => {
    if (!bars?.length)
      return { d: "", area: "", points: [] as Array<{ x: number; y: number; index: number }> };
    const points: Array<{ x: number; y: number; index: number }> = [];
    let d = "";
    let pen = false;
    for (
      let index = Math.max(geometry.firstIndex - 1, 0);
      index <= Math.min(geometry.lastIndex + 1, count - 1);
      index++
    ) {
      const close = bars[index]?.close;
      if (!Number.isFinite(close)) {
        pen = false;
        continue;
      }
      const x = geometry.xOf(index);
      const y = geometry.yOf(close);
      points.push({ x, y, index });
      d += `${pen ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
      pen = true;
    }
    if (!d) return { d: "", area: "", points };
    const inside = points.filter((point) => point.x >= -1 && point.x <= geometry.plotWidth + 1);
    const area =
      inside.length >= 2
        ? `M${inside[0].x.toFixed(1)},${geometry.priceBottom.toFixed(1)}L${inside.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join("L")}L${inside[inside.length - 1].x.toFixed(1)},${geometry.priceBottom.toFixed(1)}Z`
        : "";
    return { d, area, points };
    // `geometry` is memoized on the box/data/view triple, so depending on it is stable.
  }, [bars, count, geometry]);

  // Use the visible price scale for the advanced grid even where no candles are drawn.
  const { priceAt, priceLow, priceHigh, plotHeight } = geometry;
  const axisRules = useMemo(
    () =>
      advanced
        ? advancedPriceTickValues(priceAt, plotHeight)
        : priceTickValues(priceLow, priceHigh, 4),
    [advanced, priceAt, plotHeight, priceLow, priceHigh],
  );

  const timeTicks = useMemo(() => {
    if (!loaded || !bars?.length || geometry.plotWidth < 140) return [];
    // Advanced: a labelled vertical grid line roughly every 110px; compact keeps 2–4 quiet dates.
    const slots = advanced
      ? Math.max(Math.min(Math.floor(geometry.plotWidth / 110), 12), 2)
      : Math.max(Math.min(Math.floor(geometry.plotWidth / BARS_PER_LABEL), 4), 2);
    return dateTickIndices(current, count, slots)
      .filter((index) => Boolean(bars[index]))
      .map((index) => ({
        index,
        x: geometry.xOf(index),
        label: tickLabel(bars[index], intraday, interval, locale),
      }))
      .filter((tick) => tick.x > 20 && tick.x < geometry.plotWidth - 14);
  }, [loaded, bars, current, count, geometry, intraday, interval, locale, advanced]);

  const extremes = useMemo(() => {
    if (!bars?.length || geometry.lastIndex < geometry.firstIndex) return null;
    let high = geometry.firstIndex;
    let low = geometry.firstIndex;
    for (let index = geometry.firstIndex; index <= geometry.lastIndex; index++) {
      if (bars[index].close > bars[high].close) high = index;
      if (bars[index].close < bars[low].close) low = index;
    }
    return { high, low };
  }, [bars, geometry.firstIndex, geometry.lastIndex]);

  /* ------------------------------------------------------------- controls */

  const selectedRangeLabel =
    rangeLabel || rangeOptions.find((option) => option.value === range)?.label || "";
  const customOption = rangeOptions.find((option) => option.value === "CUSTOM");
  const rangeButtons = rangeOptions.filter((option) => option.value !== "CUSTOM");

  const rangeBar = (
    <>
      {/* A radiogroup of windows; the custom chip also opens the host's date picker. */}
      <div
        role="radiogroup"
        aria-label={rangeAriaLabel || t("youtubeOpinions.graph.rangeLabel")}
        className={cn(
          "flex min-w-0 basis-full items-center gap-0.5 overflow-x-auto rounded-full p-0.5 glass-track scrollbar-hide sm:basis-auto",
          !advanced && "justify-between sm:justify-start",
        )}
      >
        {rangeButtons.map((option) => {
          const selected = option.value === range;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={option.disabled}
              onClick={() => {
                if (option.value !== range) onRangeChange(option.value);
                onViewChange(null);
                onActiveChange(null);
              }}
              className={cn(
                "inline-flex h-8 shrink-0 select-none items-center justify-center rounded-full px-3 text-[0.8125rem] font-semibold transition-colors duration-150",
                "focus-visible:outline-none",
                "disabled:pointer-events-none disabled:opacity-40",
                selected
                  ? "glass-thumb text-foreground"
                  : "text-muted-foreground hover:bg-muted/70 hover:text-foreground focus-visible:bg-muted/60",
              )}
            >
              {option.label}
            </button>
          );
        })}
        {customOption && (
          <button
            type="button"
            role="radio"
            aria-checked={range === "CUSTOM"}
            aria-label={customOption.label}
            onClick={() => {
              onRangeOpenChange?.(!rangeOpen);
              if (range !== "CUSTOM") onRangeChange("CUSTOM");
              else if (!rangeOpen) return;
              onViewChange(null);
            }}
            className={cn(
              "inline-flex h-8 max-w-[min(15rem,52vw)] shrink-0 items-center justify-center rounded-full px-3 text-[0.8125rem] font-semibold transition-colors duration-150",
              "focus-visible:outline-none",
              range === "CUSTOM"
                ? "glass-thumb text-foreground"
                : "text-muted-foreground hover:bg-muted/70 hover:text-foreground focus-visible:bg-muted/60",
            )}
            title={customOption.label}
          >
            <span className="truncate">
              {range === "CUSTOM" && selectedRangeLabel ? selectedRangeLabel : customOption.label}
            </span>
          </button>
        )}
      </div>
      {modified && (
        <button
          type="button"
          onClick={resetView}
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-2.5 text-[0.75rem] font-semibold text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:outline-none focus-visible:bg-muted/60"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          {t("youtubeOpinions.graph.resetZoom")}
        </button>
      )}
    </>
  );

  const plotTone = toneColor[tone];

  /** Advanced crosshair: a horizontal rule at the pointer (or the snapped price) with axis tags. */
  const crosshair = (() => {
    if (!advanced || !pointer || !activeBar || activeIndex === null || !loaded) return null;
    const snapped = snapCrosshair(crosshairSnap, activeBar, pointer.y, geometry.yOf);
    const y = snapped === null ? pointer.y : geometry.yOf(snapped);
    if (y < 0 || y > geometry.plotHeight) return null;
    return {
      x: geometry.xOf(activeIndex),
      y,
      price: snapped ?? geometry.priceAt(y),
      label: barLabel(activeBar),
    };
  })();

  /** Advanced: a second axis tag for a newer pre/post/overnight quote, like TradingView's. */
  const sessionTag =
    advanced &&
    extended &&
    extended.session !== "regular" &&
    lastBar &&
    Math.abs(extended.price - lastBar.close) >= 0.005
      ? {
          label: sessionLabel(
            extended.session,
            locale.startsWith("zh") ? "zh" : "en",
            extended.delayMinutes,
          ),
          price: extended.price,
        }
      : null;

  const body = error ? (
    <div
      className={cn(
        "flex flex-wrap items-center justify-center gap-3 text-sm text-muted-foreground",
        heightClass,
      )}
      role="alert"
    >
      <span>{t("youtubeOpinions.priceUnavailable")}</span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="glass-button glass-button-neutral inline-flex h-11 items-center rounded-full border border-foreground/[0.12] bg-foreground/[0.05] px-4 text-sm font-semibold text-foreground hover:bg-foreground/[0.1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 sm:h-8"
        >
          {t("common.retry")}
        </button>
      )}
    </div>
  ) : (
    <PriceGraphPlot
      advanced={advanced}
      symbol={symbol}
      sessionTag={sessionTag}
      size={size}
      geometry={geometry}
      bars={bars}
      count={count}
      rangeKey={rangeKey}
      heightClass={heightClass}
      loaded={loaded}
      plotRef={plotRef}
      refreshing={refreshing}
      plotTone={plotTone}
      gradientId={gradientId}
      clipId={clipId}
      axisRules={axisRules}
      baselinePrice={baseline}
      line={line}
      activeBar={activeBar}
      activeIndex={activeIndex}
      fading={fading}
      showCalls={showCalls}
      calls={calls}
      events={events}
      activeNote={activeNote}
      pickable={Boolean(
        onPickCalls && !onPickBar && showCalls && activeIndex !== null && calls?.has(activeIndex),
      )}
      t={t}
      extremes={extremes}
      lastBar={lastBar}
      tone={tone}
      activeLabel={headerBar ? barLabel(headerBar) : ""}
      timeTicks={timeTicks}
      renderPlot={renderPlot}
      renderCanvas={renderCanvas}
      renderEventPopover={renderEventPopover}
      eventsAt={eventsAt}
      drawingLayer={drawingLayer}
      overlay={overlay}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endGesture}
      onPointerCancel={endGesture}
      onPointerLeave={onPointerLeave}
      onDoubleClick={onPlotDoubleClick}
      onKeyDown={advanced ? onKeyDown : undefined}
      ariaLabel={
        advanced
          ? plotAriaLabel || t("youtubeOpinions.priceChartLabel")
          : plotAriaLabel ||
            t("youtubeOpinions.graph.plotLabel", {
              symbol,
              price: displayedPrice !== undefined ? formatPrice(displayedPrice) : "—",
              change: displayedChange !== null ? formatChangePercent(displayedChange) : "—",
            })
      }
      dragging={dragging}
      draggingAxis={draggingAxis}
      crosshair={crosshair}
      timeScaleLabel={advanced ? t("youtubeOpinions.timeAxisZoom") : undefined}
      priceScaleLabel={
        advanced && onPriceDomainChange ? t("youtubeOpinions.priceAxisZoom") : undefined
      }
    />
  );

  const showExtended = Boolean(extended && extended.session !== "regular");
  const quoteProblem = Boolean(quoteError || (!latest && !quoteLoading));
  /** Quote sources and timestamps are available in the info tip. */
  // Only next to the live quote: while scrubbing, the header shows a candle, not this quote.
  const quoteDetails = showQuote ? (
    <InfoTip label={t("youtubeOpinions.quoteSourceAndTime")} className="self-center">
      <span className="block">
        {quote?.source || "Yahoo Finance"} · {quoteTime}
      </span>
      {extended && showExtended && extended.time ? (
        <span className="block">
          {t(`youtubeOpinions.quoteSession.${extended.session}`)} ·{" "}
          {extended.session === "overnight" && quote?.overnightMarketSource
            ? `${quote.overnightMarketSource} · `
            : ""}
          {new Date(extended.time * 1000).toLocaleString(t("common.intlLocale"), {
            timeZone: quote?.exchangeTimezone || "America/New_York",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            timeZoneName: "short",
          })}
        </span>
      ) : null}
      {showExtended && !extendedHours && (
        <span className="block">{t("youtubeOpinions.regularSessionChart")}</span>
      )}
    </InfoTip>
  ) : null;

  /** Extended-hours price and quote problems; advanced charts keep them on the price line. */
  const quoteStatus =
    quoteEnabled && (showExtended || quoteProblem || (!latest && quoteLoading)) ? (
      <>
        {showExtended && extended && (
          <span className="tabular-nums">
            {t(`youtubeOpinions.quoteSession.${extended.session}`)} {formatPrice(extended.price)}
            {extended.changePercent !== null && ` (${formatChangePercent(extended.changePercent)})`}
          </span>
        )}
        {!latest && quoteLoading && <span>{t("youtubeOpinions.quoteLoading")}</span>}
        {quoteProblem && (
          <span role="status">
            {t(latest ? "youtubeOpinions.quoteRefreshFailed" : "youtubeOpinions.quoteUnavailable")}
          </span>
        )}
        {quoteProblem && onQuoteRetry && (
          <button
            type="button"
            onClick={onQuoteRetry}
            className="rounded px-1 font-semibold text-foreground underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            {t("common.retry")}
          </button>
        )}
      </>
    ) : null;

  return (
    <div className={cn("min-w-0", advanced && "flex min-h-0 flex-1 flex-col")}>
      {/* header: price · change · window label, as in the reference */}
      <div className="flex min-w-0 items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5">
          {headerLabel}
          {displayedPrice !== undefined ? (
            <span
              className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1"
              aria-live="polite"
            >
              <span className="text-base font-semibold tabular-nums text-foreground">
                {formatPrice(displayedPrice)}
              </span>
              {displayedChange !== null && (
                <span
                  className={cn(
                    "text-sm font-semibold tabular-nums",
                    displayedChange > 0
                      ? "text-positive"
                      : displayedChange < 0
                        ? "text-negative"
                        : "text-muted-foreground",
                  )}
                >
                  {formatChangePercent(displayedChange)}
                </span>
              )}
              <span className="text-xs text-muted-foreground">
                {showQuote && quoteVsPreviousClose
                  ? t(`youtubeOpinions.quoteSession.${latest.session}`)
                  : quoteVsPreviousClose
                    ? t("youtubeOpinions.quoteSession.regular")
                    : rangeChangeLabel || t("youtubeOpinions.priceRangeChange")}
              </span>
              {quoteDetails}
            </span>
          ) : loading || !bars ? (
            <Skeleton className="h-5 w-32" aria-hidden="true" />
          ) : null}
          {advanced && quoteStatus && (
            <span className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
              {quoteStatus}
            </span>
          )}
          {activeBar && activeIndex !== null && (
            <span className="text-[0.6875rem] tabular-nums text-muted-foreground">
              {barLabel(activeBar)}
            </span>
          )}
        </div>
        {/* Sits on the price line, not under the range bar; the negative margin keeps the phone hit area without growing the row. */}
        {!advanced && onOpenAdvanced && (
          <button
            type="button"
            onClick={onOpenAdvanced}
            className="-my-3 -mr-1 inline-flex h-11 shrink-0 items-center gap-1 rounded-full px-2.5 text-[0.75rem] font-semibold text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:outline-none focus-visible:bg-muted/60 sm:-my-1.5 sm:h-8"
          >
            <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            {t("youtubeOpinions.advancedChart")}
          </button>
        )}
      </div>
      {!advanced && quoteStatus && (
        <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {quoteStatus}
        </div>
      )}
      {historyStale && (
        <div role="status" className="mt-1 text-xs text-muted-foreground">
          {t("youtubeOpinions.historyRefreshFailed")}
        </div>
      )}

      {/* Phones give the plot every spare pixel (no gap above the controls); panes stack right under it. */}
      <div className={cn("mt-1.5", advanced && "flex flex-1 flex-col sm:mt-1 sm:min-h-0")}>
        {!error && count > 0 && plotHeader}
        {body}
      </div>

      {/* Phones stack the range bar over the icon row so a long label never hides the icons. */}
      <div
        className={cn(
          "my-1.5 flex shrink-0 flex-col items-stretch gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-2",
          // Desktop advanced chart: one 28px control strip ruled off from the plot.
          advanced &&
            "sm:my-0 sm:border-t sm:border-border sm:py-1 sm:[&_.glass-track]:p-0 sm:[&_button]:!h-7 sm:[&_button]:!min-h-7 sm:[&_button]:text-xs sm:[&_button_svg]:h-3.5 sm:[&_button_svg]:w-3.5",
        )}
      >
        <div className="flex w-full min-w-0 flex-1 items-center gap-1 sm:w-auto">
          {leadingControls}
          {rangeBar}
          {rangeTrailing}
        </div>
        {advanced && (
          <div className="-mx-1 flex min-w-0 items-center gap-1 overflow-x-auto overscroll-x-contain px-1 scrollbar-hide sm:mx-0 sm:shrink-0 sm:overflow-visible sm:px-0">
            {trailingControls}
            <span className="ml-auto" aria-hidden="true" />
            <Button
              type="button"
              aria-label={t("youtubeOpinions.zoomIn")}
              title={t("youtubeOpinions.zoomIn")}
              onClick={() => zoomBy(0.8, 0.5)}
              variant="toolbar"
              size="toolbar"
              selected={false}
              className={"max-sm:hidden"}
            >
              <ZoomIn className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              aria-label={t("youtubeOpinions.zoomOut")}
              title={t("youtubeOpinions.zoomOut")}
              onClick={() => zoomBy(1.25, 0.5)}
              variant="toolbar"
              size="toolbar"
              selected={false}
              className={"max-sm:hidden"}
            >
              <ZoomOut className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              aria-label={t("youtubeOpinions.resetZoom")}
              title={t("youtubeOpinions.resetZoom")}
              onClick={resetView}
              disabled={!modified}
              variant="toolbar"
              size="toolbar"
              selected={false}
              className={"disabled:pointer-events-none disabled:opacity-40"}
            >
              {modified ? (
                <LocateFixed className="h-4 w-4" aria-hidden="true" />
              ) : (
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              )}
            </Button>
          </div>
        )}
      </div>
      {subPane}
    </div>
  );
}

/**
 * The plot surface of the graph: rules, opening baseline, line + area (or the host's candles via
 * `renderPlot`), call markers, the peak tag, the right axis, the scrub overlay and the date row.
 * Extracted from the component body so the same geometry, markers and accessibility attributes
 * can be asserted without a browser.
 */
export function PriceGraphPlot({
  advanced,
  size,
  geometry,
  bars,
  count,
  rangeKey,
  heightClass,
  loaded,
  plotRef,
  plotTone,
  gradientId,
  clipId,
  axisRules,
  baselinePrice,
  line,
  activeBar,
  activeIndex,
  fading,
  showCalls,
  calls,
  events,
  activeNote,
  pickable,
  t,
  extremes,
  lastBar,
  tone,
  activeLabel,
  timeTicks,
  renderPlot,
  renderCanvas,
  renderEventPopover,
  eventsAt,
  drawingLayer,
  overlay,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onPointerLeave,
  onDoubleClick,
  onKeyDown,
  ariaLabel,
  dragging,
  draggingAxis,
  crosshair = null,
  timeScaleLabel,
  priceScaleLabel,
  refreshing = false,
  symbol,
  sessionTag = null,
}: {
  advanced: boolean;
  /** Advanced: names the current-price tag on the axis. */
  symbol?: string;
  /** Advanced: extended-hours quote drawn as its own dotted line and axis tag. */
  sessionTag?: { label: string; price: number } | null;
  size: { width: number; height: number };
  geometry: GraphGeometry;
  bars: PriceBar[] | null;
  count: number;
  /** Identifies range + bar count; keys the line so a window change restarts its fade-in. */
  rangeKey: string;
  heightClass: string;
  loaded: boolean;
  plotRef: RefObject<HTMLDivElement>;
  plotTone: string;
  gradientId: string;
  clipId: string;
  axisRules: number[];
  baselinePrice: number | undefined;
  line: { d: string; area: string; points: Array<{ x: number; y: number; index: number }> };
  activeBar: PriceBar | null;
  activeIndex: number | null;
  fading: { bars: PriceBar[]; view: GraphView } | null;
  showCalls: boolean;
  calls?: Map<number, CallCounts>;
  events?: ReadonlyMap<number, BarEvents>;
  activeNote?: string;
  /** The bar under the pointer has creator calls to open. */
  pickable: boolean;
  t: Translate;
  extremes: { high: number; low: number } | null;
  lastBar: PriceBar | null;
  tone: StrengthTone;
  activeLabel: string;
  timeTicks: Array<{ index: number; x: number; label: string }>;
  renderPlot?: (geometry: GraphGeometry) => ReactNode;
  renderCanvas?: CanvasPainter;
  renderEventPopover?: (index: number) => ReactNode;
  eventsAt?: (index: number) => ReactNode;
  drawingLayer?: ReactNode | ((geometry: GraphGeometry) => ReactNode);
  overlay?: ReactNode;
  onPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLDivElement>) => void;
  onPointerUp: (event: PointerEvent<HTMLDivElement>) => void;
  onPointerCancel: (event: PointerEvent<HTMLDivElement>) => void;
  onPointerLeave: (event: PointerEvent<HTMLDivElement>) => void;
  onDoubleClick: (event: React.MouseEvent<HTMLDivElement>) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
  ariaLabel: string;
  dragging: boolean;
  draggingAxis?: ScaleAxis | null;
  /** Advanced crosshair position; the vertical rule is the active bar's own dashed line. */
  crosshair?: { x: number; y: number; price: number; label: string } | null;
  timeScaleLabel?: string;
  priceScaleLabel?: string;
  refreshing?: boolean;
}) {
  return (
    <div
      ref={plotRef}
      aria-busy={refreshing || undefined}
      role={advanced ? "slider" : "group"}
      tabIndex={advanced ? 0 : undefined}
      aria-label={ariaLabel}
      aria-valuemin={advanced ? 0 : undefined}
      aria-valuemax={advanced ? Math.max(count - 1, 0) : undefined}
      aria-valuenow={
        advanced ? (activeIndex ?? Math.max(Math.min(geometry.lastIndex, count - 1), 0)) : undefined
      }
      aria-valuetext={
        advanced && activeBar
          ? [`${activeLabel} ${formatPrice(activeBar.close)}`, activeNote]
              .filter(Boolean)
              .join("; ")
          : undefined
      }
      data-price-graph={advanced ? "advanced" : "compact"}
      data-refreshing={refreshing || undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onLostPointerCapture={onPointerCancel}
      onPointerLeave={onPointerLeave}
      onDoubleClick={onDoubleClick}
      onKeyDown={onKeyDown}
      className={cn(
        "relative select-none overflow-hidden rounded-2xl focus-visible:outline-none",
        heightClass,
        advanced ? "touch-none cursor-crosshair" : "touch-pan-y",
        pickable && !dragging && "cursor-pointer",
        dragging && "cursor-grabbing",
        draggingAxis === "time" && "cursor-ew-resize",
        draggingAxis === "price" && "cursor-ns-resize",
        // The previous bars stay readable but quieter until the new ones arrive.
        refreshing &&
          "[&>canvas]:opacity-50 [&>svg]:opacity-50 [&>canvas]:transition-opacity [&>svg]:transition-opacity",
      )}
    >
      {!loaded ? (
        <Skeleton className="absolute inset-0 rounded-none" aria-hidden="true" />
      ) : (
        <>
          {refreshing && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 z-30 h-0.5 animate-pulse bg-primary/70"
            />
          )}
          {renderCanvas && (
            <PlotCanvas
              geometry={geometry}
              width={size.width}
              height={size.height}
              gridPrices={axisRules}
              gridTimes={timeTicks.map((tick) => tick.x)}
              paint={renderCanvas}
            />
          )}
          <svg
            width={size.width}
            height={size.height}
            className="pointer-events-none absolute inset-0"
            aria-hidden="true"
          >
            <defs>
              <clipPath id={clipId}>
                <rect x={0} y={0} width={geometry.plotWidth} height={geometry.plotHeight} />
              </clipPath>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={plotTone} stopOpacity={0.24} />
                <stop offset="62%" stopColor={plotTone} stopOpacity={0.07} />
                <stop offset="100%" stopColor={plotTone} stopOpacity={0} />
              </linearGradient>
            </defs>
            <g clipPath={`url(#${clipId})`}>
              {!renderCanvas &&
                axisRules.map((value) => {
                  const y = geometry.yOf(value);
                  return (
                    <line
                      key={`rule-${value}`}
                      x1={0}
                      x2={geometry.plotWidth}
                      y1={y}
                      y2={y}
                      stroke={`rgb(var(--foreground) / ${advanced ? 0.075 : 0.055})`}
                    />
                  );
                })}
              {advanced &&
                !renderCanvas &&
                timeTicks.map((tick) => (
                  <line
                    key={`grid-${tick.index}`}
                    x1={tick.x}
                    x2={tick.x}
                    y1={0}
                    y2={geometry.plotHeight}
                    stroke="rgb(var(--foreground) / 0.075)"
                  />
                ))}
              {baselinePrice !== undefined && (
                <line
                  x1={0}
                  x2={geometry.plotWidth}
                  y1={geometry.yOf(baselinePrice)}
                  y2={geometry.yOf(baselinePrice)}
                  stroke="rgb(var(--foreground) / 0.18)"
                  strokeDasharray="3 4"
                />
              )}
              {renderPlot && <g>{renderPlot(geometry)}</g>}
              {!renderPlot && line.area && <path d={line.area} fill={`url(#${gradientId})`} />}
              {!renderPlot && line.d && (
                <path
                  key={rangeKey}
                  d={line.d}
                  fill="none"
                  stroke={plotTone}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity={activeBar ? 0.35 : 1}
                >
                  {/* A range change fades the new line in under the old one (see FadingLine). */}
                  {fading && (
                    <animate
                      attributeName="opacity"
                      from="0"
                      to={activeBar ? "0.35" : "1"}
                      dur={`${FADE_MS}ms`}
                      fill="freeze"
                      calcMode="spline"
                      keySplines="0.25 1 0.5 1"
                      keyTimes="0;1"
                    />
                  )}
                </path>
              )}
              {!renderPlot && line.d && activeBar && activeIndex !== null && (
                <path
                  d={lineUntil(line.points, activeIndex)}
                  fill="none"
                  stroke={plotTone}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {fading && <FadingLine geometry={geometry} bars={fading.bars} view={fading.view} />}
              {advanced && sessionTag && (
                <line
                  x1={0}
                  x2={geometry.plotWidth}
                  y1={geometry.yOf(sessionTag.price)}
                  y2={geometry.yOf(sessionTag.price)}
                  stroke="rgb(var(--chart-extended))"
                  strokeDasharray="1 3"
                  opacity={0.8}
                />
              )}
              {advanced && lastBar && (
                <line
                  x1={0}
                  x2={geometry.plotWidth}
                  y1={geometry.yOf(lastBar.close)}
                  y2={geometry.yOf(lastBar.close)}
                  stroke={
                    tone === "positive"
                      ? "rgb(var(--chart-up))"
                      : tone === "negative"
                        ? "rgb(var(--chart-down))"
                        : "rgb(var(--foreground) / 0.5)"
                  }
                  strokeDasharray="1 3"
                  opacity={0.8}
                />
              )}
            </g>
          </svg>

          {/* creator calls */}
          {showCalls &&
            calls &&
            mergeNearbyCalls(calls, geometry).map(({ index, entry }) => {
              const bar = bars?.[index];
              if (!bar) return null;
              const x = geometry.xOf(index);
              const closeY = geometry.yOf(bar.close);
              const lowAnchor = advanced ? geometry.yOf(bar.low) : closeY;
              const highAnchor = advanced ? geometry.yOf(bar.high) : closeY;
              return (
                <span key={index}>
                  {entry.bearish > 0 && (
                    <CallMarker
                      direction="down"
                      count={entry.bearish}
                      x={x}
                      y={Math.max(highAnchor - 5, 10)}
                    />
                  )}
                  {entry.bullish > 0 && (
                    <CallMarker
                      direction="up"
                      count={entry.bullish}
                      x={x}
                      y={Math.min(Math.max(lowAnchor + 5, 12), geometry.plotHeight - 8)}
                    />
                  )}
                  {entry.other > 0 && (
                    <CallMarker
                      direction="dot"
                      count={entry.other}
                      x={x}
                      y={Math.min(
                        lowAnchor + 8 + (entry.bullish > 0 ? (entry.bullish > 1 ? 20 : 10) : 0),
                        geometry.plotHeight - 6,
                      )}
                    />
                  )}
                </span>
              );
            })}

          {/* earnings and rating changes, on the bottom edge away from the creator calls */}
          {events &&
            eventBadges(events, {
              first: geometry.firstIndex,
              last: Math.min(geometry.lastIndex, count - 1),
              xOf: geometry.xOf,
              gap: EVENT_MIN_GAP,
            }).map(({ kind, count: size, index }) => (
              <EventBadge
                key={`${kind === "earnings" ? "earnings" : "rating"}-${index}`}
                kind={kind}
                count={size}
                t={t}
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-full"
                style={{
                  left: Math.min(Math.max(geometry.xOf(index), 9), geometry.plotWidth - 9),
                  top: geometry.plotHeight - (kind === "earnings" ? 2 : 20),
                }}
              />
            ))}

          {/* the window's peak: one quiet floating tag, Finsepa-style */}
          {extremes && bars && (
            <ExtremeTag
              side="high"
              value={bars[extremes.high].close}
              x={geometry.xOf(extremes.high)}
              y={Math.max(geometry.yOf(bars[extremes.high].close) - 5, 1)}
              clamp={geometry.plotWidth}
            />
          )}

          {/* right axis: 2–3 interior numerals, the current price as a filled tag */}
          {axisRules.map((value) => {
            const y = geometry.yOf(value);
            const currentValue = lastBar?.close;
            if (currentValue !== undefined && Math.abs(geometry.yOf(currentValue) - y) < 12)
              return null;
            if (sessionTag && Math.abs(geometry.yOf(sessionTag.price) - y) < 12) return null;
            if (!advanced && (y < geometry.priceTop || y > geometry.priceBottom)) return null;
            return (
              <span
                key={`axis-${value}`}
                aria-hidden="true"
                className="pointer-events-none absolute -translate-y-1/2 text-[0.625rem] tabular-nums text-muted-foreground/80"
                style={{ left: geometry.plotWidth + 8, top: y }}
              >
                {axisNumber(value)}
              </span>
            );
          })}
          {lastBar &&
            (() => {
              const clampY = (price: number) =>
                Math.min(Math.max(geometry.yOf(price), 10), geometry.plotHeight - 10);
              const lastY = clampY(lastBar.close);
              // Keep the two tags from overlapping: the session tag steps away from the close.
              let sessionY = sessionTag ? clampY(sessionTag.price) : 0;
              if (sessionTag && Math.abs(sessionY - lastY) < 18)
                sessionY = sessionY >= lastY ? lastY + 18 : lastY - 18;
              const fill =
                tone === "positive"
                  ? "rgb(var(--chart-up))"
                  : tone === "negative"
                    ? "rgb(var(--chart-down))"
                    : "rgb(var(--foreground))";
              const tagText = "text-[0.6875rem] font-semibold leading-4";
              return (
                <>
                  {advanced && symbol && (
                    <span
                      aria-hidden="true"
                      className={cn(
                        "pointer-events-none absolute -translate-x-full -translate-y-1/2 rounded-l-[0.3125rem] px-1.5 py-0.5",
                        tagText,
                        tone === "neutral" ? "text-background" : "text-white",
                      )}
                      style={{ left: geometry.plotWidth + 1, top: lastY, backgroundColor: fill }}
                    >
                      {symbol}
                    </span>
                  )}
                  <PriceTag
                    value={lastBar.close}
                    x={geometry.plotWidth + 1}
                    y={lastY}
                    tone={tone}
                    decimals={2}
                  />
                  {sessionTag && (
                    <>
                      <span
                        aria-hidden="true"
                        className={cn(
                          "pointer-events-none absolute -translate-x-full -translate-y-1/2 whitespace-nowrap rounded-l-[0.3125rem] px-1.5 py-0.5 text-white",
                          tagText,
                        )}
                        style={{
                          left: geometry.plotWidth + 1,
                          top: sessionY,
                          backgroundColor: "rgb(var(--chart-extended))",
                        }}
                      >
                        {sessionTag.label}
                      </span>
                      <span
                        aria-hidden="true"
                        className={cn(
                          "pointer-events-none absolute -translate-y-1/2 rounded-r-[0.3125rem] px-1.5 py-0.5 tabular-nums text-white",
                          tagText,
                        )}
                        style={{
                          left: geometry.plotWidth + 1,
                          top: sessionY,
                          backgroundColor: "rgb(var(--chart-extended))",
                        }}
                      >
                        {sessionTag.price.toFixed(2)}
                      </span>
                    </>
                  )}
                </>
              );
            })()}
          {tooltipPill(
            activeBar,
            activeIndex,
            activeBar ? { x: geometry.xOf(activeIndex!), y: geometry.yOf(activeBar.close) } : null,
            geometry,
            plotTone,
            activeLabel,
            advanced,
          )}

          {crosshair && (
            <>
              <span
                aria-hidden="true"
                data-crosshair="horizontal"
                className="pointer-events-none absolute left-0 h-px border-t border-dashed border-foreground/40"
                style={{ top: crosshair.y, width: geometry.plotWidth }}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute z-20 -translate-y-1/2 whitespace-nowrap rounded-md bg-foreground px-1.5 py-0.5 text-[0.625rem] font-semibold leading-4 tabular-nums text-background"
                style={{ left: geometry.plotWidth + 2, top: crosshair.y }}
              >
                {axisNumber(crosshair.price)}
              </span>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute z-20 -translate-x-1/2 whitespace-nowrap rounded-md bg-foreground px-1.5 py-0.5 text-[0.625rem] font-semibold leading-4 tabular-nums text-background"
                style={{
                  left: Math.min(Math.max(crosshair.x, 36), geometry.plotWidth - 36),
                  top: geometry.plotHeight + 3,
                }}
              >
                {crosshair.label}
              </span>
            </>
          )}

          {/* date labels: three or four, never dense */}
          {timeTicks.map((tick) => (
            <span
              key={tick.index}
              aria-hidden="true"
              className="pointer-events-none absolute -translate-x-1/2 whitespace-nowrap text-[0.625rem] tabular-nums text-muted-foreground sm:text-[0.6875rem]"
              style={{ left: tick.x, top: geometry.plotHeight + 6 }}
            >
              {tick.label}
            </span>
          ))}

          {/* host popover for the active bar */}
          {activeBar &&
            activeIndex !== null &&
            (renderEventPopover ? renderEventPopover(activeIndex) : eventsAt?.(activeIndex))}

          {drawingLayer && (
            // Spans the price axis too, so drawings can post their levels there; the layer clips its own lines.
            <div
              className="absolute left-0 top-0 overflow-hidden"
              style={{
                width: geometry.plotWidth + geometry.axisWidth,
                height: geometry.axisBlock.h,
              }}
            >
              {typeof drawingLayer === "function" ? drawingLayer(geometry) : drawingLayer}
            </div>
          )}
          {overlay}
          {timeScaleLabel && (
            <div
              data-scale-axis="time"
              role="group"
              tabIndex={0}
              aria-label={timeScaleLabel}
              title={timeScaleLabel}
              className="absolute bottom-0 left-0 cursor-ew-resize focus-visible:outline focus-visible:outline-1 focus-visible:-outline-offset-1"
              style={{ width: geometry.plotWidth, height: geometry.timeAxis }}
            />
          )}
          {priceScaleLabel && (
            <div
              data-scale-axis="price"
              role="group"
              tabIndex={0}
              aria-label={priceScaleLabel}
              title={priceScaleLabel}
              className="absolute right-0 top-0 cursor-ns-resize focus-visible:outline focus-visible:outline-1 focus-visible:-outline-offset-1"
              style={{ width: geometry.axisWidth, height: geometry.plotHeight }}
            />
          )}
        </>
      )}
    </div>
  );
}

/* -------------------------------------------------------------- sub-views */

/** The line up to the hovered index, drawn solid over the dimmed whole. */
function lineUntil(points: Array<{ x: number; y: number; index: number }>, active: number) {
  const upTo = points.filter((point) => point.index <= active);
  if (upTo.length < 2) return "";
  return upTo
    .map((point, offset) => `${offset ? "L" : "M"}${point.x.toFixed(1)},${point.y.toFixed(1)}`)
    .join("");
}

function tooltipPill(
  bar: PriceBar | null,
  index: number | null,
  point: { x: number; y: number } | null,
  geometry: GraphGeometry,
  color: string,
  label: string,
  advanced: boolean,
) {
  if (!bar || index === null || !point) return null;
  const above = point.y > 44;
  const top = Math.min(Math.max(above ? point.y - 34 : point.y + 14, 2), geometry.plotHeight - 22);
  const right = point.x > geometry.plotWidth / 2;
  return (
    <>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 w-px border-l border-dashed border-foreground/30"
        style={{ left: point.x, height: geometry.plotHeight }}
      />
      {/* Candles need no dot: the crosshair already marks the bar. The line chart keeps it. */}
      {!advanced && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-background"
          style={{ left: point.x, top: point.y, backgroundColor: color }}
        />
      )}
      {/* K-line: the header OHLC line and the crosshair's axis tags already name the bar. */}
      {!advanced && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute z-20 inline-flex items-baseline gap-1.5 whitespace-nowrap rounded-full bg-foreground px-2 py-1 text-[0.6875rem] font-medium leading-none tabular-nums text-background shadow-sm"
          style={
            right ? { right: geometry.plotWidth - point.x + 12, top } : { left: point.x + 12, top }
          }
        >
          <span className="opacity-75">{label}</span>
          <span className="font-semibold">{formatPrice(bar.close)}</span>
        </span>
      )}
    </>
  );
}

/**
 * The outgoing line of a range change: it is drawn in the previous window's own scale and fades
 * to nothing while the new line fades in. Declarative SMIL rather than CSS keyframes so the
 * animation needs no injected stylesheet, and `prefers-reduced-motion` skips the whole crossfade
 * (the component never sets `fading` then, so nothing renders here).
 */
function FadingLine({
  geometry,
  bars,
  view,
}: {
  geometry: GraphGeometry;
  bars: PriceBar[];
  view: GraphView;
}) {
  const span = Math.max(view.end - view.start, 1e-6);
  const slot = geometry.plotWidth / span;
  const domain = priceDomain(bars, view);
  const first = Math.max(Math.floor(view.start) - 1, 0);
  const last = Math.min(Math.ceil(view.end), bars.length - 1);
  let d = "";
  let pen = false;
  for (let index = first; index <= last; index++) {
    const close = bars[index]?.close;
    if (!Number.isFinite(close)) {
      pen = false;
      continue;
    }
    const x = (index - view.start + 0.5) * slot;
    const y =
      geometry.priceTop +
      ((domain.hi - close) / (domain.hi - domain.lo)) * (geometry.priceBottom - geometry.priceTop);
    d += `${pen ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
    pen = true;
  }
  if (!d) return null;
  return (
    <path
      d={d}
      fill="none"
      stroke="rgb(var(--muted-foreground))"
      strokeWidth={1.5}
      strokeLinejoin="round"
      opacity={0.5}
    >
      <animate
        attributeName="opacity"
        from="0.5"
        to="0"
        dur={`${FADE_MS}ms`}
        fill="freeze"
        calcMode="spline"
        keySplines="0.4 0 0.2 1"
        keyTimes="0;1"
      />
      <animate
        attributeName="display"
        from="inline"
        to="none"
        begin={`${FADE_MS}ms`}
        fill="freeze"
      />
    </path>
  );
}
