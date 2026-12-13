import { test } from "node:test";
import assert from "node:assert/strict";
import { nativePathFor } from "../src/lib/deepLinks";
import { ITEMS } from "../src/lib/menuItems";
import {
  amount,
  entryStatus,
  planPayload,
  type AccountRiskState,
  type MarketRegimeResponse,
} from "../src/lib/tradeOs";

test("Trade OS navigation retains scanner parameters and handles legacy pages", () => {
  assert.ok(ITEMS.some((i) => i.href === "/trade-os"));
  assert.equal(
    nativePathFor(
      "/dashboard/trade-os/plans?symbol=TEST&entry=21&stop=20&target=24",
    ),
    "/trade-os?symbol=TEST&entry=21&stop=20&target=24&view=trades",
  );
  for (const view of [
    "settings",
    "journal",
    "analytics",
    "strategies",
    "trades",
  ])
    assert.equal(
      nativePathFor("/dashboard/trade-os/" + view),
      "/trade-os?view=" + view,
    );
  for (const view of ["market", "scanner", "risk"])
    assert.equal(nativePathFor("/dashboard/trade-os/" + view), "/trade-os");
});
test("Trade OS requires market permission and known account state before the positive headline", () => {
  const market = { allow_new_entries: true } as MarketRegimeResponse;
  const normal = { state: "normal" } as AccountRiskState;
  assert.equal(entryStatus(market, normal), "今天可以开新多仓");
  assert.equal(entryStatus(market, undefined), "账户风控状态未知");
  assert.equal(entryStatus(undefined, normal), "市场状态未知");
  assert.equal(
    entryStatus(market, { ...normal, state: "data_lock" }),
    "账户风控锁定中，不开新仓",
  );
  assert.equal(
    entryStatus({ ...market, allow_new_entries: false }, normal),
    "今天不开新多仓",
  );
  assert.equal(amount("0.0025", "%", 100), "0.25%");
  assert.equal(amount(null, "%"), "—");
  assert.equal(amount("", "%"), "—");
});
test("draft keeps explicit quantities, never supplies an approval or market regime", () => {
  const fields = {
    symbol: "test",
    entry: "21",
    stop: "20",
    target: "23",
    quantity: "3",
    reason: "test",
    invalid: "test",
  };
  assert.deepEqual(planPayload("a", "s", fields), {
    account_id: "a",
    strategy_version_id: "s",
    side: "long",
    symbol: "TEST",
    planned_entry: 21,
    planned_stop: 20,
    planned_target: 23,
    planned_quantity: 3,
    setup_reason: "test",
    invalidation_reason: "test",
  });
  for (const change of [
    { symbol: " " },
    { quantity: "0" },
    { quantity: "1.2" },
    { stop: "21" },
    { entry: "Infinity" },
    { target: "" },
    { reason: "  a " },
    { invalid: "" },
  ])
    assert.equal(planPayload("a", "s", { ...fields, ...change }), null);
});
