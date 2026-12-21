import test from "node:test";
import assert from "node:assert/strict";
import { priceTick, type FlashMemory } from "../src/lib/priceFlash";

/** Feeds values through priceTick as successive renders would; returns each direction. */
function run(
  steps: [number | null | undefined, string | undefined][],
  start: FlashMemory = {},
) {
  let memory = start;
  return steps.map(([value, identity]) => {
    const tick = priceTick(memory, value, identity);
    memory = tick.memory;
    return tick.direction ?? null;
  });
}

test("first data never flashes; later moves flash up or down", () => {
  assert.deepEqual(
    run([
      [100, "AAPL"],
      [101, "AAPL"],
      [100.5, "AAPL"],
    ]),
    [null, "up", "down"],
  );
});

test("an unchanged value does not flash", () => {
  assert.deepEqual(
    run([
      [100, "AAPL"],
      [100, "AAPL"],
    ]),
    [null, null],
  );
});

test("a missing value is skipped and the last value is kept", () => {
  // The Web clears `value` while the user scrubs a chart; the next tick compares
  // against the value from before the gap.
  assert.deepEqual(
    run([
      [100, "AAPL"],
      [undefined, "AAPL"],
      [null, "AAPL"],
      [Number.NaN, "AAPL"],
      [99, "AAPL"],
    ]),
    [null, null, null, null, "down"],
  );
});

test("a new identity is a new series, not a tick", () => {
  const first = priceTick({}, 100, "AAPL");
  const switched = priceTick(first.memory, 400, "MSFT");
  assert.equal(switched.reset, true);
  assert.equal(switched.direction, undefined);
  const next = priceTick(switched.memory, 401, "MSFT");
  assert.equal(next.reset, false);
  assert.equal(next.direction, "up");
});

test("switching identity while the value is missing still resets", () => {
  const first = priceTick({}, 100, "AAPL");
  const gap = priceTick(first.memory, undefined, "MSFT");
  assert.equal(gap.reset, true);
  assert.deepEqual(gap.memory, { identity: "MSFT" });
  assert.equal(priceTick(gap.memory, 400, "MSFT").direction, undefined);
});
