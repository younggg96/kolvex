const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

function load(globals = {}) {
  const fixture = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(
      fs.readFileSync(path.join(__dirname, "..", "lib/holdingValuation.ts"), "utf8"),
      { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 } },
    ).outputText,
    { exports: fixture.exports, ...globals },
  );
  return fixture.exports;
}
const plain = (value) => JSON.parse(JSON.stringify(value));
const lib = load();

const line = (symbol, forward, extra = {}) => ({
  symbol,
  name: symbol,
  price: 10,
  changePercent: 1,
  valuation: {
    forward_pe: { value: forward, status: null },
    market_cap: 1,
    fifty_day_average: 10,
  },
  ...extra,
});

test("held stocks are merged across accounts, largest first, without options", () => {
  const accounts = [
    {
      portfolio_positions: [
        { symbol: "aapl", security_name: "Apple", units: 1, price: 200 },
        { symbol: "TSLA", security_name: "Tesla", units: -2, price: 300 },
        { symbol: "NVDA 270115C", position_type: "option", units: 9, price: 900 },
      ],
    },
    { portfolio_positions: [{ symbol: "AAPL", units: 4, price: 200 }] },
    {},
  ];
  assert.deepEqual(plain(lib.heldStocks(accounts)), [
    { symbol: "AAPL", name: "Apple" },
    { symbol: "TSLA", name: "Tesla" },
  ]);
});

test("missing and not-meaningful values stay last in both directions", () => {
  const lines = [
    line("LOSS", null),
    line("B", 30),
    { ...line("X", 1), valuation: undefined },
    line("A", 5),
  ];
  const order = (direction) =>
    plain(lib.sortValuations(lines, "forward_pe", direction).map((row) => row.symbol));
  assert.deepEqual(order("desc"), ["B", "A", "LOSS", "X"]);
  assert.deepEqual(order("asc"), ["A", "B", "LOSS", "X"]);
  assert.deepEqual(plain(lines.map((row) => row.symbol)), ["LOSS", "B", "X", "A"]);
});

test("moving averages sort by the distance shown, not by the average itself", () => {
  const near = line("NEAR", 1, { price: 99 });
  near.valuation = { ...near.valuation, fifty_day_average: 100 };
  const above = line("ABOVE", 1, { price: 12 });
  const sorted = lib.sortValuations([near, above], "fifty_day", "desc");
  assert.deepEqual(plain(sorted.map((row) => row.symbol)), ["ABOVE", "NEAR"]);
  assert.equal(lib.averageGap(87.45, 0), null);
  assert.ok(Math.abs(lib.averageGap(99, 100) + 1) < 1e-9);
});

test("batches are merged and every symbol without a row is reported", async () => {
  const symbols = Array.from({ length: 31 }, (_, index) => `S${index}`);
  const calls = [];
  const response = (stocks) => ({
    as_of: "2026-12-16T14:00:00Z",
    source: "Yahoo Finance",
    thresholds: {},
    stocks,
    unavailable: [],
  });
  const fetcher = (ok) => async (url) => {
    const batch = decodeURIComponent(url.split("symbols=")[1]).split(",");
    calls.push(batch.length);
    return {
      ok: ok(batch),
      json: async () =>
        response(Object.fromEntries(batch.map((symbol) => [symbol, { forward_pe: {} }]))),
    };
  };
  const partial = load({ fetch: fetcher((batch) => batch.length > 1) });
  const data = await partial.loadValuations([...symbols, "BAD SYMBOL"], null);
  assert.deepEqual(calls, [30, 1]);
  assert.equal(Object.keys(data.stocks).length, 30);
  assert.deepEqual(plain(data.unavailable), ["S30", "BAD SYMBOL"]);
  const down = load({ fetch: fetcher(() => false) });
  await assert.rejects(down.loadValuations(symbols, null), /unavailable/);
});

test("market caps keep US notation", () => {
  assert.equal(lib.compactDollars(973_970_000), "$973.97M");
  assert.equal(lib.compactDollars(130_270_000_000), "$130.27B");
});
