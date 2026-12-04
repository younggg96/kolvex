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
      compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText,
    { exports: fixture.exports, Math, Number, Object, Map, Set },
  );
  return fixture.exports;
}

const lib = load("lib/positionManagement.ts");
const plain = (value) => JSON.parse(JSON.stringify(value));

const accounts = [
  {
    cash_balance: -2000,
    portfolio_positions: [
      { symbol: "AAPL", units: 20, price: 200, position_type: "equity" },
      { symbol: "SQQQ", units: 10, price: 40, position_type: "equity" },
    ],
  },
  {
    cash_balance: 1000,
    portfolio_positions: [
      { symbol: "AAPL", units: 5, price: 200, position_type: "equity" },
      {
        symbol: "AAPL 270115C",
        underlying_symbol: "AAPL",
        units: 1,
        price: 2,
        position_type: "option",
      },
      { symbol: "TSLA", units: -2, price: 300, position_type: "equity" },
    ],
  },
];

test("exposure: cash and margin debt sit beside securities, not inside them", () => {
  const s = lib.summarizeExposure(accounts);
  assert.equal(s.longValue, 4000 + 400 + 1000 + 200);
  assert.equal(s.shortValue, 600);
  assert.equal(s.securitiesValue, 5000);
  assert.equal(s.cash, -1000);
  assert.equal(s.netValue, 4000);
  assert.equal(s.exposurePct, 125);
  assert.equal(s.usesMargin, true);
  assert.equal(s.cashPct, -25);
});

test("exposure: no percentages when net value is not positive", () => {
  const s = lib.summarizeExposure([
    { cash_balance: -500, portfolio_positions: [{ symbol: "X", units: 1, price: 100 }] },
  ]);
  assert.equal(s.exposurePct, null);
  assert.equal(s.usesMargin, false);
});

test("rows: options merge into their underlying; deltas follow the user's targets", () => {
  const plan = lib.parsePlan({ maxPositionPct: 100, targets: { aapl: 100 } });
  const rows = lib.buildPositionRows(accounts, 4000, plan);
  assert.deepEqual(plain(rows.map((r) => r.symbol)), ["AAPL", "TSLA", "SQQQ"]);
  const aapl = rows[0];
  assert.equal(aapl.value, 5200);
  assert.equal(aapl.shares, 25);
  assert.equal(aapl.hasOptions, true);
  assert.equal(aapl.weightPct, 130);
  assert.equal(aapl.overCap, true);
  assert.equal(aapl.deltaValue, -1200);
  assert.equal(aapl.deltaShares, -6);
  assert.equal(rows[1].deltaValue, null);
  assert.equal(rows[1].overCap, false);
});

test("exposure adjustment: distance to the target exposure", () => {
  const s = lib.summarizeExposure(accounts);
  assert.equal(lib.exposureAdjustment(s, lib.parsePlan({ targetExposurePct: 100 })), -1000);
  assert.equal(lib.exposureAdjustment(s, lib.EMPTY_PLAN), null);
});

test("plan parsing drops invalid values and upper-cases symbols", () => {
  assert.deepEqual(
    plain(
      lib.parsePlan({
        targetExposurePct: "80",
        maxPositionPct: 150,
        targets: { nvda: 20, bad: -1, " ": 5, msft: "x" },
      }),
    ),
    { targetExposurePct: 80, maxPositionPct: null, targets: { NVDA: 20 } },
  );
  assert.deepEqual(plain(lib.parsePlan(null)), plain(lib.EMPTY_PLAN));
  assert.equal(lib.parsePctInput("", 100), null);
  assert.equal(lib.parsePctInput("12.5", 100), 12.5);
  assert.equal(lib.parsePctInput("abc", 100), undefined);
  assert.equal(lib.targetsTotal(lib.parsePlan({ targets: { A: 10, B: 15 } }), ["a"]), 10);
});
