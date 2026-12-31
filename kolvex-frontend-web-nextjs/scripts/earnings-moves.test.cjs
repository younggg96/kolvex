const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const cache = {};
function load(file) {
  if (cache[file]) return cache[file];
  const module = { exports: {} };
  cache[file] = module.exports;
  const source = fs.readFileSync(path.join(__dirname, "..", "lib", `${file}.ts`), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  vm.runInNewContext(outputText, {
    module,
    exports: module.exports,
    Intl,
    Date,
    require: (name) => (name === "./stockApi" ? {} : load(name.replace("./", ""))),
  });
  return module.exports;
}

const lib = load("earningsMoves");
const { earningsCloseReaction, reportSession } = load("earningsReview");
const plain = (value) => JSON.parse(JSON.stringify(value));
const report = (date, session, reported_eps = 1) => ({
  date,
  session,
  eps_estimate: 1,
  reported_eps,
  surprise_percent: 0,
});
// Thu 10, Fri 11, Mon 14, Tue 15 December 2026.
const bars = [
  ["2026-12-10", 100],
  ["2026-12-11", 110],
  ["2026-12-14", 99],
  ["2026-12-15", 120],
].map(([day, close]) => ({ date: `${day}T00:00:00-05:00`, close }));

test("a move spans the one session that could react to the report", () => {
  const days = (day, session) => {
    const { before, after } = earningsCloseReaction(bars, day, "2026-12-20", session);
    return [before.day.slice(8), after.day.slice(8)].join();
  };
  assert.equal(days("2026-12-11", "pre"), "10,11");
  assert.equal(days("2026-12-11", "post"), "11,14");
  // An unknown time keeps the closes on either side of the day.
  assert.equal(days("2026-12-11", null), "10,14");
  // Berkshire reports on Saturdays.
  assert.equal(days("2026-12-12", "pre"), "11,14");
  assert.equal(days("2026-12-12", "post"), "11,14");
});

test("today's live bar never counts as a close", () => {
  assert.equal(earningsCloseReaction(bars, "2026-12-14", "2026-12-15", "post"), null);
  assert.equal(earningsCloseReaction(bars, "2026-12-14", "2026-12-14", "pre"), null);
});

test("the session is read from the report's New York time", () => {
  assert.equal(reportSession("2026-12-17T16:00:00-05:00"), "post");
  assert.equal(reportSession("2026-10-15T02:00:00-04:00"), "pre");
  assert.equal(reportSession("2026-10-15T12:00:00-04:00"), null);
  assert.equal(reportSession("2026-10-15"), null);
});

test("past reports are published ones, newest first and at most twelve", () => {
  const reports = Array.from({ length: 14 }, (_, i) => report(`20${10 + i}-01-10`, "post")).concat(
    report("2026-12-01", "post", null),
    report("2027-02-01", "post", null),
  );
  const past = lib.pastReports(reports, "2026-12-20");
  assert.equal(past.length, 12);
  assert.equal(past[0].date, "2023-01-10");
  assert.deepEqual(plain(lib.movesWindow(past, "2026-12-20")), {
    start: "2011-12-31",
    end: "2026-12-20",
    interval: "1d",
  });
});

test("the summary averages size, not direction, and skips reports without a close", () => {
  const moves = lib.earningsMoves(
    [report("2026-12-15", "post"), report("2026-12-14", "post"), report("2026-12-11", "post")],
    bars,
    "2026-12-20",
  );
  assert.equal(moves[0].reaction, null);
  const summary = lib.moveSummary(moves);
  assert.deepEqual([summary.count, summary.up, summary.down], [2, 1, 1]);
  assert.ok(Math.abs(summary.average - (10 + (120 / 99 - 1) * 100) / 2) < 1e-9);
  assert.equal(summary.best.date, "2026-12-14");
  assert.equal(summary.worst.date, "2026-12-11");
  assert.equal(lib.moveSummary([moves[0]]), null);
  assert.equal(lib.moveSummary([moves[1]]).worst, null);
});

test("options are compared only close to a report that is not out yet", () => {
  const next = (date, session, today) =>
    lib.upcomingReport([report("2026-09-01", "post"), report(date, session, null)], today)?.date;
  assert.equal(next("2027-01-14", "pre", "2026-12-31"), "2027-01-14");
  assert.equal(next("2027-01-15", "pre", "2026-12-31"), undefined);
  assert.equal(next("2026-12-31", "post", "2026-12-31"), "2026-12-31");
  assert.equal(next("2026-12-31", "pre", "2026-12-31"), undefined);
  assert.equal(next("2026-12-20", "post", "2026-12-31"), undefined);
});

test("the expiration must outlive the session that reacts", async () => {
  const days = ["2027-01-22", "2027-01-14", "2027-01-15"];
  assert.equal(lib.expirationAfter(days, report("2027-01-14", "pre")), "2027-01-14");
  assert.equal(lib.expirationAfter(days, report("2027-01-14", "post")), "2027-01-15");
  assert.equal(lib.expirationAfter(days, report("2027-01-22", "post")), null);

  const asked = [];
  const chain = (pct) => async (key) => {
    asked.push(key);
    const expiration = key.split("expiration=")[1] ?? "2027-01-14";
    return { expiration, expirations: days, metrics: { expected_move: pct && { pct } } };
  };
  const read = async (session, pct) =>
    plain(await lib.loadExpectedMove("BRK-B", report("2027-01-14", session), null, chain(pct)));
  assert.deepEqual(await read("post", 6.1), { move: { expiration: "2027-01-15", percent: 6.1 } });
  assert.deepEqual(asked, [
    "/api/market/options-chain/BRK.B",
    "/api/market/options-chain/BRK.B?expiration=2027-01-15",
  ]);
  // The nearest chain is reused when it already covers the report; no quote stays empty.
  assert.deepEqual(await read("pre", null), { move: null });
  assert.equal(asked.length, 3);
});
