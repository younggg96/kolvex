import test from "node:test";
import assert from "node:assert/strict";
import {
  totals,
  openPnl,
  positionFigures,
  portfolioCSV,
  exportRows,
  periodLabel,
  totalPnl,
} from "../src/lib/portfolio";
import {
  parseManualImport,
  buildManualImportPrompt,
} from "../src/lib/portfolioManualImport";
import {
  summarizeExposure,
  buildPositionRows,
  applyPreset,
  EMPTY_PLAN,
  proportionalTargets,
  parsePlan,
  parsePctInput,
  checkPlan,
} from "../src/lib/positionManagement";
const stock = {
  id: "stock",
  symbol: "TEST",
  units: 10,
  price: 100,
  average_purchase_price: 90,
};
const option = {
  id: "opt",
  symbol: "TEST270115C00100000",
  position_type: "option",
  units: -1,
  price: 2,
  average_purchase_price: 3,
};
const account = {
  id: "a",
  account_name: "=unsafe",
  cash_balance: -100,
  portfolio_positions: [stock, option],
};
test("Combine option contracts with shares and preserve margin debt", () => {
  assert.deepEqual(totals([account]), {
    net: 700,
    cash: -100,
    securities: 800,
  });
  const summary = summarizeExposure([account]);
  assert.equal(summary.usesMargin, true);
  const rows = buildPositionRows(
    [account],
    summary.netValue,
    parsePlan({ targets: { test: 50 }, maxPositionPct: 20 }),
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].deltaShares, -4);
  assert.equal(rows[0].overCap, true);
  assert.equal(checkPlan(summary, rows).top5Pct, 100);
  assert.equal(openPnl(option), 100);
  assert.equal(totalPnl([stock, option]), 200);
  assert.equal(totalPnl([{ ...option, price: undefined }]), null);
  assert.equal(
    totals([
      { ...account, portfolio_positions: [{ ...stock, price: undefined }] },
    ]).net,
    null,
  );
  assert.equal(totals([{ ...account, cash_balance: undefined }]).net, null);
});
test("Capped proportional targets leave unallocated cash and exclude shorts", () => {
  const p = applyPreset(EMPTY_PLAN, "balanced");
  assert.deepEqual(
    proportionalTargets(
      [
        { symbol: "A", value: 20 },
        { symbol: "B", value: -5 },
      ],
      p.targetExposurePct!,
      p.maxPositionPct,
    ),
    { A: 15 },
  );
  assert.equal(parsePctInput("301", 300), undefined);
  assert.equal(parsePctInput("", 100), null);
  assert.equal(parsePctInput("0", 100), 0);
});
test("Manual import validates before replacement and CSV neutralizes spreadsheet formulas", () => {
  const payload = {
    accounts: [
      { name: "Fixture", positions: [{ symbol: "TEST", quantity: 2 }] },
    ],
  };
  assert.equal(parseManualImport(JSON.stringify(payload)).ok, true);
  assert.equal(
    parseManualImport(
      JSON.stringify({ accounts: [...payload.accounts, ...payload.accounts] }),
    ).ok,
    false,
  );
  assert.match(buildManualImportPrompt("en"), /kolvex_portfolio_import/);
  assert.match(buildManualImportPrompt("zh"), /JSON/);
  assert.match(portfolioCSV(exportRows([account])), /"'=unsafe"/);
  assert.equal(periodLabel("2026-01-01"), "2026-01-01");
  assert.match(periodLabel("2026-01-02T16:00:00Z"), /11:00 ET/);
});

test("A table row shows option cost per contract and short sizes unsigned", () => {
  const short = positionFigures(option);
  assert.deepEqual(
    [short.units, short.cost, short.value, short.pnl, short.perShare],
    [1, 300, 200, 100, 1],
  );
  assert.equal(short.short, true);
  const long = positionFigures({ ...stock, market_value: 1000 });
  assert.deepEqual(
    [long.units, long.cost, long.value, long.pnl, long.perShare],
    [10, 90, 1000, 100, 10],
  );
  const unpriced = positionFigures({
    ...stock,
    price: undefined,
    market_value: 900,
    weight_percent: 5,
  });
  assert.deepEqual(
    [unpriced.value, unpriced.pnl, unpriced.perShare, unpriced.weight],
    [null, null, null, null],
  );
});
