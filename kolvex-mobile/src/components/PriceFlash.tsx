// The Web's PriceFlash (components/ui/price-flash.tsx + the price-flash keyframes in
// globals.css): when a live value ticks, a wash in the market up / down colour appears
// behind it and fades over one second. The tick rule lives in lib/priceFlash.
import { useEffect, useRef, type ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { priceTick, type FlashMemory } from "../lib/priceFlash";
import { useTheme } from "../lib/theme";

/** The Web keyframe's starting alpha: rgb(var(--positive-fill) / 0.28). */
const PEAK = 0.28;

export function PriceFlash({
  value,
  identity,
  style,
  children,
}: {
  value: number | null | undefined;
  identity?: string;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const t = useTheme();
  const memory = useRef<FlashMemory>({ identity });
  // Both live on the UI thread, so a tick never re-renders the row.
  const level = useSharedValue(0);
  const up = useSharedValue(true);

  useEffect(() => {
    const tick = priceTick(memory.current, value, identity);
    memory.current = tick.memory;
    if (tick.reset) {
      cancelAnimation(level);
      level.set(0);
    }
    if (!tick.direction) return;
    up.set(tick.direction === "up");
    // Jump to the peak, then fade: a fresh sequence restarts the wash on every tick,
    // like the Web's new key. With Reduce Motion on, Reanimated skips to the end (0).
    level.set(
      withSequence(
        withTiming(PEAK, { duration: 0 }),
        withTiming(0, {
          duration: 1000,
          easing: Easing.out(Easing.ease),
          reduceMotion: ReduceMotion.System,
        }),
      ),
    );
  }, [value, identity, level, up]);

  const chartUp = t.chartUp;
  const chartDown = t.chartDown;
  const wash = useAnimatedStyle(() => ({
    opacity: level.get(),
    backgroundColor: up.get() ? chartUp : chartDown,
  }));

  return (
    <View style={style}>
      {/* The Web's 3px box-shadow: the wash reaches past the glyphs without moving them. */}
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: "absolute",
            top: -3,
            right: -3,
            bottom: -3,
            left: -3,
            borderRadius: 6,
          },
          wash,
        ]}
      />
      {children}
    </View>
  );
}
