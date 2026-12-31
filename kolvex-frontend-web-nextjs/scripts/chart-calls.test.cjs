const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

function load(file) {
  const module = { exports: {} };
  const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  vm.runInNewContext(outputText, { module, exports: module.exports, URLSearchParams });
  return module.exports;
}

const { callGroupAt, mergeNearbyCalls } = load("lib/chart/calls.ts");
const { creatorOpinionHref, wantedOpinionId } = load("lib/opinionLinks.ts");

const call = (patch) => ({ bullish: 0, bearish: 0, other: 0, ...patch });
const columns = (slot) => ({ firstIndex: 0, lastIndex: 99, xOf: (index) => (index + 0.5) * slot });
const plain = (value) => JSON.parse(JSON.stringify(value));

test("a merged marker keeps every bar it stands for", () => {
  const calls = new Map([
    [12, call({ bullish: 2 })],
    [10, call({ bullish: 1 })],
    [40, call({ bearish: 1 })],
    [120, call({ other: 1 })],
  ]);
  const groups = mergeNearbyCalls(calls, columns(8)).map(({ index, bars, entry }) => ({
    index,
    bars,
    entry,
  }));
  assert.deepEqual(plain(groups), [
    { index: 12, bars: [10, 12], entry: call({ bullish: 3 }) },
    { index: 40, bars: [40], entry: call({ bearish: 1 }) },
  ]);
  assert.deepEqual(calls.get(10), call({ bullish: 1 }), "the source counts stay untouched");
});

test("a tap selects the marker holding the bar, then the nearest one in reach", () => {
  const calls = new Map([
    [10, call({ bullish: 1 })],
    [12, call({ bullish: 2 })],
    [40, call({ bearish: 1 })],
  ]);
  const at = (bar, x, slot = 8) => {
    const group = callGroupAt(calls, columns(slot), bar, x);
    return group && plain(group.bars);
  };
  assert.deepEqual(at(10, 84), [10, 12]);
  assert.deepEqual(at(41, 332), [40], "one bar beside the marker still counts");
  assert.equal(at(25, 204), null, "empty plot selects nothing");
  assert.deepEqual(at(10, 420, 40), [10], "zoomed in, each bar has its own marker");
  assert.equal(at(11, 460, 40), null, "a wide neighbouring candle is not the marker's");
});

test("an opinion link opens the creator's page for the stock at that opinion", () => {
  const href = creatorOpinionHref({ id: "a b", channel_id: "UC_1", ticker: "BRK.B" });
  const url = new URL(href, "https://kolvex.test");
  assert.equal(url.pathname, "/dashboard/youtube-opinions");
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    tab: "creators",
    stock: "BRK.B",
    creator: "UC_1",
    opinion: "a b",
  });
  assert.equal(wantedOpinionId(url.search), "a b");
  assert.equal(wantedOpinionId("?tab=creators"), null);
});
