import assert from "node:assert/strict";
import test from "node:test";
import { rankStockResults } from "../src/lib/searchStocks";
process.env.EXPO_PUBLIC_API_URL = "https://backend.example.test/api/v1";

test("Market lookup replaces a provisional ticker with the company match", () => {
  const input = {
    catalogue: [],
    market: [],
    query: "apple",
    typedTicker: "APPLE",
    marketSettled: false,
    limit: 8,
  };
  assert.equal(rankStockResults(input)[0].ticker, "APPLE");
  assert.deepEqual(
    rankStockResults({
      ...input,
      marketSettled: true,
      market: [{ symbol: "AAPL", name: "Apple Inc." }],
    }),
    [{ ticker: "AAPL", name: "Apple Inc." }],
  );
});
test("Covered stocks win ties, duplicates gain names and aliases are retained", () => {
  const rows = rankStockResults({
    catalogue: [{ ticker: "ABZ", name: "ABZ" }],
    market: [
      { symbol: "ABC", name: "First" },
      { symbol: "ABZ", name: "Covered" },
      { symbol: "XYZ", name: "Former name" },
      { symbol: "AB", name: "Exact" },
    ],
    query: "ab",
    typedTicker: "AB",
    marketSettled: true,
    limit: 8,
  });
  assert.deepEqual(
    rows.map((r) => r.ticker),
    ["AB", "ABZ", "ABC", "XYZ"],
  );
  assert.equal(rows[1].name, "Covered");
});
test("A cleared or superseded search never issues a delayed request", async (t) => {
  const { searchMarket } = await import("../src/lib/marketSearch");
  const request = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ results: [] }),
  );
  const controller = new AbortController();
  assert.deepEqual(await searchMarket("", controller.signal), []);
  const pending = searchMarket("old", controller.signal);
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  assert.equal(request.mock.callCount(), 0);
});
test("Market requests encode company names and reject malformed responses", async (t) => {
  const { searchMarket } = await import("../src/lib/marketSearch");
  const { signal } = new AbortController();
  t.mock.method(globalThis, "fetch", async (url: string) => {
    assert.equal(
      url,
      "https://backend.example.test/api/v1/market/search?q=a%26b%20inc",
    );
    return Response.json({ results: [{ symbol: null }] });
  });
  await assert.rejects(searchMarket("a&b inc", signal, 0), /无效数据/);
});
