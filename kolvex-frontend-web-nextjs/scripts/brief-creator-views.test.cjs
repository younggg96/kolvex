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
    { exports: fixture.exports, encodeURIComponent },
  );
  return fixture.exports;
}

const lib = load("lib/briefCreatorViews.ts");

test("each edition ends at its New York reference time, in winter and summer", () => {
  assert.equal(
    lib.briefDigestUntil({ type: "morning", date: "2026-12-21" }),
    "2026-12-21T13:30:00Z",
  );
  assert.equal(
    lib.briefDigestUntil({ type: "intraday", date: "2026-12-21" }),
    "2026-12-21T17:30:00Z",
  );
  assert.equal(
    lib.briefDigestUntil({ type: "evening", date: "2026-12-21" }),
    "2026-12-21T22:00:00Z",
  );
  assert.equal(
    lib.briefDigestUntil({ type: "morning", date: "2026-07-01" }),
    "2026-07-01T12:30:00Z",
  );
});

test("daylight-saving change days resolve to the right instant", () => {
  // 2026-03-08: clocks spring forward at 02:00; 2026-11-01: they fall back at 02:00.
  assert.equal(
    lib.briefDigestUntil({ type: "morning", date: "2026-03-08" }),
    "2026-03-08T12:30:00Z",
  );
  assert.equal(
    lib.briefDigestUntil({ type: "morning", date: "2026-11-01" }),
    "2026-11-01T13:30:00Z",
  );
  assert.equal(
    lib.briefDigestUntil({ type: "evening", date: "2026-11-01" }),
    "2026-11-01T22:00:00Z",
  );
});

test("malformed dates give no window", () => {
  assert.equal(lib.briefDigestUntil({ type: "morning", date: "2026-12" }), null);
  assert.equal(lib.newYorkTimeToUtc("2026-12-21", "8:30"), null);
});

test("topic data counts as not collected before its first New York date", () => {
  const digest = (since, to) => ({
    range: { from: "", to },
    coverage: { creators: 0, videos: 0, topics_since: since },
    topics: [],
    stocks: [],
  });
  // 2026-12-22T03:00Z is still Dec 21 in New York.
  assert.equal(lib.topicsNotCollectedYet(digest("2026-12-22", "2026-12-22T03:00:00Z")), true);
  assert.equal(lib.topicsNotCollectedYet(digest("2026-12-22", "2026-12-22T13:30:00Z")), false);
  assert.equal(lib.topicsNotCollectedYet(digest(null, "2026-12-22T13:30:00Z")), true);
});

test("stock link opens the stock in the creator opinions page", () => {
  assert.equal(lib.youtubeStockHref("BRK.B"), "/dashboard/youtube-opinions?tab=stocks&stock=BRK.B");
});
