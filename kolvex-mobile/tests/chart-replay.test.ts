import test from "node:test";
import assert from "node:assert/strict";
import {
  advanceReplay,
  beginReplay,
  seekReplay,
  replayBars,
  replayWindow,
} from "../src/lib/chart/replay";
const bars = Array.from({ length: 20 }, (_, i) => ({
  open: i,
  close: i,
  low: i,
  high: i,
  volume: null,
  date: String(i),
}));
test("Replay picks inside the panned window and reveals only the selected prefix", () => {
  const view = { start: 2, end: 12 };
  assert.equal(beginReplay(bars.slice(0, 1), view), null);
  const s = beginReplay(bars, view)!;
  assert.equal(s.position, 6);
  assert.equal(s.offset, 8);
  assert.equal(replayBars(s), bars);
  const playing = seekReplay(s, s.position, true);
  assert.deepEqual(replayBars(playing), bars.slice(0, 7));
  assert.deepEqual(replayWindow(s.span, 15), { start: 6, end: 16 });
  assert.equal(advanceReplay(playing)?.position, 7);
  assert.equal(bars.length, 20);
});
test("Seeking pauses and playback stops at the last candle", () => {
  const s = beginReplay(bars, { start: 0, end: 20 })!;
  const end = advanceReplay(seekReplay(s, 18, true))!;
  assert.equal(end.position, 19);
  assert.equal(end.playing, false);
  assert.equal(advanceReplay(end), end);
  const start = seekReplay(end, -1);
  assert.equal(replayBars(start).length, 1);
  assert.equal(start.playing, false);
  assert.equal(advanceReplay(null), null);
});
