// Every youtubeOpinions.review key the review components ask for exists in both locales.
// A missing key renders as the raw key (translateForLocale's last resort), as the creator
// card's bullishTitle / bearishTitle did after the plain-language rewrite removed them.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const root = path.resolve(__dirname, "..");
const locale = (name) =>
  JSON.parse(fs.readFileSync(path.join(root, "lib/i18n/locales", `${name}.json`), "utf8"))
    .youtubeOpinions.review;
const dir = path.join(root, "components/youtube");

test("review components only use review keys both locales define", () => {
  const zh = locale("zh");
  const en = locale("en");
  const used = new Set();
  for (const file of fs.readdirSync(dir).filter((name) => name.endsWith(".tsx"))) {
    const text = fs.readFileSync(path.join(dir, file), "utf8");
    for (const [, key] of text.matchAll(/youtubeOpinions\.review\.([A-Za-z]+)["`]/g)) used.add(key);
    // `youtubeOpinions.review.${sentiment}Title` and the like: both directions.
    for (const [, suffix] of text.matchAll(/youtubeOpinions\.review\.\$\{sentiment\}([A-Za-z]*)`/g))
      for (const sentiment of ["bullish", "bearish"]) used.add(`${sentiment}${suffix}`);
  }
  assert.ok(used.size > 20, "the scan found the review keys");
  const missing = [...used].filter(
    (key) => typeof zh[key] !== "string" || typeof en[key] !== "string",
  );
  assert.deepEqual(missing, []);
});
