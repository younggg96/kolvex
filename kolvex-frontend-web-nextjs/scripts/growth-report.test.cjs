const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../lib/growthReport.ts"), "utf8");
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const module_ = { exports: {} };
vm.runInNewContext(code, { module: module_, exports: module_.exports });
const lib = module_.exports;
const plain = (value) => JSON.parse(JSON.stringify(value));

test("trend runs oldest to newest and keeps unrecorded days apart from zero", () => {
  const days = [
    { date: "2026-12-18", visitors: 3, new: 2, view: 57 },
    { date: "2026-12-17", visitors: 0, new: 0, view: 0 },
    { date: "2026-12-16" },
  ];
  const rows = plain(lib.growthTrend(days));
  assert.deepEqual(
    rows.map((row) => row.date),
    ["2026-12-16", "2026-12-17", "2026-12-18"],
  );
  assert.deepEqual(rows[0], { date: "2026-12-16" });
  assert.equal(rows[1].returning, 0);
  assert.equal(rows[2].returning, 1);
  assert.equal(days[0].date, "2026-12-18");
});

test("channels join views with conversion and leave the rate empty without visitors", () => {
  const rows = plain(
    lib.channelRows(
      [
        { name: "other", count: 1 },
        { name: "direct", count: 139 },
      ],
      [
        { name: "direct", count: 20, signups: 1 },
        { name: "x", count: 2, signups: 0 },
      ],
    ),
  );
  assert.deepEqual(rows, [
    { name: "direct", views: 139, visitors: 20, signups: 1, rate: 5 },
    { name: "other", views: 1, visitors: 0, signups: 0, rate: null },
    { name: "x", views: 0, visitors: 2, signups: 0, rate: 0 },
  ]);
});

test("bar widths scale to the longest bar and draw nothing for zero", () => {
  assert.equal(lib.barWidth(5, 10), 50);
  assert.equal(lib.barWidth(1, 1000), 1);
  assert.equal(lib.barWidth(0, 10), 0);
  assert.equal(lib.barWidth(0, 0), 0);
});
