import assert from "node:assert/strict";
import { test } from "node:test";
import { ITEMS, OPINION_SOURCES } from "../src/lib/menuItems";

test("the shared app menu retains the person-updates and community routes", () => {
  for (const href of ["/person-updates", "/community"]) {
    assert.ok(
      ITEMS.some((item) => item.href === href),
      `Missing ${href}`,
    );
  }
});

test("the shared opinion sources include RedNote", () => {
  assert.ok(OPINION_SOURCES.some(([key]) => key === "xhs"));
});
