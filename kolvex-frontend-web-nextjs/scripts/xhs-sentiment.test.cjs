const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

function compile(file) {
  const module = { exports: {} };
  const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  vm.runInNewContext(output, {
    module,
    exports: module.exports,
    require,
    console,
    Intl,
    Date,
    URL,
  });
  return module.exports;
}

const lib = compile("lib/xhsSentiment.ts");
const counts = (fear_panic, bearish, neutral, mixed_cautious_buy, bullish) => ({
  fear_panic,
  bearish,
  neutral,
  mixed_cautious_buy,
  bullish,
});

test("shares are whole percents that add up to 100", () => {
  const shares = lib.stanceShares(counts(21, 94, 48, 14, 9));
  assert.equal(
    Object.values(shares).reduce((a, b) => a + b, 0),
    100,
  );
  assert.deepEqual(
    { ...shares },
    { fear_panic: 11, bearish: 51, neutral: 26, mixed_cautious_buy: 7, bullish: 5 },
  );
  assert.equal(
    Object.values(lib.stanceShares(counts(0, 0, 0, 0, 0))).reduce((a, b) => a + b, 0),
    0,
  );
  const thirds = lib.stanceShares(counts(1, 1, 1, 0, 0));
  assert.equal(thirds.fear_panic + thirds.bearish + thirds.neutral, 100);
});

test("dominant stance is the single largest band, never a tie or an empty day", () => {
  assert.equal(lib.dominantStance(counts(21, 94, 48, 14, 9)), "bearish");
  assert.equal(lib.dominantStance(counts(5, 5, 1, 0, 0)), null);
  assert.equal(lib.dominantStance(counts(0, 0, 0, 0, 0)), null);
  assert.equal(lib.negativeCount(counts(21, 94, 48, 14, 9)), 115);
});

test("neighbours walk a newest-first list of days", () => {
  const days = ["2026-11-20", "2026-11-19", "2026-11-17"].map((date_pt) => ({ date_pt }));
  assert.deepEqual({ ...lib.neighbours(days, "2026-11-20") }, { older: "2026-11-19", newer: null });
  assert.deepEqual(
    { ...lib.neighbours(days, "2026-11-19") },
    { older: "2026-11-17", newer: "2026-11-20" },
  );
  assert.deepEqual({ ...lib.neighbours(days, "2026-11-17") }, { older: null, newer: "2026-11-19" });
  assert.deepEqual({ ...lib.neighbours(days, "2026-01-01") }, { older: null, newer: null });
});

test("only plain ISO dates reach the per-day API path", () => {
  assert.equal(lib.isIsoDate("2026-11-20"), true);
  assert.equal(lib.isIsoDate("../admin"), false);
  assert.equal(lib.isIsoDate(null), false);
  assert.equal(lib.xhsDayPath("2026-11-20"), "/api/xhs-sentiment/2026-11-20");
});

test("stance labels are bilingual for every band", () => {
  for (const { key } of lib.XHS_STANCES) {
    assert.ok(lib.stanceLabel(key, "zh"));
    assert.ok(lib.stanceLabel(key, "en"));
    assert.notEqual(lib.stanceLabel(key, "zh"), lib.stanceLabel(key, "en"));
  }
});

test("the Pacific date rolls over at midnight Los Angeles time, not UTC", () => {
  assert.equal(lib.todayPt(new Date("2026-11-21T03:00:00Z")), "2026-11-20");
  assert.equal(lib.todayPt(new Date("2026-11-21T09:00:00Z")), "2026-11-21");
});

test("the collection prompt names every field the importer requires, in both languages", () => {
  const fields = [
    "schema_version",
    "xhs-daily.v2",
    "date_pt",
    "captured_at",
    "sample",
    "keywords",
    "posts_scanned",
    "posts_by_keyword",
    "deep_read_posts",
    "comments_read",
    "classified_by",
    "latest_window_hours",
    "sentiment",
    "topics",
    "id",
    "title",
    "summary",
    "stance",
    "tickers",
    "heat",
    "posts",
    "comments",
    "excerpts",
    "likes",
    "sources",
    "note_id",
    "url",
    "author_nickname",
    "published_at",
    "published_raw",
    "rumors",
    "status",
    "unverified",
    "debunked",
    "limitations",
    ...lib.XHS_STANCES.map(({ key }) => key),
  ];
  for (const locale of ["zh", "en"]) {
    const prompt = lib.buildXhsCollectionPrompt(locale, "2026-11-20");
    for (const field of fields)
      assert.ok(prompt.includes(field), `${locale} prompt lacks ${field}`);
    assert.ok(prompt.includes('"date_pt": "2026-11-20"'));
    assert.ok(prompt.includes("https://www.xiaohongshu.com/"));
    // Fields the importer rejects must not appear as keys in the structure.
    assert.doesNotMatch(prompt, /"(score|negative_share_pct|label|author|location)":/);
  }
  assert.match(lib.buildXhsCollectionPrompt("zh-CN", "2026-11-20"), /^你在帮我整理/);
  assert.match(lib.buildXhsCollectionPrompt("en", "2026-11-20"), /^You are compiling/);
});

