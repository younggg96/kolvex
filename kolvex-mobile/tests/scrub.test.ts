import assert from "node:assert/strict";
import test from "node:test";
import { isSidewaysDrag, scrubIndex } from "../src/lib/scrub";

test("the nearest point to the finger, clamped to the chart", () => {
  // Five points at 0, 25, 50, 75 and 100 of a 100pt chart.
  assert.equal(scrubIndex(0, 100, 5), 0);
  assert.equal(scrubIndex(12, 100, 5), 0);
  assert.equal(scrubIndex(13, 100, 5), 1);
  assert.equal(scrubIndex(50, 100, 5), 2);
  assert.equal(scrubIndex(100, 100, 5), 4);
  assert.equal(scrubIndex(-30, 100, 5), 0);
  assert.equal(scrubIndex(180, 100, 5), 4);
});

test("no width or a single point gives the last point", () => {
  assert.equal(scrubIndex(40, 0, 5), 4);
  assert.equal(scrubIndex(40, 100, 1), 0);
  assert.equal(scrubIndex(40, 100, 0), 0);
});

test("sideways drags scrub; vertical ones and small jitters scroll the page", () => {
  assert.equal(isSidewaysDrag(12, 3), true);
  assert.equal(isSidewaysDrag(-12, 3), true);
  assert.equal(isSidewaysDrag(3, 12), false);
  assert.equal(isSidewaysDrag(3, 1), false);
  assert.equal(isSidewaysDrag(10, 10), false);
});
