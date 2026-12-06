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
  assert.equal(settings.allow_comments, true);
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
  assert.equal(community.holdingTicker({ symbol: "NVDA", position_type: "equity" }), "NVDA");
});

test("members without a name get a stable label, never an email", () => {
  const member = { display_name: null, user_id: "ab12cd34-0000" };
  assert.equal(community.memberName(member, true), "Kolvex 用户 AB12");
  assert.equal(community.memberName(member, false), "Kolvex user AB12");
  assert.equal(community.memberName({ ...member, display_name: "alice" }, true), "alice");
});

const PROPORTIONS_ONLY = {
  weight: true,
  return_percent: true,
  positions_count: true,
  total_value: false,
  total_pnl: false,
  shares: false,
  position_value: false,
  position_pnl: false,
  position_cost: false,
};

test("private fields get no table column", () => {
  const columns = community.communityColumns(PROPORTIONS_ONLY, "equity");
  assert.deepEqual(
    Object.keys(columns).filter((key) => columns[key]),
    ["chart", "price", "return", "weight"],
  );
  const withCost = community.communityColumns(
    { ...PROPORTIONS_ONLY, position_cost: true, position_pnl: true },
    "option",
  );
  // Option P&L is worked out from contracts, so it stays hidden without them.
  assert.equal(withCost.cost, true);
  assert.equal(withCost.pnl, false);
  assert.equal(withCost.pnl_per_share, false);
});

test("holdings map to table rows with private fields masked", () => {
  const holding = {
    symbol: "NVDA",
    security_name: "NVIDIA",
    position_type: "equity",
    weight_percent: 40,
    return_percent: 12.5,
    price: 180,
    price_source: "market",
    price_as_of: "2026-12-05T21:00:00Z",
    price_session: "post",
    units: null,
    market_value: null,
    open_pnl: null,
    average_purchase_price: null,
  };
  const row = community.communityPosition(holding, {
    visible: PROPORTIONS_ONLY,
    last_synced_at: "2026-12-04T10:00:00Z",
  });
  assert.equal(row.units, "***");
  assert.equal(row.market_value, "***");
  assert.equal(row.average_purchase_price, "***");
  assert.equal(row.weight_percent, 40);
  assert.equal(row.return_percent, 12.5);
  assert.equal(row.price, 180);
  assert.equal(row.price_source, "market");
  assert.equal(row.price_session, "post");
  assert.equal(row.is_hidden, undefined);
});

const comment = (id, replies = [], extra = {}) => ({
  id,
  parent_id: null,
  author: { user_id: "u", display_name: null, avatar_url: null },
  body: id,
  deleted: false,
  created_at: "2026-12-06T00:00:00Z",
  is_mine: false,
  can_delete: true,
  replies,
  ...extra,
});

test("comment drafts are trimmed and capped", () => {
  assert.equal(community.commentText("  hi  "), "hi");
  assert.equal(community.commentText("   "), null);
  assert.equal(community.commentText("x".repeat(500)).length, 500);
  assert.equal(community.commentText("x".repeat(501)), null);
});

test("later comment pages skip comments already shown", () => {
  const merged = community.mergeCommentPages(
    [comment("a"), comment("b")],
    [comment("b"), comment("c")],
  );
  assert.equal(merged.map((item) => item.id).join(","), ["a", "b", "c"].join(","));
});

test("deleting keeps a placeholder only while replies remain", () => {
  const list = [comment("a", [comment("r1")]), comment("b")];
  const afterTop = community.removeComment(list, "a");
  assert.equal(afterTop[0].deleted, true);
  assert.equal(afterTop[0].body, null);
  assert.equal(afterTop[0].can_delete, false);
  assert.equal(
    community
      .removeComment(list, "b")
      .map((item) => item.id)
      .join(","),
    ["a"].join(","),
  );
  // The last reply under a deleted comment takes the placeholder with it.
  assert.equal(
    community
      .removeComment(afterTop, "r1")
      .map((item) => item.id)
      .join(","),
    ["b"].join(","),
  );
});

test("managed comments link to the page they sit on", () => {
  assert.equal(
    community.commentPageHref({ owner: { user_id: "a b" } }),
    "/dashboard/community/a%20b",
  );
});
