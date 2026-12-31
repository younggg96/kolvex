/** Creator calls marked on the price chart: how nearby bars share one marker, and which one a tap hits. */

export type CallCounts = { bullish: number; bearish: number; other: number };

/** One marker on the plot. `bars` are the bars it stands for; it is drawn on the last of them. */
export interface CallGroup {
  index: number;
  bars: number[];
  entry: CallCounts;
}

interface Columns {
  firstIndex: number;
  lastIndex: number;
  xOf: (index: number) => number;
}

/** Markers closer than this many px merge into one. */
const MIN_GAP = 20;
/** How far from a marker a tap may land and still select it. */
const TAP_REACH = 14;

/**
 * Visible calls closer than `MIN_GAP` px share one marker on the latest bar, with summed
 * counts, so a long window never stacks triangles and numbers on top of each other.
 */
export function mergeNearbyCalls(
  calls: ReadonlyMap<number, CallCounts>,
  { firstIndex, lastIndex, xOf }: Columns,
): CallGroup[] {
  const merged: Array<CallGroup & { startX: number }> = [];
  const visible = Array.from(calls.entries())
    .filter(([index]) => index >= firstIndex && index <= lastIndex)
    .sort(([a], [b]) => a - b);
  for (const [index, entry] of visible) {
    const x = xOf(index);
    const group = merged[merged.length - 1];
    if (group && x - group.startX < MIN_GAP) {
      group.index = index;
      group.bars.push(index);
      group.entry = {
        bullish: group.entry.bullish + entry.bullish,
        bearish: group.entry.bearish + entry.bearish,
        other: group.entry.other + entry.other,
      };
    } else {
      merged.push({ index, bars: [index], startX: x, entry });
    }
  }
  return merged;
}

/** The marker a tap on `bar` at `x` selects: the one holding that bar, else the nearest in reach. */
export function callGroupAt(
  calls: ReadonlyMap<number, CallCounts>,
  columns: Columns,
  bar: number,
  x: number,
): CallGroup | null {
  const groups = mergeNearbyCalls(calls, columns);
  const holding = groups.find((group) => group.bars.includes(bar));
  if (holding) return holding;
  let nearest: CallGroup | null = null;
  let reach = TAP_REACH;
  for (const group of groups) {
    const distance = Math.abs(columns.xOf(group.index) - x);
    if (distance <= reach) {
      nearest = group;
      reach = distance;
    }
  }
  return nearest;
}
