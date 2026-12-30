const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
function compile(file) {
  const module = { exports: {} };
  const output = ts.transpileModule(read(file), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const load = (id) => (id.startsWith("./") ? compile(`lib/${id.slice(2)}.ts`) : require(id));
  vm.runInNewContext(output, { module, exports: module.exports, require: load, Intl });
  return module.exports;
}
const glance = compile("lib/marketGlance.ts");
const plain = (value) => JSON.parse(JSON.stringify(value));

test("heatmap counts leave out stocks without a move", () => {
  const stocks = [1.2, -0.4, 0.001, null, 3].map((change_percent) => ({ change_percent }));
  assert.deepEqual(plain(glance.heatmapCounts({ industries: [{ stocks }] })), {
    up: 2,
    down: 1,
    flat: 1,
  });
});

test("strongest and weakest need every quote", () => {
  const items = [{ symbol: "XLK" }, { symbol: "XLE" }, { symbol: "XLF" }];
  const quotes = {
    XLK: { changePercent: -0.2 },
    XLE: { changePercent: -1.5 },
    XLF: { changePercent: -0.1 },
  };
  const { strongest, weakest } = glance.extremes(items, quotes);
  assert.deepEqual([strongest.item.symbol, weakest.item.symbol], ["XLF", "XLE"]);
  assert.equal(glance.extremes(items, { ...quotes, XLF: undefined }), null);
});

test("upcoming events skip the past and put important ones first", () => {
  const event = (id, event_date, importance, extra = {}) => ({
    id,
    event_date,
    importance,
    is_hot: false,
    status: "published",
    starts_at: null,
    timing: "all_day",
    ...extra,
  });
  const now = Date.parse("2026-12-29T18:00:00Z");
  const events = [
    event("later", "2027-01-08", "high"),
    event("minor", "2026-12-30", "low"),
    event("done", "2026-12-29", "high", { starts_at: "2026-12-29T13:30:00Z" }),
    event("draft", "2026-12-30", "high", { status: "draft" }),
    event("soon", "2026-12-31", "high"),
  ];
  const ids = (list) => [...glance.upcomingEvents(list, "2026-12-29", 3, now)].map((e) => e.id);
  assert.deepEqual(ids(events), ["soon", "later"]);
  assert.deepEqual(ids([events[1], events[2]]), ["minor"]);
});

test("the leading outcome ignores ones without a price", () => {
  const outcomes = [
    { label: "Yes", probability: 37 },
    { label: "No", probability: 63 },
    { label: "Other", probability: null },
  ];
  assert.deepEqual(plain(glance.leadingOutcome({ outcomes })), { label: "No", probability: 63 });
  assert.equal(glance.leadingOutcome({ outcomes: [outcomes[2]] }), null);
});

test("every other tab has one card, in the tabs' order", () => {
  const market = read("components/decision/Market.tsx");
  const tabs = [...market.match(/const MARKET_TABS = \[([\s\S]*?)\]/)[1].matchAll(/"(\w+)"/g)].map(
    (match) => match[1],
  );
  const cards = [
    ...read("components/decision/MarketGlance.tsx").matchAll(/Glance title=\{title\("(\w+)"\)\}/g),
  ].map((match) => match[1]);
  assert.equal(tabs[0], "overview");
  assert.deepEqual(cards, tabs.slice(1));
  for (const tab of tabs) assert.match(market, new RegExp(`<TabsContent value="${tab}"`));
});