test("picked files combine into one batch, flattening files that already hold several days", () => {
  const one = (date) => JSON.stringify({ date_pt: date });
  const combined = lib.combineDigestFiles([
    { name: "a.json", text: "﻿" + one("2026-11-18") },
    {
      name: "b.json",
      text: JSON.stringify([{ date_pt: "2026-11-19" }, { date_pt: "2026-11-20" }]),
    },
  ]);
  assert.equal(combined.days, 3);
  assert.deepEqual(
    JSON.parse(combined.json).map((day) => day.date_pt),
    ["2026-11-18", "2026-11-19", "2026-11-20"],
  );
  // A single day stays a plain object, the same shape as a pasted day.
  const single = lib.combineDigestFiles([{ name: "a.json", text: one("2026-11-20") }]);
  assert.equal(single.days, 1);
  assert.equal(JSON.parse(single.json).date_pt, "2026-11-20");
  assert.deepEqual(
    {
      ...lib.combineDigestFiles([
        { name: "a.json", text: one("x") },
        { name: "bad.json", text: "{" },
      ]),
    },
    { error: "invalid_json", file: "bad.json" },
  );
});

test("sources open only when Xiaohongshu will show them", () => {
  const id = "6b0071ef000000002b03e801";
  assert.equal(
    lib.canOpenXhsSource(
      `https://www.xiaohongshu.com/explore/${id}?xsec_token=AB1&xsec_source=pc_search`,
    ),
    true,
  );
  assert.equal(lib.canOpenXhsSource("https://xhslink.com/a/AbC123"), true);
  assert.equal(lib.canOpenXhsSource(`https://www.xiaohongshu.com/discovery/item/${id}`), false);
  assert.equal(
    lib.canOpenXhsSource(`https://www.xiaohongshu.com/explore/${id}?xsec_token=`),
    false,
  );
  assert.equal(
    lib.canOpenXhsSource(`http://www.xiaohongshu.com/explore/${id}?xsec_token=AB1`),
    false,
  );
  assert.equal(lib.canOpenXhsSource("not a url"), false);
});

test("marketWindow reaches the close before the first digest date", () => {
  assert.equal(lib.marketWindow([]), null);
  const window = lib.marketWindow(["2026-11-24", "2026-11-20", "bad"]);
  assert.equal(window.start, "2026-11-10");
  assert.equal(window.end, "2026-11-25");
});

test("dailyChanges is close-to-close per exchange date and skips the first bar", () => {
  const changes = lib.dailyChanges([
    { date: "2026-11-23T00:00:00-05:00", close: 110 },
    { date: "2026-11-20T00:00:00-05:00", close: 100 },
    { date: "2026-11-24T00:00:00-05:00", close: 99 },
    { date: "2026-11-24T00:00:00-05:00", close: 99 },
    { date: "2026-11-25T00:00:00-05:00", close: 0 },
  ]);
  assert.deepEqual(Object.keys(changes), ["2026-11-23", "2026-11-24"]);
  assert.ok(Math.abs(changes["2026-11-23"] - 10) < 1e-9);
  assert.ok(Math.abs(changes["2026-11-24"] - -10) < 1e-9);
  assert.equal(changes["2026-11-20"], undefined);
  assert.equal(changes["2026-11-21"], undefined);
});

const xLib = compile("lib/xSentiment.ts");
const xSource = {
  post_id: "101",
  url: "https://x.com/alice/status/101",
  text: "NVDA looks strong",
  author_username: "alice",
  published_at: "2026-11-20T18:00:00+00:00",
  likes: 10,
  replies: null,
};

test("an X day maps onto the shared day view without inventing values", () => {
  const view = xLib.toDayView({
    date_pt: "2026-11-20",
    captured_at: "2026-11-21T12:00:00+00:00",
    sample: {
      accounts: ["alice", "bob"],
      posts_scanned: 2,
      posts_by_account: { alice: 1, bob: 1 },
      posts_unrelated: 3,
      classified_by: "text",
    },
    sentiment: { all: counts(0, 0, 1, 0, 1) },
    topics: [
      {
        id: "nvda",
        title: "英伟达",
        summary: "概括",
        stance: "bullish",
        tickers: ["NVDA"],
        heat: { posts: 2, likes: null },
        sources: [xSource],
      },
    ],
    rumors: [{ text: "传闻", status: "unverified", tickers: [], sources: [xSource] }],
    limitations: ["AI"],
  });
  assert.equal(view.sample.keywords.length, 2);
  assert.equal(view.sample.comments_read, null);
  assert.equal(view.sentiment.latest, null);
  const topic = view.topics[0];
  assert.equal(
    JSON.stringify(topic.heat),
    JSON.stringify({ posts: 2, comments: null, likes: null }),
  );
  assert.equal(topic.excerpts.length, 0);
  assert.equal(topic.sources[0].author_nickname, "@alice");
  assert.equal(topic.sources[0].title, "NVDA looks strong");
  assert.equal(topic.sources[0].comments, null);
  assert.equal(topic.sources[0].likes, 10);
  assert.equal(view.rumors[0].sources[0].note_id, "101");
});

test("X digests are expected only for Pacific days that ended at least 3 hours ago", () => {
  const days = (iso) => [...xLib.settledXDays(2, new Date(iso))];
  // 01:30 PT on Dec 16: Dec 15 has not settled yet. 03:30 PT: it has.
  assert.deepEqual(days("2026-12-16T09:30:00Z"), ["2026-12-14", "2026-12-13"]);
  assert.deepEqual(days("2026-12-16T11:30:00Z"), ["2026-12-15", "2026-12-14"]);
  assert.deepEqual(days("2027-01-01T20:00:00Z"), ["2026-12-31", "2026-12-30"]);
});
