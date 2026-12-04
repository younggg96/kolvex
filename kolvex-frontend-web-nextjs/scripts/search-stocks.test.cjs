const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
function load() {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(`${__dirname}/../lib/searchStocks.ts`, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, Map });
  return module.exports;
}
const { rankStockResults } = load();
const rank = (overrides) =>
  Array.from(
    rankStockResults({
      catalogue: [],
      market: [],
      query: "",
      typedTicker: null,
      marketSettled: false,
      limit: 8,
      ...overrides,
    }),
    (stock) => `${stock.ticker}:${stock.name}`,
  );

test("finds listed companies creators never covered, by company name", () => {
  assert.deepEqual(
    rank({
      query: "palantir",
      catalogue: [{ ticker: "NVDA", name: "NVIDIA" }],
      market: [{ symbol: "PLTR", name: "Palantir Technologies Inc." }],
      marketSettled: true,
    }),
    ["PLTR:Palantir Technologies Inc."],
  );
});
test("covered stocks lead at equal strength and are not duplicated", () => {
  const result = rank({
    query: "apple",
    catalogue: [{ ticker: "AAPL", name: "AAPL" }],
    market: [
      { symbol: "APLE", name: "Apple Hospitality Reit" },
      { symbol: "AAPL", name: "Apple Inc" },
    ],
    marketSettled: true,
  });
  assert.deepEqual(result, ["APLE:Apple Hospitality Reit", "AAPL:Apple Inc"]);
  const covered = rank({
    query: "apple",
    catalogue: [{ ticker: "AAPL", name: "Apple Inc" }],
    market: [
      { symbol: "APLE", name: "Apple Hospitality" },
      { symbol: "AAPL", name: "Apple Inc" },
    ],
    marketSettled: true,
  });
  assert.deepEqual(covered, ["AAPL:Apple Inc", "APLE:Apple Hospitality"]);
});
test("keeps market matches whose name does not contain the query", () => {
  assert.deepEqual(
    rank({
      query: "google",
      market: [{ symbol: "GOOGL", name: "Alphabet Inc-Cl A" }],
      marketSettled: true,
    }),
    ["GOOGL:Alphabet Inc-Cl A"],
  );
});
test("a typed ticker opens directly until the lookup answers without it", () => {
  assert.deepEqual(rank({ query: "apple", typedTicker: "APPLE" }), ["APPLE:APPLE"]);
  assert.deepEqual(
    rank({
      query: "apple",
      typedTicker: "APPLE",
      market: [{ symbol: "AAPL", name: "Apple Inc" }],
      marketSettled: true,
    }),
    ["AAPL:Apple Inc"],
  );
  assert.deepEqual(rank({ query: "zzzq", typedTicker: "ZZZQ", marketSettled: false }), [
    "ZZZQ:ZZZQ",
  ]);
  assert.deepEqual(
    rank({
      query: "nvda",
      typedTicker: "NVDA",
      market: [{ symbol: "NVDA", name: "Nvidia Corporation" }],
      marketSettled: true,
    }),
    ["NVDA:Nvidia Corporation"],
  );
});
test("returns nothing without a query and respects the limit", () => {
  assert.deepEqual(rank({ query: "", market: [{ symbol: "A", name: "A" }] }), []);
  const market = Array.from({ length: 12 }, (_, i) => ({
    symbol: `AB${String.fromCharCode(65 + i)}`,
    name: `Ab ${i}`,
  }));
  assert.equal(rank({ query: "ab", market, marketSettled: true }).length, 8);
});
