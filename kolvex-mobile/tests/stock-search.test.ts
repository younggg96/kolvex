import assert from "node:assert/strict";
import test from "node:test";
import { matchesStock } from "../src/lib/stockSearch";

test("the list search matches tickers and names like the Web", () => {
  assert.ok(matchesStock("", "NVDA"));
  assert.ok(matchesStock("  ", "NVDA"));
  assert.ok(matchesStock("$nvd", "NVDA"));
  assert.ok(matchesStock("oracle", "ORCL", undefined, "Oracle Corporation"));
  assert.ok(matchesStock("特斯拉", "TSLA", "特斯拉"));
  assert.ok(!matchesStock("apple", "NVDA", null, "NVIDIA"));
});
