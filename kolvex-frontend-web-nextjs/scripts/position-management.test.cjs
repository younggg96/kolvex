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

test("options without an underlying are grouped by their OCC root; hidden rows are skipped", () => {
  const rows = lib.buildPositionRows(
    [
      {
        cash_balance: 0,
        portfolio_positions: [
          { symbol: "SPCX270617P00050000", units: 1, price: 54, position_type: "option" },
          { symbol: "SOFI  270115C00022000", units: 1, price: 2, position_type: "option" },
          { symbol: "HIDE", units: 10, price: 10, is_hidden: true },
        ],
      },
    ],
    10000,
    lib.EMPTY_PLAN,
  );
  assert.deepEqual(plain(rows.map((r) => [r.symbol, r.value, r.hasOptions])), [
    ["SPCX", 5400, true],
    ["SOFI", 200, true],
  ]);
  const s = lib.summarizeExposure([
    {
      cash_balance: 0,
      portfolio_positions: [{ symbol: "HIDE", units: 1, price: 5, is_hidden: true }],
    },
  ]);
  assert.equal(s.securitiesValue, 0);
});

test("presets fill exposure and cap and are recognised", () => {
  const plan = lib.applyPreset(lib.parsePlan({ targets: { A: 5 } }), "balanced");
  assert.equal(plan.targetExposurePct, 90);
  assert.equal(plan.maxPositionPct, 15);
  assert.equal(plan.targets.A, 5);
  assert.equal(lib.matchingPreset(plan), "balanced");
  assert.equal(lib.matchingPreset({ ...plan, maxPositionPct: 16 }), null);
});

test("proportional targets scale to exposure and spread what is above the cap", () => {
  const rows = [
    { symbol: "A", value: 6000 },
    { symbol: "B", value: 3000 },
    { symbol: "C", value: 1000 },
    { symbol: "S", value: -500 }, // short: no target
  ];
  // no cap: plain scaling to 80
  assert.deepEqual(plain(lib.proportionalTargets(rows, 80, null)), { A: 48, B: 24, C: 8 });
  // cap 40: A capped, its excess spread over B and C 3:1
  const capped = lib.proportionalTargets(rows, 80, 40);
  assert.deepEqual(plain(capped), { A: 40, B: 30, C: 10 });
  // cascading: B also capped once A's excess arrives
  assert.deepEqual(plain(lib.proportionalTargets(rows, 90, 35)), { A: 35, B: 35, C: 20 });
  // everyone capped: total stays below the exposure target
  const all = lib.proportionalTargets(rows, 100, 20);
  assert.deepEqual(plain(all), { A: 20, B: 20, C: 20 });
  // rounding never pushes the total over
  const odd = lib.proportionalTargets(
    [
      { symbol: "X", value: 1 },
      { symbol: "Y", value: 1 },
      { symbol: "Z", value: 1 },
    ],
    100,
    null,
  );
  assert.ok(Object.values(odd).reduce((a, b) => a + b, 0) <= 100);
  assert.deepEqual(plain(lib.proportionalTargets(rows, 0, null)), {});
});

test("plan check reports margin, the largest holding and top-5 share", () => {
  const s = lib.summarizeExposure(accounts);
  const rows = lib.buildPositionRows(accounts, s.netValue, lib.EMPTY_PLAN);
  const check = lib.checkPlan(s, rows);
  assert.equal(check.largest.symbol, rows[0].symbol);
  assert.equal(check.holdings, rows.length);
  assert.equal(check.top5Pct, 100);
  assert.ok(check.marginPct > 0);
});
