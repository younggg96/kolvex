import test from "node:test";
import assert from "node:assert/strict";
import {
  panWindow,
  bufferedPan,
  panBuffer,
  pinchWindow,
  normalizedWindow,
} from "../src/lib/chartWindow";
test("horizontal pan maps pixels to bar offsets and clamps both data edges", () => {
  const w = { length: 200, count: 60, offset: 0 };
  assert.equal(panWindow(w, 160, 320).offset, 30);
  assert.equal(panWindow(w, -320, 320).offset, 0);
  assert.equal(panWindow(w, 9999, 320).offset, 140);
});
test("pinch preserves the visible center when there is data on both sides", () => {
  const w = { length: 200, count: 60, offset: 30 };
  assert.deepEqual(pinchWindow(w, 2), { length: 200, count: 30, offset: 45 });
  assert.deepEqual(pinchWindow(w, 0.5), { length: 200, count: 120, offset: 0 });
});
test("short histories and extreme pinch ratios cannot produce an invalid window", () => {
  assert.deepEqual(normalizedWindow({ length: 5, count: 60, offset: 50 }), {
    length: 5,
    count: 5,
    offset: 0,
  });
  assert.equal(
    pinchWindow({ length: 500, count: 60, offset: 0 }, 100).count,
    15,
  );
  assert.equal(
    pinchWindow({ length: 500, count: 60, offset: 0 }, 0.01).count,
    240,
  );
});
test("invalid gesture dimensions and ratios do not move the chart", () => {
  const w = { length: 200, count: 60, offset: 20 };
  assert.deepEqual(panWindow(w, 12, 0), w);
  assert.deepEqual(pinchWindow(w, NaN), w);
  assert.deepEqual(pinchWindow(w, 0), w);
});
test("buffered drag moves within a candle and clamps at history boundaries", () => {
  const w = { length: 200, count: 60, offset: 0 };
  const small = bufferedPan(w, 3, 1200, 0);
  assert.equal(small.travel, 3);
  assert.equal(small.settled, 0);
  assert.equal(small.next.offset, 0);
  assert.equal(small.rebase, false);
  assert.equal(bufferedPan(w, -200, 1200, 0).travel, 0);
  // 140 bars of history at 20pt each, however far the pointer goes.
  assert.equal(bufferedPan(w, 5000, 1200, 140).travel, 2800);
  assert.equal(bufferedPan(w, 5000, 1200, 140).rebase, false);
});
test("long Mac drags rebase sparingly and settle on the same bars as normal pan", () => {
  const w = { length: 500, count: 65, offset: 0 };
  let rendered = 0;
  let updates = 0;
  for (let dx = 5; dx <= 600; dx += 5) {
    const result = bufferedPan(w, dx, 1800, rendered);
    assert.deepEqual(result.next, panWindow(w, dx, 1800));
    if (result.rebase) {
      rendered = result.next.offset;
      updates++;
    }
  }
  assert.equal(updates, 1);
  assert.equal(bufferedPan(w, 0, 1800, rendered).next.offset, 0);
});
test("a pan waits for background drawing until the buffered candles run out", () => {
  const w = { length: 500, count: 60, offset: 0 };
  const within = bufferedPan(w, 600, 1200, 0);
  assert.equal(within.rebase, true);
  assert.equal(within.urgent, false);
  const beyond = bufferedPan(w, panBuffer(1200), 1200, 0);
  assert.equal(beyond.urgent, true);
});
test("a settled pan rests where its whole-bar window is drawn", () => {
  const w = { length: 500, count: 60, offset: 30 };
  for (const dx of [-333, -7, 11, 250]) {
    const move = bufferedPan(w, dx, 1200, w.offset);
    assert.equal(move.settled, (move.next.offset - w.offset) * 20);
    assert.ok(Math.abs(move.settled - move.travel) <= 10);
  }
});
