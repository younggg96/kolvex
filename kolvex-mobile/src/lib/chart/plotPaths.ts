// Path data for the native chart. A zoom step writes thousands of coordinates, which the SVG
// view then reads back one by one, so every number and segment left out here counts twice.
import type { PriceBar } from "../technicalTypes";

type Series = readonly (number | null | undefined)[];
type Scale = (value: number) => number;

/** One decimal, a fifth of a Retina pixel. `toFixed` took a quarter of every zoom step. */
export function coord(value: number): string {
  const tenths = Math.round(value * 10);
  const size = Math.abs(tenths);
  const rest = size % 10;
  const whole = (size - rest) / 10;
  return `${tenths < 0 ? "-" : ""}${whole}${rest ? `.${rest}` : ""}`;
}

/**
 * Bars that share one point of width. Zoomed far out they cover each other, so they are drawn
 * as one. Groups start at fixed bar indices and do not shift while the chart pans.
 */
export const barsPerPoint = (slot: number) =>
  slot > 0 ? Math.max(1, Math.floor(1 / slot)) : 1;

/**
 * A line through `values`. Grouped bars become one upright stroke from their lowest to their highest
 * value, starting at the end nearer to the line so far: going back and forth inside every point
 * would double the edges to rasterise, the largest cost of a zoomed-out oscillator. Where the
 * stroke would be about as short as the line is wide, its middle keeps a smooth average smooth.
 */
export function linePath(
  values: Series,
  from: number,
  to: number,
  group: number,
  xOf: Scale,
  yOf: Scale,
): string {
  let d = "";
  /** The value the line has reached; null lifts the pen. */
  let pen: number | null = null;
  const add = (x: string, value: number) => {
    d += `${pen === null ? "M" : "L"}${x},${coord(yOf(value))}`;
    pen = value;
  };
  const end = Math.min(to, values.length - 1);
  for (let start = from - (from % group); start <= end; start += group) {
    const last = Math.min(start + group - 1, end);
    let low = Infinity;
    let high = -Infinity;
    for (let i = Math.max(start, from); i <= last; i++) {
      const value = values[i];
      if (value === null || value === undefined) continue;
      if (value < low) low = value;
      if (value > high) high = value;
    }
    if (low > high) {
      pen = null;
      continue;
    }
    const x = coord(xOf((start + last) / 2));
    if (low !== high && Math.abs(yOf(low) - yOf(high)) < 2) {
      add(x, (low + high) / 2);
      continue;
    }
    const down: boolean =
      pen !== null && Math.abs(pen - high) < Math.abs(pen - low);
    add(x, down ? high : low);
    if (low !== high) add(x, down ? low : high);
  }
  return d;
}

/** The columns of a histogram above (`up`) or below zero. */
export function columnPath(
  values: Series,
  up: boolean,
  from: number,
  to: number,
  group: number,
  slot: number,
  xOf: Scale,
  yOf: Scale,
): string {
  let d = "";
  const width = Math.max(1, slot * group * 0.6);
  const zero = yOf(0);
  const end = Math.min(to, values.length - 1);
  for (let start = from - (from % group); start <= end; start += group) {
    const first = Math.max(start, from);
    const last = Math.min(start + group - 1, end);
    let tallest: number | null = null;
    for (let i = first; i <= last; i++) {
      const value = values[i];
      if (value === null || value === undefined || value >= 0 !== up) continue;
      if (tallest === null || Math.abs(value) > Math.abs(tallest))
        tallest = value;
    }
    if (tallest === null) continue;
    const y = yOf(tallest);
    const left = xOf((first + last) / 2) - width / 2;
    d += `M${coord(left)},${coord(Math.min(y, zero))}h${coord(width)}v${coord(Math.max(1, Math.abs(y - zero)))}h-${coord(width)}Z`;
  }
  return d;
}

export type CandleStyle = {
  /** The body is filled, so it hides the wick behind it. */
  filled: boolean;
  /** Body, border and wick share one colour. */
  plain: boolean;
  /** The border has a colour of its own. */
  outlined: boolean;
};
type CandlePaths = {
  wicks: string;
  bodies: string;
  outlines: string;
  volume: string;
};

/** Rising, then falling candles: one path per part and direction, however many bars show. */
export function candlePaths(
  bars: readonly PriceBar[],
  from: number,
  to: number,
  slot: number,
  xOf: Scale,
  yOf: Scale,
  styles: readonly [up: CandleStyle, down: CandleStyle],
  volume: { floor: number; height: number; max: number },
): [up: CandlePaths, down: CandlePaths] {
  const empty = () => ({ wicks: "", bodies: "", outlines: "", volume: "" });
  const paths: [CandlePaths, CandlePaths] = [empty(), empty()];
  const group = barsPerPoint(slot);
  const width = Math.max(slot * group * 0.62, 1);
  const widthText = coord(width);
  const inner = coord(Math.max(width - 1, 1));
  const floor = coord(volume.floor);
  const end = Math.min(to, bars.length - 1);
  for (let start = from - (from % group); start <= end; start += group) {
    const first = Math.max(start, from);
    const last = Math.min(start + group - 1, end);
    const { open } = bars[first];
    const { close } = bars[last];
    let { high, low } = bars[first];
    let traded = bars[first].volume ?? 0;
    for (let i = first + 1; i <= last; i++) {
      high = Math.max(high, bars[i].high);
      low = Math.min(low, bars[i].low);
      traded = Math.max(traded, bars[i].volume ?? 0);
    }
    const side = close >= open ? 0 : 1;
    const path = paths[side];
    const style = styles[side];
    const x = xOf((first + last) / 2);
    const cx = coord(x);
    const left = coord(x - width / 2);
    const top = yOf(Math.max(open, close));
    const bottom = yOf(Math.min(open, close));
    const tall = Math.max(bottom - top, 1);
    const highY = yOf(high);
    const lowY = yOf(low);
    if (volume.height > 0 && traded > 0)
      path.volume += `M${left},${floor}h${widthText}v-${coord(Math.min(traded / volume.max, 1) * volume.height)}h-${widthText}Z`;
    // As wide as its wick and in the same colour, a body adds nothing to the line.
    if (width === 1 && style.plain) {
      path.wicks += `M${cx},${coord(highY)}V${coord(Math.max(lowY, highY + 1))}`;
      continue;
    }
    // The wick stops at an empty body, so a hollow candle stays empty.
    path.wicks += style.filled
      ? `M${cx},${coord(highY)}V${coord(lowY)}`
      : `M${cx},${coord(highY)}V${coord(top)}M${cx},${coord(bottom)}V${coord(lowY)}`;
    if (style.filled)
      path.bodies += `M${left},${coord(top)}h${widthText}v${coord(tall)}h-${widthText}Z`;
    if (style.outlined)
      path.outlines += `M${coord(x - width / 2 + 0.5)},${coord(top + 0.5)}h${inner}v${coord(Math.max(tall - 1, 1))}h-${inner}Z`;
  }
  return paths;
}
