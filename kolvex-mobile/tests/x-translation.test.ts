import assert from "node:assert/strict";
import test from "node:test";
import { preparedChinese } from "../src/lib/xTranslation";

const prepared = { text: "正文", quoted_texts: ["引文一", "引文二"] };

test("the Chinese interface uses the backend's translation, body first", () => {
  assert.deepEqual(preparedChinese(prepared, "zh", 2), [
    "正文",
    "引文一",
    "引文二",
  ]);
});

test("English, a missing body or a quote count mismatch falls back to the original", () => {
  assert.equal(preparedChinese(prepared, "en", 2), null);
  assert.equal(preparedChinese(undefined, "zh", 0), null);
  assert.equal(preparedChinese({ text: "", quoted_texts: [] }, "zh", 0), null);
  // One translation per quoted post, or none are used: a quote must never show beside the wrong text.
  assert.equal(preparedChinese(prepared, "zh", 1), null);
  assert.equal(preparedChinese(prepared, "zh", 3), null);
});
