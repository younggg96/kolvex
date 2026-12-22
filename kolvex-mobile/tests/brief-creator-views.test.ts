import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  briefDigestUntil,
  topicsNotCollectedYet,
  type OpinionDigest,
} from "../src/lib/briefCreatorViews";
import { briefViewsT } from "../src/lib/briefCreatorViewsApi";

const locales = new URL(
  "../../kolvex-frontend-web-nextjs/lib/i18n/locales/",
  import.meta.url,
);
const block = (locale: string) =>
  JSON.parse(readFileSync(new URL(`${locale}.json`, locales), "utf8")).briefs
    .creatorViews as Record<string, string>;

for (const locale of ["zh", "en"] as const) {
  test(`brief creator views copy is the Web's own ${locale} wording`, () => {
    const t = briefViewsT(locale);
    for (const [key, value] of Object.entries(block(locale)))
      assert.equal(t(`briefs.creatorViews.${key}`), value, key);
  });
}

test("brief creator views also read the topic strings", () => {
  assert.equal(
    briefViewsT("zh")("youtubeOpinions.topics.creators", { count: "4" }),
    "4 位博主",
  );
  assert.equal(
    briefViewsT("en")("briefs.creatorViews.bullish", { count: "3" }),
    "Bullish 3",
  );
});

test("each edition's window ends at its New York time, winter and summer", () => {
  assert.equal(
    briefDigestUntil({ type: "morning", date: "2026-12-21" }),
    "2026-12-21T13:30:00Z",
  );
  assert.equal(
    briefDigestUntil({ type: "evening", date: "2026-07-01" }),
    "2026-07-01T21:00:00Z",
  );
  assert.equal(briefDigestUntil({ type: "morning", date: "2026-12" }), null);
});

test("topic data counts as not collected before its first New York date", () => {
  const digest = (since: string | null, to: string): OpinionDigest => ({
    range: { from: to, to },
    coverage: { creators: 0, videos: 0, topics_since: since },
    topics: [],
    stocks: [],
  });
  assert.equal(
    topicsNotCollectedYet(digest("2026-12-22", "2026-12-22T03:00:00Z")),
    true,
  );
  assert.equal(
    topicsNotCollectedYet(digest("2026-12-22", "2026-12-22T13:30:00Z")),
    false,
  );
  assert.equal(
    topicsNotCollectedYet(digest(null, "2026-12-22T13:30:00Z")),
    true,
  );
});
