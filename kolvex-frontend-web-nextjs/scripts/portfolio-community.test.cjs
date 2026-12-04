const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const ROOT = path.join(__dirname, "..");
function load(file) {
  const module = { exports: {} };
  const require = (name) => {
    if (name === "./clientCache") return { invalidateClientCache() {} };
    throw new Error(`unexpected import ${name}`);
  };
  vm.runInNewContext(
    ts.transpileModule(fs.readFileSync(path.join(ROOT, file), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017 },
    }).outputText,
    { exports: module.exports, module, require },
  );
  return module.exports;
}
const community = load("lib/portfolioCommunity.ts");

test("join form defaults to proportions only", () => {
  const settings = community.communitySettingsFrom(null);
  assert.equal(settings.show_position_weight, true);
  assert.equal(settings.show_pnl_percent, true);
  assert.equal(settings.show_positions_count, true);
  for (const key of community.COMMUNITY_AMOUNT_KEYS) assert.equal(settings[key], false, key);
  assert.equal(community.sharesAmounts(settings), false);
});

test("join form keeps the owner's saved choices", () => {
  const settings = community.communitySettingsFrom({
    show_total_value: true,
    show_position_weight: false,
    hidden_accounts: ["a"],
  });
  assert.equal(settings.show_total_value, true);
  assert.equal(settings.show_position_weight, false);
  assert.equal(community.sharesAmounts(settings), true);
  assert.equal("hidden_accounts" in settings, false);
});

test("options are listed under their underlying stock", () => {
  const option = {
    symbol: "AAPL270115C00250000",
    position_type: "option",
    underlying_symbol: "AAPL",
    option_type: "call",
    strike_price: 250,
    expiration_date: "2027-01-15",
  };
  assert.equal(community.holdingTicker(option), "AAPL");
  assert.equal(community.optionDetail(option, true), "看涨 · $250 · 2027-01-15");
  assert.equal(
    community.optionDetail({ ...option, option_type: "P" }, false),
    "Put · $250 · 2027-01-15",
  );
  assert.equal(community.optionDetail({ position_type: "equity" }, false), null);
  assert.equal(community.holdingTicker({ symbol: "NVDA", position_type: "equity" }), "NVDA");
});

test("members without a name get a stable label, never an email", () => {
  const member = { display_name: null, user_id: "ab12cd34-0000" };
  assert.equal(community.memberName(member, true), "Kolvex 用户 AB12");
  assert.equal(community.memberName(member, false), "Kolvex user AB12");
  assert.equal(community.memberName({ ...member, display_name: "alice" }, true), "alice");
});
