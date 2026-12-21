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
    { exports: fixture.exports, URLSearchParams, encodeURIComponent },
  );
  return fixture.exports;
}

const lib = load("lib/topicTrending.ts");
const plain = (value) => JSON.parse(JSON.stringify(value));

test("window comes from the URL and falls back to 7 days", () => {
  assert.equal(lib.readTopicWindow("?window=30d"), "30d");
  assert.equal(lib.readTopicWindow("?window=2d"), "7d");
  assert.equal(lib.readTopicWindow(""), "7d");
  assert.equal(lib.topicWindowSearch("7d"), "");
  assert.equal(lib.topicWindowSearch("1d"), "?window=1d");
});

test("change is new, flat, up or down by creator count", () => {
  assert.deepEqual(plain(lib.topicChange(3, 0)), { kind: "new" });
  assert.deepEqual(plain(lib.topicChange(3, 3)), { kind: "flat" });
  assert.deepEqual(plain(lib.topicChange(5, 2)), { kind: "up", count: 3 });
  assert.deepEqual(plain(lib.topicChange(2, 6)), { kind: "down", count: 4 });
});

test("impact segments skip empty stances, keep order and add up to 100", () => {
  const segments = plain(lib.impactSegments({ positive: 1, negative: 3, neutral: 0, mixed: 0 }));
  assert.deepEqual(
    segments.map((s) => [s.key, s.count]),
    [
      ["positive", 1],
      ["negative", 3],
    ],
  );
  assert.equal(
    segments.reduce((sum, s) => sum + s.share, 0),
    100,
  );
  assert.deepEqual(
    plain(lib.impactSegments({ positive: 0, negative: 0, neutral: 0, mixed: 0 })),
    [],
  );
});

test("labels follow the interface language", () => {
  const label = { zh: "美联储政策", en: "Fed policy" };
  assert.equal(lib.topicLabel(label, "zh-CN"), "美联储政策");
  assert.equal(lib.topicLabel(label, "en"), "Fed policy");
  assert.equal(lib.youtubeVideoHref("abc_123-XY"), "https://www.youtube.com/watch?v=abc_123-XY");
});
