// Touch scrubbing for small line charts (the Web's ScrubChart reports the point under the
// pointer). Points are spread evenly across the width, first at the left edge, last at the
// right, so the nearest one is a rounded fraction of the width.

/** Index of the point nearest to `x` (in points from the chart's left edge). */
export function scrubIndex(x: number, width: number, count: number): number {
  if (count < 2 || !(width > 0)) return Math.max(0, count - 1);
  const fraction = Math.min(1, Math.max(0, x / width));
  return Math.round(fraction * (count - 1));
}

/**
 * Whether a drag should scrub rather than scroll: it has moved a few points and more
 * sideways than up or down, like the Web's `touch-pan-y`, which leaves vertical drags
 * to the page.
 */
export function isSidewaysDrag(dx: number, dy: number): boolean {
  return Math.abs(dx) > 4 && Math.abs(dx) > Math.abs(dy);
}
