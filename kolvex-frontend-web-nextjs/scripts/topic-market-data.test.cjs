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
    { exports: fixture.exports, Map, Number },
  );
  return fixture.exports;
}

const lib = load("lib/topicMarketData.ts");
const plain = (value) => JSON.parse(JSON.stringify(value));

const indicator = (id, extra = {}) => ({
  id,
  name_zh: id,
  name_en: id,
  group: "rates",
  frequency: "daily",
  unit: "percent",
  change_unit: "bp",
  source: "",
  source_url: "",
  series_id: id,
  method: "level",
  status: "ready",
  value: 4.1,
  period: "2026-12-19",
  previous_value: 4.07,
  previous_period: "2026-12-18",
  change: 3,
  history: [],
  ...extra,
});

test("only topics with matching data have a mapping", () => {
  assert.deepEqual(Object.keys(lib.TOPIC_MARKET_DATA).sort(), [
    "fed_policy",
    "growth",
    "inflation",
    "labor",
    "treasury_yields",
  ]);
  for (const key of ["dollar_fx", "commodities", "crypto", "index_trend", "other"])
    assert.equal(lib.TOPIC_MARKET_DATA[key], undefined);
  assert.equal(lib.MACRO_TAB_HREF, "/dashboard?tab=macro");
  assert.equal(lib.EXPECTATIONS_TAB_HREF, "/dashboard?tab=expectations");
});

test("indicator facts keep mapping order, skip missing values and mark stale ones", () => {
  const snapshot = {
    status: "partial",
    indicators: [
      indicator("spread", { status: "stale", change: null }),
      indicator("us2y", { status: "unavailable", value: null }),
      indicator("us10y"),
    ],
  };
  const facts = plain(lib.indicatorFacts(snapshot, ["us10y", "us2y", "spread", "missing"]));
  assert.deepEqual(
    facts.map((f) => [f.id, f.stale, f.change]),
    [
      ["us10y", false, 3],
      ["spread", true, null],
    ],
  );
  assert.deepEqual(plain(lib.indicatorFacts(null, ["us10y"])), []);
  assert.deepEqual(
    plain(lib.indicatorFacts({ indicators: [indicator("cpi", { value: NaN })] }, ["cpi"])),
    [],
  );
});

test("FedWatch fact needs odds and a meeting, and hides a zero hike", () => {
  const snapshot = {
    status: "ready",
    as_of: "2026-12-21T20:00:00Z",
    fetched_at: null,
    meeting_date: "2027-01-28",
    probabilities: { cut: 22.5, cut_25: 22.5, cut_50_plus: 0, unchanged: 77.5, hike: 0 },
    outcomes: [],
  };
  assert.deepEqual(plain(lib.fedWatchFact(snapshot)), {
    meeting_date: "2027-01-28",
    cut: 22.5,
    unchanged: 77.5,
    hike: null,
    as_of: "2026-12-21T20:00:00Z",
    stale: false,
  });
  const hiking = {
    ...snapshot,
    status: "stale",
    probabilities: { ...snapshot.probabilities, hike: 4 },
  };
  assert.equal(lib.fedWatchFact(hiking).hike, 4);
  assert.equal(lib.fedWatchFact(hiking).stale, true);
  assert.equal(lib.fedWatchFact({ ...snapshot, status: "unavailable" }), null);
  assert.equal(lib.fedWatchFact({ ...snapshot, status: "pending" }), null);
  assert.equal(lib.fedWatchFact({ ...snapshot, probabilities: null }), null);
  assert.equal(lib.fedWatchFact({ ...snapshot, meeting_date: undefined }), null);
  assert.equal(lib.fedWatchFact(undefined), null);
});
