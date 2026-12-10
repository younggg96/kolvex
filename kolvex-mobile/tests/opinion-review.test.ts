import assert from "node:assert/strict";
import test from "node:test";
import { reviewT } from "../src/lib/opinionReviewApi";

test("review copy uses the Web's own Chinese and English", () => {
  const params = { benchmark: "SPY", share: "55", beat: "11", n: "20" };
  assert.equal(
    reviewT("zh")("youtubeOpinions.review.beatLine", params),
    "跑赢 SPY 占比 55%（11/20）",
  );
  assert.equal(
    reviewT("en")("youtubeOpinions.review.beatLine", params),
    "Beat SPY: 55% (11/20)",
  );
  assert.equal(reviewT("en")("youtubeOpinions.review.horizonMonth"), "20D");
});
