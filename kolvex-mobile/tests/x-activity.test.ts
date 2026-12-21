import test from "node:test";
import assert from "node:assert/strict";
import { badgeText, orderByActivity } from "../src/lib/xActivity";

test("creators who posted come first, newest first; the rest keep their order", () => {
  const entries = [
    ["a", 1],
    ["b", 2],
    ["c", 3],
    ["d", 4],
  ] as const;
  assert.deepEqual(
    orderByActivity(entries, ["c", "ghost", "a"]).map(([name]) => name),
    ["c", "a", "b", "d"],
  );
  assert.deepEqual(
    orderByActivity(entries, []).map(([name]) => name),
    ["a", "b", "c", "d"],
  );
});

test("badge text caps at 99+", () => {
  assert.equal(badgeText(1), "1");
  assert.equal(badgeText(99), "99");
  assert.equal(badgeText(100), "99+");
});
