// Axis ticks and price zoom copied from the Web's lib/chart/graph.ts (compared by tests/web-source-parity.test.ts).
type GraphView = { start: number; end: number };

/** Indices whose date labels should be drawn: the visible window split into up to `maxTicks` even slots. */
export function dateTickIndices(
  view: GraphView,
  count: number,
  maxTicks = 6,
): number[] {
  const first = Math.max(Math.ceil(view.start), 0);
  const last = Math.min(Math.floor(view.end) - 1, count - 1);
  if (last < first) return [];
  const visible = last - first + 1;
  if (visible <= maxTicks)
    return Array.from({ length: visible }, (_, offset) => first + offset);
  const step = (visible - 1) / (maxTicks - 1);
  const ticks: number[] = [];
  for (let slot = 0; slot < maxTicks; slot++) {
    const index = Math.round(first + slot * step);
    if (!ticks.includes(index)) ticks.push(index);
  }
  return ticks;
}

/** Interior price rules; the high/low edges get their own labels instead. */
export function priceTickValues(lo: number, hi: number, target = 5): number[] {
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) return [];
  const raw = (hi - lo) / Math.max(target, 2);
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / power;
  const step =
    (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 2.5 ? 2.5 : unit <= 5 ? 5 : 10) *
    power;
  const ticks: number[] = [];
  for (let value = Math.ceil(lo / step) * step; value <= hi; value += step) {
    ticks.push(Math.round(value * 1e6) / 1e6);
  }
  return ticks;
}

/** Place labelled grid rules across the visible plot, including room outside the candle range. */
export function advancedPriceTickValues(
  priceAt: (y: number) => number,
  plotHeight: number,
) {
  const edge = Math.min(8, plotHeight / 4);
  return priceTickValues(
    priceAt(plotHeight - edge),
    priceAt(edge),
    Math.max(Math.round(plotHeight / 48), 4),
  );
}

/** Resize a linear price scale around a vertical anchor (0 = top, 1 = bottom). */
export function zoomPriceDomain(
  domain: { lo: number; hi: number },
  factor: number,
  ratio: number,
  referenceSpan: number,
) {
  const span = domain.hi - domain.lo;
  const nextSpan = Math.min(
    Math.max(span * factor, referenceSpan / 100),
    referenceSpan * 100,
  );
  const anchor = domain.hi - span * ratio;
  const hi = anchor + nextSpan * ratio;
  return { lo: hi - nextSpan, hi };
}

/**
 * The first of the sorted `dates` that has been `reached`, or `none`. A binary search, since every
 * zoom step places every opinion again.
 */
export function firstIndex(
  dates: string[],
  reached: (date: string) => boolean,
  none: number,
) {
  let low = 0;
  let high = dates.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (reached(dates[middle])) high = middle;
    else low = middle + 1;
  }
  return low < dates.length ? low : none;
}
