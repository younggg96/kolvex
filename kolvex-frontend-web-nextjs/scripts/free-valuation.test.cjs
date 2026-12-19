// Public valuation calculator: the starting figures and the price table.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

function load(file) {
  const fixture = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 },
    }).outputText,
    {
      exports: fixture.exports,
      require: (name) => load(path.join("lib", `${name.replace("./", "")}.ts`)),
    },
  );
  return fixture.exports;
}
const { stockBasis, priceAt, priceLadder, PE_STEPS, PEG_STEPS } = load("lib/freeValuation.ts");
const plain = (value) => JSON.parse(JSON.stringify(value));
const row = (extra = {}) => ({
  symbol: "NVDA",
  quote_type: "EQUITY",
  currency: "USD",
  price: 141.22,
  trailing_pe: { value: 14.802936, status: null },
  ...extra,
});

test("picking a stock recovers its reported earnings per share", () => {
  assert.deepEqual(plain(stockBasis(row())), { price: 141.22, eps: "9.54", issue: null });
  const small = stockBasis(row({ price: 1, trailing_pe: { value: 80, status: null } }));
  assert.equal(small.eps, "0.0125");
});

test("a stock without usable earnings says why and fills nothing in", () => {
  const none = { value: null, status: null };
  const cases = [
    [{ trailing_pe: { value: null, status: "loss" } }, "loss", 141.22],
    [{ quote_type: "ETF", trailing_pe: none }, "fund", 141.22],
    [{ currency: "HKD" }, "currency", null],
    [{ trailing_pe: none }, "missing", 141.22],
    [{ price: null }, "missing", null],
  ];
  for (const [extra, issue, price] of cases)
    assert.deepEqual(plain(stockBasis(row(extra))), { price, eps: "", issue });
});

test("the P/E table prices each step against today's price", () => {
  const steps = plain(priceLadder("10", 175));
  assert.deepEqual(
    steps.map((step) => step.multiple),
    [10, 15, 17.5, 20, 25, 30, 40],
  );
  assert.deepEqual(
    steps.filter((step) => step.current),
    [{ multiple: 17.5, pe: 17.5, value: 175, gap: 0, current: true }],
  );
  assert.equal(steps.at(-1).value, 400);
  assert.ok(Math.abs(steps[0].gap - (100 / 175 - 1) * 100) < 1e-9);
});

test("the PEG table turns growth into a P/E", () => {
  const steps = plain(priceLadder("10", 150, "20"));
  assert.deepEqual(
    steps.map((step) => [step.multiple, step.pe, step.value]),
    [
      [0.5, 10, 100],
      [0.75, 15, 150],
      [1, 20, 200],
      [1.5, 30, 300],
      [2, 40, 400],
    ],
  );
});

test("without a price there is no comparison and no current row", () => {
  const steps = priceLadder("5", null);
  assert.equal(steps.length, PE_STEPS.length);
  assert.ok(steps.every((step) => step.gap === null && !step.current));
  assert.equal(priceLadder("5", null, "10").length, PEG_STEPS.length);
});

test("missing or non-positive inputs give no result instead of a made-up one", () => {
  for (const bad of ["", "0", "-1", "abc"]) {
    assert.equal(priceLadder(bad, 100).length, 0);
    assert.equal(priceLadder("5", 100, bad).length, 0);
    assert.equal(priceAt("5", bad, 100), null);
  }
  assert.equal(priceAt("5", "22", 100).value, 110);
});
