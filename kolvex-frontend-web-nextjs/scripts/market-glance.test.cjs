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

test("the next meeting's reading is the likeliest move", () => {
  const move = (cut, unchanged, hike) => plain(glance.likeliestMove({ cut, unchanged, hike }));
  assert.deepEqual(move(0, 15, 85), { key: "hike", odds: 85 });
  assert.deepEqual(move(4, 96, null), { key: "unchanged", odds: 96 });
});

test("today's readings lead the overview and share the glance cards' requests", () => {
  const market = read("components/decision/Market.tsx");
  assert.ok(market.indexOf("<MarketReadings />") < market.indexOf("<MarketGlance "));
  const cards = read("components/decision/MarketGlance.tsx");
  const keys = [
    ...read("components/decision/MarketReadings.tsx").matchAll(/useCachedResource\(\s*("[^"]+")/g),
  ].map((match) => match[1]);
  assert.equal(keys.length, 4);
  for (const key of keys) assert.ok(cards.includes(key), key);
});

test("the largest companies come first, one tile per company", () => {
  const stock = (symbol, name, market_cap) => ({ symbol, name, market_cap });
  const industries = [
    { stocks: [stock("GOOG", "Alphabet Inc.", 39), stock("GOOGL", "Alphabet Inc.", 40)] },
    { stocks: [stock("NVDA", "NVIDIA", 50), stock("JPM", "JPMorgan", 8)] },
  ];
  const symbols = (count) => [...glance.largestStocks({ industries }, count)].map((s) => s.symbol);
  assert.deepEqual(symbols(3), ["NVDA", "GOOGL", "JPM"]);
  assert.deepEqual(symbols(1), ["NVDA"]);
});

test("sector bars need every quote", () => {
  const items = [{ symbol: "XLK" }, { symbol: "XLE" }, { symbol: "XLF" }];
  const quotes = {
    XLK: { changePercent: -0.2 },
    XLE: { changePercent: -1.5 },
    XLF: { changePercent: -0.1 },
  };
  assert.deepEqual(
    [...glance.rankedMoves(items, quotes)].map((move) => move.item.symbol),
    ["XLF", "XLK", "XLE"],
  );
  assert.equal(glance.rankedMoves(items, { ...quotes, XLF: undefined }), null);
});

test("an event's name drops its dated note and what follows", () => {
  const names = [
    ["12月芝加哥PMI（12月30日9:45）：预期55.3，前值57.4", "12月芝加哥PMI"],
    ["周度初请失业金（12月31日8:30）；美股全天交易", "周度初请失业金"],
    ["芯片出口管制法案1月1日自动生效（特朗普不签不否决）：中方警告", null],
    [
      "Constellation Brands (STZ) earnings (Jan 6 after close): EPS",
      "Constellation Brands (STZ) earnings",
    ],
    ["（1月4日）", null],
  ];
  for (const [title, name] of names) assert.equal(glance.eventName(title), name ?? title);
});

test("one event's many dates take one prediction row", () => {
  const markets = ["a", "a", "b", "c"].map((event_title, id) => ({ id, event_title }));
  assert.deepEqual(
    [...glance.topMarkets(markets, 2)].map((market) => market.id),
    [0, 2],
  );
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
