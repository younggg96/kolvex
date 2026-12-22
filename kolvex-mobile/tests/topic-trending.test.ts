import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { topicT } from "../src/lib/topicTrendingApi";

const locales = new URL(
  "../../kolvex-frontend-web-nextjs/lib/i18n/locales/",
  import.meta.url,
);
const topics = (locale: string) =>
  JSON.parse(readFileSync(new URL(`${locale}.json`, locales), "utf8"))
    .youtubeOpinions.topics as Record<string, unknown>;

/** Dotted keys of a copy block; the market-data line is not ported yet. */
function flatten(
  block: Record<string, unknown>,
  prefix = "",
): [string, string][] {
  return Object.entries(block).flatMap(([key, value]) =>
    key === "market" && !prefix
      ? []
      : typeof value === "string"
        ? [[`${prefix}${key}`, value] as [string, string]]
        : flatten(value as Record<string, unknown>, `${prefix}${key}.`),
  );
}

/**
 * The App keys English by the Chinese text, and the Web's zh.json uses these two Chinese
 * labels elsewhere with other English ("How this is measured", "Time range"). Both only
 * name a control for screen readers, so the shared wording is kept.
 */
const SHARED_ENGLISH = new Set(["howLabel", "windowLabel"]);

for (const locale of ["zh", "en"] as const) {
  test(`topic copy is the Web's own ${locale} wording`, () => {
    const t = topicT(locale);
    for (const [key, value] of flatten(topics(locale)))
      if (locale === "zh" || !SHARED_ENGLISH.has(key))
        assert.equal(t(`youtubeOpinions.topics.${key}`), value, key);
  });
}

test("topic copy fills its parameters", () => {
  assert.equal(
    topicT("zh")("youtubeOpinions.topics.creators", { count: "12" }),
    "12 位博主",
  );
  assert.equal(
    topicT("en")("youtubeOpinions.topics.changeUp", { count: "3" }),
    "+3",
  );
});
