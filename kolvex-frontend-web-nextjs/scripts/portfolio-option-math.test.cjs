const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const root = path.join(__dirname, "..");

function load(file) {
  const fixture = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(fs.readFileSync(path.join(root, file), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText,
    { exports: fixture.exports, String },
  );
  return fixture.exports;
}

const utils = load("components/portfolio/allocation/utils.ts");

test("option bias: long call and short put lean bullish, long put and short call bearish", () => {
  assert.equal(utils.optionBias("call", 1), "bullish");
  assert.equal(utils.optionBias("put", -2), "bullish");
  assert.equal(utils.optionBias("put", 3), "bearish");
  assert.equal(utils.optionBias("call", -1), "bearish");
  assert.equal(utils.optionBias(undefined, 1), undefined);
  assert.equal(utils.optionBias("call", 0), undefined);
});

test("option type prefers the stored field over the OCC symbol", () => {
  assert.equal(utils.optionTypeOf({ option_type: "PUT", symbol: "AAPL270115C00150000" }), "put");
  assert.equal(utils.optionTypeOf({ symbol: "SOFI  270115C00022000" }), "call");
  assert.equal(utils.optionTypeOf({ symbol: "AAPL" }), undefined);
});

test("no reader guesses whether an option cost is per share or per contract", () => {
  // The holdings API returns per-share premiums; a guess divides real costs by 100
  // and turns a 90% loss into a gain.
  const files = [
    "lib/portfolioApi.ts",
    "components/portfolio/OptionPositionsTable.tsx",
    "components/portfolio/hooks/usePortfolioSort.ts",
    "components/portfolio/allocation/useSectorData.ts",
  ];
  for (const file of files) {
    const source = fs.readFileSync(path.join(root, file), "utf8");
    assert.doesNotMatch(source, /looksLikeContractCost|normalizeOptionCost/, file);
  }
});
