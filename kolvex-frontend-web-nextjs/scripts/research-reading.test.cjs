const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

function load(name) {
  const exports = {};
  const source = fs.readFileSync(path.join(__dirname, "../lib", `${name}.ts`), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, { exports, require: load, Intl, URL, URLSearchParams });
  return exports;
}

const { recentOpinionUpdates } = load("opinionActivity");
const { datedEarnings, earningsOpinionPairs, earningsCloseReaction } = load("earningsReview");
const { compareResearchRuns } = load("researchRunComparison");

function opinion(id, date, sentiment, fields = {}) {
  return {
    id,
    ticker: "NVDA",
    channel_id: "creator",
    opinion_date: date,
    video_published_at: `${date}T12:00:00Z`,
    sentiment,
    ...fields,
  };
}

test("activity finds only a same-creator, same-stock reversal, using earlier evidence", () => {
  const rows = [
    opinion("new", "2026-11-15", "bearish"),
    opinion("other-stock", "2026-11-14", "bullish", { ticker: "AAPL" }),
    opinion("prior", "2026-11-01", "bullish", { video_published_at: null }),
    opinion("other-creator", "2026-11-13", "bearish", { channel_id: "other" }),
    opinion("future", "2026-11-17", "bullish"),
  ];
  const updates = recentOpinionUpdates(rows, "2026-11-10", "2026-11-16");
  assert.equal(updates.map((item) => item.opinion.id).join(","), "new,other-stock,other-creator");
  assert.equal(updates[0].reversalFrom.id, "prior");
  assert.equal(updates[1].reversalFrom, null);
  assert.equal(updates[2].reversalFrom, null);
});

test("earnings comparisons require a release date and keep the report day out of both windows", () => {
  const report = { date: "2026-11-18T21:05:00Z", reported_eps: 2, eps_estimate: 0 };
  assert.equal(
    datedEarnings(
      { earnings_dates: [], earnings_history: [{ quarter: "2026-09-30" }] },
      "2026-11-24",
    ).length,
    0,
  );
  const dated = datedEarnings({ earnings_dates: [report] }, "2026-11-24");
  assert.equal(dated[0][0], "2026-11-18");
  assert.equal(dated[0][1].eps_estimate, 0);
  const [, pair] = earningsOpinionPairs(
    [
      opinion("before", "2026-11-16", "bearish"),
      opinion("same-day", "2026-11-18", "neutral"),
      opinion("after", "2026-11-19", "bullish"),
      opinion("out-of-window", "2026-11-26", "bearish"),
    ],
    "2026-11-18",
  )[0];
  assert.equal(pair.before.id, "before");
  assert.equal(pair.after.id, "after");
});

test("earnings price move waits for a settled close after the report date", () => {
  const bars = [
    { date: "2026-11-17T00:00:00-05:00", close: 100 },
    { date: "2026-11-18T00:00:00-05:00", close: 112 },
    { date: "2026-11-19T00:00:00-05:00", close: 110 },
  ];
  assert.equal(earningsCloseReaction(bars, "2026-11-18", "2026-11-19"), null);
  const reaction = earningsCloseReaction(bars, "2026-11-18", "2026-11-20");
  assert.equal(reaction.after.day, "2026-11-19");
  assert.ok(Math.abs(reaction.percent - 10) < 1e-10);
});

test("research comparison uses saved links and only same-label, verified, unambiguous figures", () => {
  const claim = (label, value, status = "matched") => ({
    text: `$${value}`,
    kind: "money",
    status,
    expected: { label, value },
  });
  const earlier = {
    synthesis: "[Existing](https://example.com/existing)",
    answer_check: {
      claims: [
        claim("NVDA price", 100),
        claim("Ambiguous", 1),
        claim("Ambiguous", 2),
        claim("Different fiscal period", 8),
      ],
    },
  };
  const current = {
    synthesis: "[Existing](https://example.com/existing) · [Filing](https://example.com/filing)",
    answer_check: {
      claims: [
        claim("NVDA price", 110),
        claim("Ambiguous", 3),
        claim("Different fiscal period", 9, "unverified"),
        claim("New fiscal period", 10),
      ],
    },
    results: [{ content: "https://example.com/transcript." }],
  };
  const result = compareResearchRuns(earlier, current);
  assert.equal(
    result.newSources.join(","),
    "https://example.com/filing,https://example.com/transcript",
  );
  assert.equal(result.changedFigures.length, 1);
  assert.equal(result.changedFigures[0].label, "NVDA price");
  assert.equal(result.changedFigures[0].before, "$100");
  assert.equal(result.changedFigures[0].after, "$110");
});
