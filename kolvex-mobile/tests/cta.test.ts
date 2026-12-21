import test from "node:test";
import assert from "node:assert/strict";
import {
  flowDirection,
  indexPoints,
  isCompleteSnapshot,
  ppDelta,
  rangeHistory,
} from "../src/lib/cta";

const snapshot = {
  date: "2026-12-18",
  close: 5821.37,
  position: 62.5,
  change: 1.25,
  percentile: 71.2,
  triggers: [{ days: 20, level: 5700, distance: -2.1, trend: 1 }],
  scenarios: [{ move: -2, week: -10, month: -30 }],
  history: [{ date: "2026-12-18", close: 5821.37, position: 62.5 }],
  backtest: {
    start: "2016-12-19",
    returnPct: 80,
    benchmark: 190,
    drawdown: -20,
  },
};

test("a snapshot missing any section counts as unavailable, as on the Web", () => {
  assert.equal(isCompleteSnapshot(snapshot), true);
  assert.equal(isCompleteSnapshot({ ...snapshot, history: [] }), false);
  assert.equal(isCompleteSnapshot({ ...snapshot, triggers: undefined }), false);
  assert.equal(isCompleteSnapshot({ ...snapshot, backtest: null }), false);
  assert.equal(isCompleteSnapshot(null), false);
});

test("history ranges keep the latest sessions; 10Y keeps all", () => {
  const history = Array.from({ length: 300 }, (_, index) => ({
    date: String(index),
    close: index,
    position: 0,
  }));
  assert.equal(rangeHistory(history, "3M").length, 63);
  assert.equal(rangeHistory(history, "3M")[62].date, "299");
  assert.equal(rangeHistory(history, "1Y").length, 252);
  assert.equal(rangeHistory(history, "10Y").length, 300);
});

test("changes are signed percentage points; rounding to zero is flat", () => {
  assert.equal(ppDelta(1.254), "+1.25");
  assert.equal(ppDelta(-0.4), "−0.40");
  assert.equal(ppDelta(0.001), "0.00");
  assert.equal(flowDirection(0.004), "flat");
  assert.equal(flowDirection(0.2), "buy");
  assert.equal(flowDirection(-0.2), "sell");
  assert.equal(indexPoints(5821.3), "5,821.30");
});
