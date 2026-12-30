const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

function load(file, mocks = {}) {
  const module = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    { module, exports: module.exports, Date, Map, Intl, require: (name) => mocks[name] },
  );
  return module.exports;
}
const observations = load("lib/marketObservations.ts");
const { marketRangePercent } = load("lib/marketSeries.ts", {
  "./chart/quote": load("lib/chart/quote.ts"),
  "./clientCache": {},
  "./marketObservations": observations,
  "./marketObservationsApi": {},
  "./stockTrends": {},
});

const year = observations.marketCalendarDate().slice(0, 4);
const beforeYear = { date: `${year - 1}-12-31`, value: 100 };
const inYear = { date: `${year}-01-02`, value: 110 };
const quote = { price: 150, previousClose: 151.5, change: -1.5, changePercent: -0.99 };

test("1D is the quote's session change and needs no history", () => {
  assert.equal(marketRangePercent("1D", quote, []), -0.99);
  assert.equal(marketRangePercent("1D", undefined, [beforeYear, inYear]), undefined);
});

test("1D follows a newer extended-hours price, like the trend cards", () => {
  const extended = { ...quote, marketTime: 1_000, postMarketPrice: 153, postMarketTime: 2_000 };
  assert.equal(marketRangePercent("1D", extended, []), 2);
});

test("longer ranges compare the quote with the range baseline, not the prior close", () => {
  assert.equal(marketRangePercent("YTD", quote, [beforeYear, inYear]), 50);
  assert.equal(marketRangePercent("1M", quote, [{ date: `${year}-01-02`, value: 120 }]), 25);
});

test("without a quote the last close of the history is used", () => {
  assert.equal(marketRangePercent("YTD", undefined, [beforeYear, inYear]), 10);
});

test("missing history or a listing inside the range has no change, never today's move", () => {
  assert.equal(marketRangePercent("YTD", quote, []), undefined);
  assert.equal(marketRangePercent("YTD", quote, [inYear]), undefined);
});
