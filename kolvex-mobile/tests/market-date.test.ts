import assert from "node:assert/strict";
import test from "node:test";
import { easternDate } from "../src/lib/marketDate";

test("easternDate names the US Eastern calendar day", () => {
  // 09:00 in Shanghai on Nov 27 is still Nov 26 in New York.
  assert.equal(easternDate(new Date("2026-11-27T01:00:00Z")), "2026-11-26");
  // 23:00 in Los Angeles on Nov 26 is already Nov 27 in New York.
  assert.equal(easternDate(new Date("2026-11-27T07:00:00Z")), "2026-11-27");
  // Summer time: 03:30 UTC is 23:30 EDT the previous day.
  assert.equal(easternDate(new Date("2026-07-04T03:30:00Z")), "2026-07-03");
});
