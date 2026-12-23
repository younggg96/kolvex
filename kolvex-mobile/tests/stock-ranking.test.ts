import assert from "node:assert/strict";
import test from "node:test";
import { reconcileStockObservationRanking as reconcile } from "../src/lib/stockDiscovery";

test("a new list applies at once", () => {
  const ranking = reconcile(null, "movers", { symbols: ["A", "B"] });
  assert.deepEqual(ranking.applied.symbols, ["A", "B"]);
  assert.equal(ranking.pending, null);
});

test("a new order waits as pending; the applied rows stay", () => {
  const first = reconcile(null, "movers", { symbols: ["A", "B"] });
  const next = reconcile(first, "movers", { symbols: ["B", "A"] });
  assert.deepEqual(next.applied.symbols, ["A", "B"]);
  assert.deepEqual(next.pending?.symbols, ["B", "A"]);
});

test("the same order updates in place and clears a pending one", () => {
  const first = reconcile(null, "movers", { symbols: ["A", "B"] });
  const pending = reconcile(first, "movers", { symbols: ["B", "A"] });
  const back = reconcile(pending, "movers", { symbols: ["A", "B"] });
  assert.equal(back.pending, null);
  // Nothing changed: the same object, so React skips the update.
  assert.equal(reconcile(back, "movers", { symbols: ["A", "B"] }), back);
});

test("another list, sort or search starts over", () => {
  const first = reconcile(null, "movers", { symbols: ["A", "B"] });
  const pending = reconcile(first, "movers", { symbols: ["B", "A"] });
  const other = reconcile(pending, "active", { symbols: ["C"] });
  assert.deepEqual(other.applied.symbols, ["C"]);
  assert.equal(other.pending, null);
});
