// The Web's ScrubChart (components/decision/ScrubChart.tsx) for touch: an axis-free line that
// reports the point under the finger while it drags sideways, with a vertical cursor and a dot
// on that point. Vertical drags stay with the page, like the Web's `touch-pan-y`; lifting the
// finger clears the selection, as moving the pointer off the Web chart does.
import { useLayoutEffect, useState } from "react";
import { PanResponder, View, type GestureResponderEvent } from "react-native";
import { isSidewaysDrag, scrubIndex } from "../lib/scrub";
import { useText } from "../lib/i18n";
import { useTheme } from "../lib/theme";
import { Sparkline } from "./MarketCards";

const DOT = 12; // the Web's activeDot: radius 4.5 plus a 3px ring

type Inputs = {
  width: number;
  count: number;
  onScrub: (index: number | null) => void;
};

/**
 * Made once per chart, like useChartGestures' controller: the responder keeps its own state
 * and reads the latest size and callback that `update` hands it after each render.
 */
function createScrubber(setActive: (index: number | null) => void) {
  let live: Inputs = { width: 0, count: 0, onScrub: () => {} };
  // Page x of the chart's left edge, taken when the drag starts.
  let left = 0;
  const select = (event: GestureResponderEvent) => {
    const index = scrubIndex(
      event.nativeEvent.pageX - left,
      live.width,
      live.count,
    );
    setActive(index);
    live.onScrub(index);
  };
  const clear = () => {
    setActive(null);
    live.onScrub(null);
  };
  const responder = PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) =>
      isSidewaysDrag(gesture.dx, gesture.dy),
    onPanResponderGrant: (event) => {
      left = event.nativeEvent.pageX - event.nativeEvent.locationX;
      select(event);
    },
    onPanResponderMove: select,
    onPanResponderRelease: clear,
    onPanResponderTerminate: clear,
    // Once scrubbing, keep the finger until it lifts.
    onPanResponderTerminationRequest: () => false,
  });
  return {
    panHandlers: responder.panHandlers,
    update(next: Inputs) {
      live = next;
    },
  };
}

export function ScrubLine({
  values,
  height,
  label,
  onScrub,
}: {
  values: number[];
  height: number;
  /** Chinese source text for the accessibility label; translated here. */
  label: string;
  onScrub: (index: number | null) => void;
}) {
  const t = useTheme();
  const text = useText();
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const [controller] = useState(() => createScrubber(setActive));
  useLayoutEffect(() => {
    controller.update({ width, count: values.length, onScrub });
  }, [controller, width, values.length, onScrub]);

  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const shown = active !== null && active < values.length ? active : null;
  // Same geometry as Sparkline: x across the width, y between 4 and 36 of a 40-unit box.
  const x =
    shown === null ? 0 : (width * shown) / Math.max(1, values.length - 1);
  const y =
    shown === null
      ? 0
      : (height * (36 - ((values[shown] - min) / span) * 32)) / 40;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${text(label)}: ${values[0]} → ${values.at(-1)}`}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{ height }}
      {...controller.panHandlers}
    >
      {/* Children ignore touches so locationX is measured from this view. */}
      <View pointerEvents="none" style={{ opacity: 0.7 }}>
        <Sparkline values={values} color={t.text} height={height} />
      </View>
      {shown !== null && (
        <View pointerEvents="none" style={{ position: "absolute", inset: 0 }}>
          <View
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              left: x - 0.5,
              width: 1,
              backgroundColor: t.text,
              opacity: 0.25,
            }}
          />
          <View
            style={{
              position: "absolute",
              left: x - DOT / 2,
              top: y - DOT / 2,
              width: DOT,
              height: DOT,
              borderRadius: DOT / 2,
              borderWidth: 3,
              borderColor: t.surface,
              backgroundColor: t.text,
            }}
          />
        </View>
      )}
    </View>
  );
}
