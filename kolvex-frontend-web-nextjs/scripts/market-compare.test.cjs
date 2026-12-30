const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../lib/marketCompare.ts"), "utf8");
const loaded = { exports: {} };
new Function(
  "exports",
  ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText,
)(loaded.exports);
const { changeFromStart, mergeRows, monthTicks, sameWindow, shownGap, weeklyRows } = loaded.exports;

const at = (date) => Date.parse(date);
const line = (key, dates) => ({
  key,
  points: dates.map((date, index) => ({ t: at(date), value: index })),
});
const dates = (rows) => rows.map((row) => new Date(row.t).toISOString().slice(0, 10));

test("change is measured from the first finite value, including negative yields", () => {
  const change = (values) =>
    changeFromStart(values.map((value, i) => ({ date: `2026-01-0${i + 1}`, value }))).map((p) =>
      Math.round(p.value),
    );
  assert.deepEqual(change([100, 110, 95]), [0, 10, -5]);
  assert.deepEqual(change([-2, -1]), [0, 50]);
  assert.deepEqual(change([100]), []);
});

test("weekly rows keep each week's last row and both ends of every line", () => {
  // 2026-01-05 is a Monday; b ends on a Wednesday, before a does.
  const a = line("a", [
    "2026-01-05",
    "2026-01-06",
    "2026-01-09",
    "2026-01-12",
    "2026-01-14",
    "2026-01-15",
    "2026-01-16",
    "2026-01-20",
    "2026-01-21",
  ]);
  const b = line("b", ["2026-01-05", "2026-01-14"]);
  const rows = weeklyRows(mergeRows([a, b]), [a, b]);
  assert.deepEqual(dates(rows), [
    "2026-01-05",
    "2026-01-09",
    "2026-01-14",
    "2026-01-16",
    "2026-01-21",
  ]);
  assert.equal(rows.at(-1).a, a.points.at(-1).value);
  assert.equal(rows[2].b, 1);
  assert.equal(rows[3].b, undefined);
});

test("month ticks skip the opening row", () => {
  const a = line("a", ["2025-12-31", "2026-01-02", "2026-01-30", "2026-02-06"]);
  assert.deepEqual(monthTicks(mergeRows([a])), [at("2026-01-02"), at("2026-02-06")]);
});

test("the gap agrees with the two rounded figures beside it", () => {
  assert.equal(shownGap(10.484, 4.886), 5.59);
  assert.equal(shownGap(-1.004, -1.001), 0);
});

test("returns are only ranked when the lines cover about the same period", () => {
  const futures = line("a", ["2026-01-06T00:00:00Z", "2026-01-06T06:00:00Z"]);
  const etf = line("b", ["2026-01-05T09:00:00Z", "2026-01-06T06:00:00Z"]);
  assert.equal(sameWindow([futures, etf]), false);
  const lagging = line("c", ["2026-01-02", "2026-03-30"]);
  assert.equal(sameWindow([line("d", ["2026-01-01", "2026-04-01"]), lagging]), true);
  assert.equal(sameWindow([futures]), true);
});

test("the dollar, oil and gold comparison opens with the S&P 500", () => {
  const market = fs.readFileSync(path.join(__dirname, "../components/decision/Market.tsx"), "utf8");
  assert.match(market, /BENCHMARKS\.filter\(\(item\) => item\.symbol === "\^GSPC"\)/);
  assert.match(
    market,
    /DOLLAR_GROUPS\.includes\(group\) \? \[\.\.\.SP500, \.\.\.group\.instruments\]/,
  );
  assert.match(market, /instruments=\{comparedInstruments\(comparing\)\}/);
  assert.doesNotMatch(market, /AssetComparison/);
});
