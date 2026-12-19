import test from "node:test";
import assert from "node:assert/strict";
import {
  barsPerPoint,
  candlePaths,
  columnPath,
  coord,
  linePath,
} from "../src/lib/chart/plotPaths";
import { firstIndex } from "../src/lib/chart/graph";
import type { PriceBar } from "../src/lib/technicalTypes";

const bar = (
  open: number,
  high: number,
  low: number,
  close: number,
  volume: number | null = null,
): PriceBar => ({ date: "2026-12-17", open, high, low, close, volume });
const plain = { filled: true, plain: true, outlined: false };
const volume = { floor: 100, height: 20, max: 10 };
const down = (price: number) => 100 - price;
const count = (path: string, command: string) => path.split(command).length - 1;

test("coordinates keep one decimal and their sign", () => {
  for (const value of [0, 3, -3, 1.25, -0.04, -0.06, 12.34, -120.96, 99.99])
    assert.ok(Math.abs(Number(coord(value)) - value) <= 0.0501, String(value));
  assert.equal(coord(-0.06), "-0.1");
  assert.equal(coord(-0.04), "0");
  assert.equal(coord(99.96), "100");
});

test("bars are only grouped when several share one point", () => {
  assert.equal(barsPerPoint(8), 1);
  assert.equal(barsPerPoint(1), 1);
  assert.equal(barsPerPoint(0.6), 1);
  assert.equal(barsPerPoint(0.2), 5);
  assert.equal(barsPerPoint(0), 1);
});

test("a line breaks at missing values and keeps the spikes of grouped bars", () => {
  const x = (i: number) => i;
  assert.equal(
    linePath([1, 2, null, 4, 5], 0, 9, 1, x, (v) => v),
    "M0,1L1,2M3,4L4,5",
  );
  const spiky = [5, 5, 90, 5, 5, 5, -40, 5];
  const grouped = linePath(spiky, 0, 7, 4, x, (v) => v);
  assert.equal(grouped, "M1.5,5L1.5,90L5.5,5L5.5,-40");
  // Each point is crossed once: the next stroke starts at the end nearer to the last one.
  assert.equal(
    linePath([0, 9, 1, 8], 0, 3, 2, x, (v) => v),
    "M0.5,0L0.5,9L2.5,8L2.5,1",
  );
  // A smooth average stays one point per group instead of turning into steps.
  assert.equal(
    linePath([10, 11, 12, 13], 0, 3, 2, x, (v) => v),
    "M0.5,10.5L2.5,12.5",
  );
});

test("groups stay on the same bars while the window pans", () => {
  const values = Array.from({ length: 40 }, (_, i) => Math.sin(i) * 10);
  const at = (from: number) =>
    linePath(
      values,
      from,
      39,
      4,
      (i) => i,
      (v) => v,
    );
  // Past the first, partly cut group both windows draw the same stroke at every point.
  const strokes = (path: string) =>
    path
      .slice(1)
      .split("L")
      .map((point) => point.split(",").map(Number))
      .filter(([x]) => x >= 12)
      .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  assert.equal(strokes(at(12)).length, 14);
  assert.deepEqual(strokes(at(8)), strokes(at(12)));
  assert.deepEqual(strokes(at(9)), strokes(at(12)));
});

test("histogram columns split by sign and keep the tallest of a group", () => {
  const y = (v: number) => 50 - v;
  const values = [3, -2, 9, null, -7, 1];
  const up = columnPath(values, true, 0, 5, 3, 0.3, (i) => i * 10, y);
  const below = columnPath(values, false, 0, 5, 3, 0.3, (i) => i * 10, y);
  assert.equal(count(up, "M"), 2);
  assert.match(up, /,41h1v9/);
  assert.match(below, /,50h1v7/);
});

test("wide candles draw body and wick, hollow ones leave the body empty", () => {
  const bars = [bar(10, 20, 5, 15, 5), bar(15, 18, 8, 9, 0)];
  const [up, falling] = candlePaths(
    bars,
    0,
    1,
    10,
    (i) => i * 10 + 5,
    down,
    [{ filled: false, plain: false, outlined: true }, plain],
    volume,
  );
  assert.equal(up.wicks, "M5,80V85M5,90V95");
  assert.equal(up.bodies, "");
  assert.equal(count(up.outlines, "M"), 1);
  assert.match(up.volume, /v-10h/);
  assert.equal(falling.wicks, "M15,82V92");
  assert.equal(falling.bodies, "M11.9,85h6.2v6h-6.2Z");
  assert.equal(falling.outlines, "");
  assert.equal(falling.volume, "");
});

test("candles as thin as their wick are one stroke with the full range", () => {
  const bars = [bar(10, 20, 5, 15), bar(12, 12, 12, 12)];
  const [up] = candlePaths(
    bars,
    0,
    1,
    1.2,
    (i) => i,
    down,
    [plain, plain],
    volume,
  );
  assert.equal(up.bodies, "");
  // A bar that never moved is still one point tall.
  assert.equal(up.wicks, "M0,80V95M1,88V89");
  const styled = { ...plain, plain: false };
  assert.notEqual(
    candlePaths(bars, 0, 1, 1.2, (i) => i, down, [styled, styled], volume)[0]
      .bodies,
    "",
  );
});

test("grouped candles span open to close, the extremes and the largest volume", () => {
  const bars = [
    bar(10, 12, 9, 11, 2),
    bar(11, 30, 10, 12, 8),
    bar(12, 13, 2, 4, 5),
  ];
  const [up, falling] = candlePaths(
    bars,
    0,
    2,
    0.33,
    (i) => i,
    down,
    [plain, plain],
    volume,
  );
  assert.equal(up.wicks, "");
  assert.equal(falling.wicks, "M1,70V98");
  assert.match(falling.volume, /v-16h/);
});

test("an opinion's bar is the one a scan of every date finds", () => {
  const dates = ["05", "05", "08", "09", "09", "12"].map((d) => `2026-12-${d}`);
  for (let day = 1; day <= 15; day++) {
    const date = `2026-12-${String(day).padStart(2, "0")}`;
    for (const list of [dates, dates.slice(0, 1), []]) {
      assert.equal(
        firstIndex(list, (d) => d >= date, -1),
        list.findIndex((d) => d >= date),
      );
      assert.equal(
        firstIndex(list, (d) => d > date, list.length) - 1,
        list.findLastIndex((d) => d <= date),
      );
    }
  }
});
