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

// Keep some extra candles on both sides of the Mac viewport. Rebase before
// reaching the edge so the pointer can keep moving while React commits.
export const PAN_BUFFER = 0.2;
export function bufferedPan(
  start: ChartWindow,
  dx: number,
  width: number,
  renderedOffset: number,
) {
  const next = panWindow(start, dx, width);
  const slot = width / start.count;
  const offset = clamp(start.offset + dx / slot, 0, start.length - start.count);
  const translation = (offset - renderedOffset) * slot;
  return {
    next,
    translation,
    rebase:
      Math.abs(translation) >= width * PAN_BUFFER * 0.8 &&
      next.offset !== renderedOffset,
  };
}
