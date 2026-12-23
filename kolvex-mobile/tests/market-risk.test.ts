import assert from "node:assert/strict";
import test from "node:test";
import {
  daysBetween,
  levelTone,
  STAGE_ORDER,
  stageStretches,
  stageTone,
  statusTone,
} from "../src/lib/marketRisk";
import { translate } from "../src/lib/translation";

const event = (
  effective_date: string,
  new_stage: "stable" | "stress_build_up",
) => ({
  effective_date,
  new_stage,
  previous_stage: null,
  risk_score: null,
  rules: [],
});

test("stage stretches run in date order up to the evaluation date", () => {
  assert.deepEqual(
    stageStretches({
      as_of: "2026-12-14",
      recent_events: [
        event("2026-12-10", "stress_build_up"),
        event("2026-12-01", "stable"),
        event("2026-12-20", "stable"),
      ],
      stage: { current: "stress_build_up", since: "2026-12-10" },
    }),
    [
      { stage: "stable", start: "2026-12-01", end: "2026-12-10" },
      { stage: "stress_build_up", start: "2026-12-10", end: "2026-12-14" },
    ],
  );
});

test("a current stage with no recorded switch still gets its stretch", () => {
  assert.deepEqual(
    stageStretches({
      as_of: "2026-12-14",
      recent_events: [],
      stage: { current: "stable", since: "2026-12-14" },
    }),
    [{ stage: "stable", start: "2026-12-14", end: "2026-12-14" }],
  );
  assert.equal(daysBetween("2026-12-11", "2026-12-14T00:00:00Z"), 3);
  assert.equal(daysBetween("", "2026-12-14"), null);
});

test("market risk sentences read as the Web's English", () => {
  for (const [zh, en] of [
    ["截至 Dec 14, 2026", "As of Dec 14, 2026"],
    ["自 Dec 14", "since Dec 14"],
    ["评分 86.6", "score 86.6"],
    ["最新 Dec 11, 2026", "Latest Dec 11, 2026"],
    ["始于 Dec 14, 2026，已持续 0 天", "Since Dec 14, 2026, 0 days so far"],
    ["压力条件：4 条中 1 条成立", "Stress conditions: 1 of 4 met"],
    [
      "待确认：Stress build-up（1/2 个交易日）",
      "Pending: Stress build-up (1/2 sessions)",
    ],
    [
      "高于过去 756 个交易日中 93% 的时候",
      "Higher than 93% of the last 756 sessions",
    ],
    [
      "Dec 14, 2026 数据不全，未评分",
      "Dec 14, 2026 is incomplete and not scored",
    ],
    ["来源失败：VIX, VVIX", "Source failed: VIX, VVIX"],
  ])
    assert.equal(translate(zh, "en"), en);
});

test("indicator bands and score levels share the risk scale and recovery is distinct", () => {
  const scale = ["positive", "warning", "elevated", "negative"];
  assert.deepEqual(
    (["normal", "watch", "elevated", "critical"] as const).map(statusTone),
    scale,
  );
  assert.equal(statusTone(null), "muted");
  assert.deepEqual(
    (["low", "moderate", "elevated", "high", "extreme"] as const).map(
      levelTone,
    ),
    [...scale, "negative"],
  );
  assert.deepEqual(STAGE_ORDER.map(stageTone), [
    "positive",
    "warning",
    "negative",
    "recovery",
  ]);
});
