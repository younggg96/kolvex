export type ChartWindow = {
  count: number;
  offset: number;
  length: number;
  /** Fewest and most bars a window may show; the Web's advanced chart allows 8 to all. */
  min?: number;
  max?: number;
};
const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));
export function normalizedWindow(value: ChartWindow): ChartWindow {
  const length = Math.max(0, Math.floor(value.length));
  const count = clamp(
    Math.round(value.count),
    Math.min(value.min ?? 15, length),
    Math.min(value.max ?? 240, length),
  );
  return {
    ...value,
    length,
    count,
    offset: clamp(Math.round(value.offset), 0, Math.max(0, length - count)),
  };
}
export function panWindow(
  value: ChartWindow,
  dx: number,
  width: number,
): ChartWindow {
  const current = normalizedWindow(value);
  if (!Number.isFinite(dx) || !Number.isFinite(width) || width <= 0)
    return current;
  return normalizedWindow({
    ...current,
    offset: current.offset + (dx / width) * current.count,
  });
}
export function pinchWindow(value: ChartWindow, ratio: number): ChartWindow {
  const current = normalizedWindow(value);
  if (!Number.isFinite(ratio) || ratio <= 0) return current;
  const next = normalizedWindow({ ...current, count: current.count / ratio });
  return normalizedWindow({
    ...next,
    offset: current.offset + (current.count - next.count) / 2,
  });
}

/**
 * Zoom around the bar index under the pointer. Works on fractions of a bar, so many small
 * trackpad steps add up; `normalizedWindow` rounds the result for display.
 */
export function zoomWindowAt(
  value: ChartWindow,
  factor: number,
  index: number,
): ChartWindow {
  const { length, count, offset } = value;
  if (!Number.isFinite(factor) || factor <= 0 || !Number.isFinite(index))
    return value;
  const start = length - offset - count;
  const ratio = count > 0 ? clamp((index - start) / count, 0, 1) : 1;
  const next = clamp(
    count * factor,
    Math.min(value.min ?? 15, length),
    Math.min(value.max ?? 240, length),
  );
  const nextStart = start + (count - next) * ratio;
  return {
    ...value,
    count: next,
    offset: clamp(length - nextStart - next, 0, Math.max(0, length - next)),
  };
}

/**
 * Points drawn beyond each edge of a plot, so a pan has candles to reveal. Capped, because a
 * chart filling a large display would otherwise need a canvas several screens wide.
 */
export const panBuffer = (width: number) => Math.min(width * 0.75, 900);
/** This share of the buffer used up, the next window starts drawing in the background. */
const PAN_REBASE = 0.55;

/**
 * Where a pan of `dx` from `start` leads. `travel` follows the pointer inside a candle;
 * `settled` is where the plot rests once it snaps to `next`, its whole-bar window.
 */
export function bufferedPan(
  start: ChartWindow,
  dx: number,
  width: number,
  renderedOffset: number,
) {
  const next = panWindow(start, dx, width);
  const slot = width / start.count;
  const offset = clamp(start.offset + dx / slot, 0, start.length - start.count);
  const ahead = Math.abs(offset - renderedOffset) * slot;
  const moved = next.offset !== renderedOffset;
  const buffer = panBuffer(width);
  return {
    next,
    travel: (offset - start.offset) * slot,
    settled: (next.offset - start.offset) * slot,
    rebase: moved && ahead >= buffer * PAN_REBASE,
    /** The drawn candles are about to run out: the next window cannot wait. */
    urgent: moved && ahead >= buffer * 0.9,
  };
}
