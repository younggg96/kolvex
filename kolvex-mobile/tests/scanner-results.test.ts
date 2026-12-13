import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SORT,
  scannerReason,
  stopDistance,
  nextSort,
  scannerResults,
} from "../src/lib/scannerResults";
import type { ScannerCandidate } from "../src/lib/tradeOs";
const base = { checks: [], strategy_code: "test", status_reason: null };
const candidates: ScannerCandidate[] = [
  {
    ...base,
    symbol: "B",
    status: "BLOCKED",
    sources: ["reddit"],
    rs20_pct: "bad",
  },
  {
    ...base,
    symbol: "A",
    status: "ENTRY_PENDING",
    sources: ["reddit", "etf"],
    rs20_pct: "-2",
  },
  {
    ...base,
    symbol: "C",
    status: "SIGNAL_CONFIRMED",
    sources: ["youtube"],
    rs20_pct: "12",
  },
  { ...base, symbol: "D", status: "EXPIRED" },
];
test("Scanner counts use the selected source before text and status filters", () => {
  const matched = scannerResults(
    candidates,
    "reddit",
    "watch",
    " b ",
    DEFAULT_SORT,
  );
  assert.deepEqual(matched.counts, { signals: 1, watch: 2, all: 2 });
  assert.equal(matched.rows[0].symbol, "B");
  assert.deepEqual(
    scannerResults(candidates, "stocks", "signals", "", DEFAULT_SORT).rows,
    [candidates[2]],
  );
});
test("Scanner keeps missing values last in either direction and ranks actionable signals first", () => {
  const symbols = (sort = DEFAULT_SORT) =>
    scannerResults(candidates, "all", "all", "", sort)
      .rows.map((r) => r.symbol)
      .join("");
  assert.equal(symbols(), "CABD");
  assert.equal(symbols(nextSort(DEFAULT_SORT, "rs")), "ACBD");
  assert.equal(symbols(nextSort(DEFAULT_SORT, "status")), "CABD");
  assert.equal(symbols(nextSort(DEFAULT_SORT, "symbol")), "ABCD");
});

test("Scanner explains blocked setups and preserves unknown codes", () => {
  assert.equal(scannerReason("EARNINGS_BLACKOUT"), "未来 5 个交易日内有财报。");
  assert.equal(scannerReason("NEW_RULE"), "NEW_RULE");
  assert.equal(scannerReason(null), null);
});
test("Stop distance requires a stop and a valid percentage", () => {
  const row = {
    ...candidates[1],
    suggested_stop: "91",
    stop_distance_pct: "5.27",
  };
  assert.equal(stopDistance(row), " (−5.3%)");
  assert.equal(stopDistance({ ...row, suggested_stop: undefined }), "");
  assert.equal(stopDistance({ ...row, stop_distance_pct: undefined }), "");
});
