import { useLayoutEffect, useMemo } from "react";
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
function createController(axis: number) {
  const shift = axis ? new Animated.Value(0) : undefined;
  let pending: ChartWindow | null = null;
  const settle = () => {
    const next = pending;
    pending = null;
    if (live && next && next.offset !== live.value.offset) {
      live.value = next;
      live.onChange(next);
    } else shift?.setValue(0);
  };
  let live: {
    value: ChartWindow;
    onChange: (next: ChartWindow) => void;
  } | null = null;
  let width = 320;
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
      live.onChange(shown);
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
      if (shift && d === 0 && start.value.count) {
        const pan = bufferedPan(
          start.value,
          gesture.dx - start.dx,
          width,
          live.value.offset,
        );
        pending = pan.next;
        if (pan.rebase) settle();
        else shift.setValue(pan.translation);
        return;
      }
      const next =
        d > 0
          ? pinchWindow(start.value, d / start.distance)
          : panWindow(start.value, gesture.dx - start.dx, width);
      if (next.count === live.value.count && next.offset === live.value.offset)
        return;
      live.value = next;
      live.onChange(next);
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
      if (shift) {
        const pan = bufferedPan(
          start.value,
          scrolled,
          width,
          live.value.offset,
        );
        pending = pan.next;
        if (pan.rebase) settle();
        else shift.setValue(pan.translation);
        return;
      }
      const next = panWindow(start.value, scrolled, width);
      if (next.offset === live.value.offset) return;
      live.value = next;
      live.onChange(next);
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
    update(value: ChartWindow, onChange: (next: ChartWindow) => void) {
      // Reset together with the newly rendered bars, never one frame earlier.
      if (!pending) shift?.setValue(0);
      live = { value, onChange };
    },
    panHandlers: responder.panHandlers,
    onLayout(event: LayoutChangeEvent) {
      if (event.nativeEvent.layout.width > 0)
        width = Math.max(1, event.nativeEvent.layout.width - axis);
    },
  };
}
export function useChartGestures(
  value: ChartWindow,
  onChange: (next: ChartWindow) => void,
  axis = 0,
) {
  const controller = useMemo(() => createController(axis), [axis]);
  useLayoutEffect(() => {
    controller.update(value, onChange);
  }, [controller, value, onChange]);
  return {
    shift: controller.shift,
    panHandlers: controller.panHandlers,
    onLayout: controller.onLayout,
    zoom: controller.zoom,
    scroll: controller.scroll,
    axisStart: controller.axisStart,
    axisZoom: controller.axisZoom,
    axisEnd: controller.axisEnd,
  };
}
