import { startTransition, useLayoutEffect, useState } from "react";
import {
  Animated,
  PanResponder,
  type GestureResponderEvent,
  type PanResponderGestureState,
  type LayoutChangeEvent,
} from "react-native";
import {
  bufferedPan,
  panWindow,
  pinchWindow,
  normalizedWindow,
  zoomWindowAt,
  type ChartWindow,
} from "./chartWindow";
const distance = (event: GestureResponderEvent) => {
  const points = event.nativeEvent.touches;
  if (points.length < 2) return 0;
  return Math.hypot(
    points[0].pageX - points[1].pageX,
    points[0].pageY - points[1].pageY,
  );
};
/**
 * A window with its place on the panned canvas: `origin` is the value of `shift` at which it
 * sits still, and `request` numbers it so the controller knows when it has been drawn.
 */
export type Placement = { origin: number; request: number };
export const INITIAL_PLACEMENT: Placement = { origin: 0, request: 0 };
type Change = (next: ChartWindow, placement: Placement) => void;
type Inputs = {
  value: ChartWindow;
  onChange: Change;
  /** Width of the price axis; set, the plot pans on a buffered canvas. */
  axis: number;
  /** The request number of the window on screen. */
  request: number;
  onPanStart?: () => void;
};

/** A pause this long ends a zoom: longer than the gaps between wheel steps. */
const ZOOM_REST_MS = 250;

