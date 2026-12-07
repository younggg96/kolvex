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
    { exports: fixture.exports, Math },
  );
  return fixture.exports;
}

const lib = load("lib/creatorDistillation.ts");
const plain = (value) => JSON.parse(JSON.stringify(value));

test("state: a running job wins, a failed newer run keeps the old profile", () => {
  const base = { opinion_count: 12, min_opinions: 5, profile: null, job: null };
  assert.equal(lib.distillState(base), "empty");
  assert.equal(lib.distillState({ ...base, opinion_count: 3 }), "tooFew");
  assert.equal(lib.distillState({ ...base, job: { status: "running" } }), "running");
  assert.equal(
    lib.distillState({ ...base, profile: { id: "p" }, job: { status: "failed" } }),
    "ready",
  );
});

test("horizon shares add up to 100 and drop empty buckets", () => {
  const shares = plain(lib.horizonShares({ short: 1, medium: 1, long: 1, unspecified: 0 }));
  assert.deepEqual(
    shares.map((s) => s.key),
    ["short", "medium", "long"],
  );
  assert.equal(
    shares.reduce((sum, s) => sum + s.share, 0),
    100,
  );
  assert.deepEqual(plain(lib.horizonShares({ short: 0, medium: 0, long: 0, unspecified: 0 })), []);
});

test("sources skip pruned ids and list newest first", () => {
  const evidence = {
    a: { ticker: "NVDA", opinion_date: "2026-01-02" },
    b: { ticker: "TSLA", opinion_date: "2026-03-01" },
  };
  const sources = lib.claimSources(
    { text: { zh: "", en: "" }, evidence: ["a", "gone", "b"] },
    evidence,
  );
  assert.deepEqual(
    sources.map((s) => s.id),
    ["b", "a"],
  );
});

test("pickText follows the locale", () => {
  assert.equal(lib.pickText({ zh: "成长", en: "Growth" }, "zh"), "成长");
  assert.equal(lib.pickText({ zh: "成长", en: "Growth" }, "en"), "Growth");
});

test("a changed-views claim gets the shift it cites, not just any shift on that stock", () => {
  const shifts = [
    {
      ticker: "NVDA",
      from_sentiment: "bullish",
      to_sentiment: "bearish",
      from_id: "b",
      to_id: "c",
    },
    {
      ticker: "NVDA",
      from_sentiment: "bearish",
      to_sentiment: "bullish",
      from_id: "a",
      to_id: "b",
    },
    {
      ticker: "KLAC",
      from_sentiment: "bullish",
      to_sentiment: "bearish",
      from_id: "x",
      to_id: "y",
    },
  ];
  const claim = (ticker, evidence) => ({ text: { zh: "", en: "" }, ticker, evidence });
  assert.equal(lib.claimShift(claim("NVDA", ["a", "b"]), shifts).to_sentiment, "bullish");
  assert.equal(lib.claimShift(claim("NVDA", ["b", "c"]), shifts).to_sentiment, "bearish");
  // Citations pruned: one shift on the stock is still unambiguous, two are not.
  assert.equal(lib.claimShift(claim("KLAC", []), shifts).to_id, "y");
  assert.equal(lib.claimShift(claim("NVDA", []), shifts), undefined);
});
