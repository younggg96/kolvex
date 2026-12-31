const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const { BACKEND_CONFIG, backendConfig } = require("./helpers/backend-config.cjs");

function load(file, mocks = {}, globals = {}) {
  const module = { exports: {} };
  const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  vm.runInNewContext(outputText, {
    module,
    exports: module.exports,
    AbortSignal,
    ...globals,
    require: (name) =>
      name === BACKEND_CONFIG
        ? backendConfig({ NEXT_PUBLIC_BACKEND_API_URL: "https://backend.example" })
        : mocks[name],
  });
  return module.exports;
}

const events = load("lib/chart/events.ts");
const report = (date, patch) => ({
  date,
  session: "post",
  eps_estimate: 1,
  reported_eps: 1.2,
  surprise_percent: 20,
  ...patch,
});
const rating = (date, action = "up", firm = "UBS") => ({
  date,
  action,
  firm,
  from_grade: "Hold",
  to_grade: "Buy",
});
const payload = (patch) => ({ symbol: "MU", earnings: [], ratings: [], ...patch });
/** Values from the module's own realm compare by content only as JSON. */
const plain = (value) => JSON.parse(JSON.stringify(value));

test("a failed source is null, both failed or malformed events are rejected", () => {
  assert.equal(events.isChartEvents(payload(), "MU"), true);
  assert.equal(
    events.isChartEvents(payload({ earnings: null, ratings: [rating("2026-12-07")] }), "MU"),
    true,
  );
  assert.equal(
    events.isChartEvents(
      payload({ earnings: [report("2027-03-24", { reported_eps: null, surprise_percent: null })] }),
      "MU",
    ),
    true,
  );
  for (const bad of [
    null,
    payload({ symbol: "NVDA" }),
    payload({ earnings: null, ratings: null }),
    payload({ earnings: undefined }),
    payload({ earnings: [report("soon")] }),
    payload({ earnings: [report("2026-12-17", { reported_eps: "4" })] }),
    payload({ ratings: [rating("2026-12-07", "main")] }),
    payload({ ratings: [null] }),
  ])
    assert.equal(events.isChartEvents(bad, "MU"), false);
});

test("indexes and futures ask for nothing", () => {
  for (const symbol of ["MU", "BRK-B", "SPY"]) assert.equal(events.hasChartEvents(symbol), true);
  for (const symbol of ["^GSPC", "GC=F", ""]) assert.equal(events.hasChartEvents(symbol), false);
});

test("a day lands on its own bar, the next session, or the bar that contains it", () => {
  const daily = ["2026-12-17", "2026-12-18", "2026-12-21"];
  assert.equal(events.barIndexOf(daily, "2026-12-18", false), 1);
  assert.equal(events.barIndexOf(daily, "2026-12-19", false), 2, "Saturday moves to Monday");
  assert.equal(events.barIndexOf(daily, "2026-12-16", false), -1, "before the first bar");
  assert.equal(events.barIndexOf(daily, "2026-12-24", false), 2, "its session is still to come");
  assert.equal(events.barIndexOf(daily, "2026-12-30", false), -1);
  const weekly = ["2026-12-07", "2026-12-14"];
  assert.equal(events.barIndexOf(weekly, "2026-12-11", true), 0);
  assert.equal(events.barIndexOf(weekly, "2026-12-18", true), 1);
  const intraday = ["2026-12-17", "2026-12-17", "2026-12-18"];
  assert.equal(events.barIndexOf(intraday, "2026-12-17", false), 0, "the session's first bar");
  assert.equal(events.barIndexOf([], "2026-12-17", false), -1);
});

test("scheduled reports never sit on a bar, and an unread source adds none", () => {
  const byBar = events.eventsByBar(
    ["2026-12-14", "2026-12-21", "2026-12-28"],
    payload({ earnings: [report("2026-12-17"), report("2027-01-02")], ratings: null }),
    true,
    "2026-12-31",
  );
  assert.deepEqual(plain([...byBar].map(([index, { earnings }]) => [index, earnings.length])), [
    [0, 1],
  ]);
});

test("close badges merge per row, and up with down becomes a plain rating badge", () => {
  const byBar = events.eventsByBar(
    ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07"],
    payload({
      earnings: [report("2026-12-02")],
      ratings: [
        rating("2026-12-01"),
        rating("2026-12-02"),
        rating("2026-12-04"),
        rating("2026-12-07", "down"),
      ],
    }),
    false,
    "2026-12-31",
  );
  const badges = (slot, first = 0) =>
    plain(events.eventBadges(byBar, { first, last: 4, xOf: (index) => index * slot, gap: 26 })).map(
      ({ kind, count, index }) => `${kind} ${count} @${index}`,
    );
  assert.deepEqual(badges(30), ["earnings 1 @1", "up 1 @0", "up 1 @1", "up 1 @3", "down 1 @4"]);
  assert.deepEqual(badges(20), ["earnings 1 @1", "up 2 @0", "mixed 2 @3"]);
  assert.deepEqual(badges(10), ["earnings 1 @1", "up 2 @0", "mixed 2 @3"], "groups do not chain");
  assert.deepEqual(badges(30, 4), ["down 1 @4"], "bars outside the view have no badge");
});

test("a narrow bar also reads the events beside it, newest first", () => {
  const byBar = events.eventsByBar(
    ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"],
    payload({ ratings: [rating("2026-12-01"), rating("2026-12-03", "down")] }),
    false,
    "2026-12-31",
  );
  const near = (index, reach) =>
    plain(events.eventsNear(byBar, index, reach).ratings.map(({ date }) => date));
  assert.deepEqual(near(1, 0), []);
  assert.deepEqual(near(1, 1), ["2026-12-03", "2026-12-01"]);
});

test("the proxy forwards a valid answer and turns an older backend's 404 into 503", async () => {
  let reply = { ok: true, json: async () => payload() };
  let asked;
  const { GET } = load(
    "app/api/market/chart-events/[symbol]/route.ts",
    {
      "next/server": {
        NextResponse: { json: (data, init) => ({ data, status: init?.status ?? 200 }) },
      },
      "@/lib/chart/events": events,
    },
    {
      fetch: async (url) => {
        asked = url;
        return reply;
      },
    },
  );
  const get = (symbol) => GET({ signal: new AbortController().signal }, { params: { symbol } });
  assert.equal((await get("mu")).status, 200);
  assert.equal(asked, "https://backend.example/api/v1/market/chart-events/MU");
  asked = null;
  assert.equal((await get("^GSPC")).status, 400);
  assert.equal(asked, null);
  reply = { ok: false, status: 404 };
  assert.equal((await get("MU")).status, 503);
  reply = { ok: true, json: async () => ({}) };
  assert.equal((await get("MU")).status, 503);
});
