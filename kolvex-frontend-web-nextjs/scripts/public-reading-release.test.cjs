const { test } = require("node:test");
const assert = require("node:assert/strict");

// Opt in with the deployed backend origin. Offline suites must never call production.
const origin = process.env.PUBLIC_READING_CHECK_ORIGIN;
for (const [page, endpoint, dateKey, listKey] of [
  ["/earnings", "discovery/earnings", "today", "events"],
  ["/research/performance", "trading-analysis/public/performance", "as_of", "items"],
]) {
  test(`backend is ready to prerender ${page}`, { skip: !origin }, async () => {
    const url = new URL(`/api/v1/${endpoint}`, origin);
    const response = await fetch(url, {
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
    assert.equal(response.status, 200, `${endpoint} returned HTTP ${response.status}`);
    const data = await response.json();
    assert.match(data[dateKey], /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(Array.isArray(data[listKey]), `${endpoint} must include ${listKey}`);
  });
}
