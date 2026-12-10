import assert from "node:assert/strict";
import test from "node:test";
import {
  FreeQuotaError,
  freeQuotaError,
  modelAccess,
} from "../src/lib/freeAllowance";

const allowance = {
  model: "deepseek-flash",
  used_percent: 38,
  exhausted: false,
  resets_at: "2026-12-14T16:00:00Z",
  tokens: null,
};

test("without a key the free model is usable and picked", () => {
  const access = modelAccess({
    available_providers: [],
    free_models: ["deepseek-flash"],
    free_allowance: allowance,
  });
  assert.equal(access.usable("deepseek-flash"), true);
  assert.equal(access.usable("deepseek-v4-pro"), false);
  assert.equal(access.isFree("deepseek-flash"), true);
  assert.equal(access.first(), "deepseek-flash");
  assert.equal(access.allowance?.used_percent, 38);
});

test("a spent allowance takes the free model out but keeps the summary", () => {
  const access = modelAccess({
    available_providers: [],
    free_models: ["deepseek-flash"],
    free_allowance: { ...allowance, used_percent: 100, exhausted: true },
  });
  assert.equal(access.usable("deepseek-flash"), false);
  assert.equal(access.first(), null);
  assert.equal(access.allowance?.exhausted, true);
});

test("the user's own key wins and the free badge goes away", () => {
  const access = modelAccess({
    available_providers: ["deepseek"],
    free_models: ["deepseek-flash"],
    free_allowance: allowance,
  });
  assert.equal(access.isFree("deepseek-flash"), false);
  assert.equal(access.usable("deepseek-v4-pro"), true);
  assert.equal(access.first(), "deepseek-flash");
});

test("no free models on the server hides the allowance", () => {
  const access = modelAccess({
    available_providers: [],
    free_models: [],
    free_allowance: allowance,
  });
  assert.equal(access.allowance, null);
  assert.equal(access.first(), null);
});

test("quota codes become readable errors; other codes do not", () => {
  assert.ok(freeQuotaError("free_quota_exceeded") instanceof FreeQuotaError);
  assert.ok(freeQuotaError("free_quota_unavailable") instanceof FreeQuotaError);
  assert.equal(freeQuotaError("something_else"), undefined);
  assert.equal(freeQuotaError(undefined), undefined);
});