function createController(setZooming: (zooming: boolean) => void) {
  // Driven natively, so panning never waits for a React commit. It is never reset: each drawn
  // window carries its own `origin`, which lands in the same commit as its candles.
  const shift = new Animated.Value(0, { useNativeDriver: true });
  /** `value` can be ahead of `drawn` while the next window is being prepared. */
  let live: Inputs | null = null;
  let drawn: ChartWindow | null = null;
  let request = 0;
  /** The bar offset being drawn in the background, if any. */
  let requested: number | null = null;
  let origin = 0;
  let pan: { next: ChartWindow; settled: number; from: number } | null = null;
  let layoutWidth = 320;
  const plotWidth = () => Math.max(1, layoutWidth - (live?.axis ?? 0));
  const change = (next: ChartWindow, at = origin) =>
    live?.onChange(next, { origin: at, request: ++request });
  /**
   * While zooming only the visible plot is drawn: every step redraws the whole canvas, and the
   * buffer makes that 2.5 times as wide. It returns at rest, or at once when a pan needs it.
   */
  let resting: ReturnType<typeof setTimeout> | undefined;
  const zoomed = () => {
    if (!live?.axis) return;
    if (resting === undefined) setZooming(true);
    clearTimeout(resting);
    resting = setTimeout(() => {
      resting = undefined;
      startTransition(() => setZooming(false));
    }, ZOOM_REST_MS);
  };
  const fillBuffer = () => {
    clearTimeout(resting);
    resting = undefined;
    // Also after the rest, whose background drawing may not have landed yet.
    setZooming(false);
  };
  const panTo = (dx: number) => {
    if (!live || !start.value.count) return;
    if (!pan) {
      fillBuffer();
      live.onPanStart?.();
    }
    const from = pan?.from ?? origin;
    const at = drawn?.offset ?? start.value.offset;
    const move = bufferedPan(start.value, dx, plotWidth(), at);
    const settled = from + move.settled;
    pan = { next: move.next, settled, from };
    shift.setValue(from + move.travel);
    if (!move.rebase || requested === move.next.offset) return;
    // One background drawing at a time: restarting it on every move would never finish.
    if (requested !== null && !move.urgent) return;
    requested = move.next.offset;
    if (move.urgent) change(move.next, settled);
    else startTransition(() => change(move.next, settled));
  };
  const settle = () => {
    if (!pan || !live) return;
    const { next, settled } = pan;
    pan = null;
    origin = settled;
    shift.setValue(settled);
    live.value = next;
    if (next.offset === (requested ?? drawn?.offset)) return;
    requested = next.offset;
    startTransition(() => change(next, settled));
  };
  /** An axis is being dragged: the plot must not pan along with it. */
  let blocked = false;
  /** The zoomed window before rounding, so small wheel steps are not lost. */
  let exact: ChartWindow | null = null;
  let frame = 0;
  let scrolled = 0;
  let held: ChartWindow | null = null;
  const apply = (next: ChartWindow) => {
    exact = next;
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!live || !exact) return;
      const shown = normalizedWindow(exact);
      if (
        shown.count === live.value.count &&
        shown.offset === live.value.offset
      )
        return;
      live.value = shown;
      zoomed();
      change(shown);
    });
  };
  let start = {
    value: normalizedWindow({ length: 0, count: 0, offset: 0 }),
    distance: 0,
    dx: 0,
  };
  const reset = (
    event: GestureResponderEvent,
    gesture: PanResponderGestureState,
  ) => {
    if (!live) return;
    settle();
    start = {
      value: normalizedWindow(live.value),
      distance: distance(event),
      dx: gesture.dx,
    };
  };
  const wants = (
    event: GestureResponderEvent,
    gesture: PanResponderGestureState,
  ) =>
    !blocked &&
    (event.nativeEvent.touches.length >= 2 ||
      (Math.abs(gesture.dx) > 8 &&
        Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5));
  const responder = PanResponder.create({
    onStartShouldSetPanResponder: (event) =>
      event.nativeEvent.touches.length >= 2,
    onMoveShouldSetPanResponder: wants,
    onMoveShouldSetPanResponderCapture: wants,
    onPanResponderGrant: reset,
    onPanResponderStart: reset,
    onPanResponderEnd: reset,
    onPanResponderRelease: settle,
    onPanResponderTerminate: settle,
    onPanResponderMove: (event, gesture) => {
      if (!live) return;
      const d = distance(event);
      if (d > 0 && start.distance === 0) {
        reset(event, gesture);
        return;
      }
      if (live.axis && d === 0 && start.value.count) {
        panTo(gesture.dx - start.dx);
        return;
      }
      const next =
        d > 0
          ? pinchWindow(start.value, d / start.distance)
          : panWindow(start.value, gesture.dx - start.dx, plotWidth());
      if (next.count === live.value.count && next.offset === live.value.offset)
        return;
      live.value = next;
      change(next);
    },
    onPanResponderTerminationRequest: () => true,
    onShouldBlockNativeResponder: () => true,
  });
  return {
    shift,
    /** Wheel or magnify: `index` is the bar under the pointer. */
    zoom(factor: number, index: number) {
      if (!live) return;
      settle();
      const shown = exact && normalizedWindow(exact);
      const base =
        shown &&
        (frame ||
          (shown.count === live.value.count &&
            shown.offset === live.value.offset))
          ? { ...live.value, count: exact!.count, offset: exact!.offset }
          : live.value;
      apply(zoomWindowAt(base, factor, index));
    },
    /** Sideways scrolling moves the plot exactly as dragging it does. */
    scroll(phase: "began" | "changed" | "ended", dx: number) {
      if (!live) return;
      if (phase === "ended") return settle();
      if (phase === "began") {
        settle();
        scrolled = 0;
        start = { value: normalizedWindow(live.value), distance: 0, dx: 0 };
      }
      scrolled += dx;
      if (!start.value.count) return;
      if (live.axis) return panTo(scrolled);
      const next = panWindow(start.value, scrolled, plotWidth());
      if (next.offset === live.value.offset) return;
      live.value = next;
      change(next);
    },
    /** Dragging the time axis stretches the bars from the right edge. */
    axisStart() {
      blocked = true;
      settle();
      held = live && normalizedWindow(live.value);
    },
    axisZoom(factor: number) {
      if (held) apply(zoomWindowAt(held, factor, held.length - held.offset));
    },
    axisEnd() {
      blocked = false;
      held = null;
    },
    /** Mid-pan the pointer, not the drawn window, decides where the plot is. */
    panning: () => pan !== null,
    update(inputs: Inputs) {
      drawn = inputs.value;
      if (inputs.request === request) requested = null;
      live = { ...inputs, value: pan && live ? live.value : inputs.value };
    },
    panHandlers: responder.panHandlers,
    onLayout(event: LayoutChangeEvent) {
      if (event.nativeEvent.layout.width > 0)
        layoutWidth = event.nativeEvent.layout.width;
    },
  };
}
export function useChartGestures({
  value,
  onChange,
  axis = 0,
  request,
  onPanStart,
}: Omit<Inputs, "axis"> & { axis?: number }) {
  const [zooming, setZooming] = useState(false);
  const [controller] = useState(() => createController(setZooming));
  useLayoutEffect(() => {
    controller.update({ value, onChange, axis, request, onPanStart });
  }, [controller, value, onChange, axis, request, onPanStart]);
  return {
    shift: axis ? controller.shift : undefined,
    /** Mid-zoom the plots skip their pan buffer. */
    zooming,
    panHandlers: controller.panHandlers,
    onLayout: controller.onLayout,
    zoom: controller.zoom,
    scroll: controller.scroll,
    panning: controller.panning,
    axisStart: controller.axisStart,
    axisZoom: controller.axisZoom,
    axisEnd: controller.axisEnd,
  };
}
