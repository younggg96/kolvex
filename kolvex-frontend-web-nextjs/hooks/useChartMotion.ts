"use client";

import { useRef } from "react";
import type { AnimationTiming } from "recharts/types/util/types";
import {
  SPRING_RESPONSE,
  prefersReducedMotion,
  springDurationMs,
  springEase,
} from "@/lib/motion/spring";

/**
 * Props for a recharts `Line` or `Bar`: new data moves the drawn shape to its new place.
 * The first drawing is left to `.chart-draw` in CSS, which waits until the chart is in view.
 * `data` must keep its identity between renders, or every render counts as a change.
 */
export function useChartMotion(data: unknown) {
  const first = useRef(data);
  const changed = useRef(false);
  if (data !== first.current) changed.current = true;
  return {
    isAnimationActive: changed.current && !prefersReducedMotion(),
    animationDuration: springDurationMs(SPRING_RESPONSE.gentle),
    // recharts accepts an easing function; its types list only the named curves.
    animationEasing: springEase as unknown as AnimationTiming,
  };
}
