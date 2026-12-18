import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { OPINION_SOURCES } from "../src/lib/menuItems";
import { PLATFORM_LOGOS } from "../src/lib/platformLogos";

const FILES = {
  youtube: "youtube",
  reddit: "reddit",
  x: "x",
  xhs: "xiaohongshu",
} as const;

test("every opinion source has the Web's logo", () => {
  for (const [key] of OPINION_SOURCES) {
    const web = readFileSync(
      new URL(
        `../../kolvex-frontend-web-nextjs/public/logo/${FILES[key]}.svg`,
        import.meta.url,
      ),
      "utf8",
    ).trim();
    assert.equal(
      PLATFORM_LOGOS[key],
      key === "x" ? web.replace("#000", "currentColor") : web,
      key,
    );
  }
});
