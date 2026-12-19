const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const loaded = { exports: {} };
vm.runInNewContext(
  ts.transpileModule(
    fs.readFileSync(path.join(__dirname, "../lib/youtubeChannelInput.ts"), "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS } },
  ).outputText,
  { exports: loaded.exports, module: loaded },
);
// Arrays built inside the vm sandbox have a different prototype; compare plain copies.
const splitChannels = (text) => Array.from(loaded.exports.splitChannels(text));

test("splits lines, spaces and Chinese or Latin commas", () => {
  assert.deepEqual(
    splitChannels("@One\nhttps://www.youtube.com/@two，three, 老A、@four;five\n\n"),
    ["@One", "https://www.youtube.com/@two", "three", "老A", "@four", "five"],
  );
  assert.deepEqual(splitChannels(" \n , "), []);
});

test("repeated handles collapse regardless of case, channel IDs keep theirs", () => {
  assert.deepEqual(splitChannels("@TradesMax @tradesmax"), ["@TradesMax"]);
  const upper = "UC" + "A".repeat(22);
  const lower = "UC" + "a".repeat(22);
  assert.deepEqual(splitChannels(`${upper} ${lower} ${upper}`), [upper, lower]);
  const links = [upper, lower].map((id) => "https://www.youtube.com/channel/" + id);
  assert.deepEqual(splitChannels(links.join("\n")), links);
});
