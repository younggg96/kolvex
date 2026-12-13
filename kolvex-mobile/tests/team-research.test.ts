import assert from "node:assert/strict";
import test from "node:test";
import { compareResearchRuns } from "../src/lib/researchRunComparison";
import type { ResearchRun } from "../src/lib/researchWorkspaceApi";
import {
  savedWorkspaceLink,
  groupSources,
  researchTickers,
} from "../src/lib/chatResearch";
import {
  allowedAgents,
  parse,
  panelSkills,
} from "../src/lib/aiAssistantSettings";

test("team settings drop unknown agents, enforce skills and restore valid limits", () => {
  const prefs = parse(
    JSON.stringify({
      maxAgents: 8,
      multiAgent: "ask",
      defaultSkills: ["news"],
      disabledAgents: ["macro", "unknown"],
    }),
  );
  assert.equal(prefs.maxAgents, 3);
  assert.deepEqual(allowedAgents(prefs, prefs.defaultSkills), [
    "earnings",
    "buzz",
    "research",
  ]);
  assert.deepEqual(panelSkills(prefs, "valuation"), ["fundamentals", "news"]);
  assert.equal(parse("broken").multiAgent, "auto");
});
test("follow ups use only user tickers and sources stay grouped by query and tool", () => {
  assert.deepEqual(
    researchTickers(
      "继续",
      [
        { id: "1", created_at: "", role: "user", content: "$NVDA" },
        { id: "2", created_at: "", role: "assistant", content: "$AMD" },
      ],
      "TSLA",
    ),
    ["NVDA"],
  );
  const link = {
    title: "",
    domain: "example.test",
    url: "https://example.test",
    query: "one",
  };
  assert.deepEqual(
    groupSources([
      link,
      { ...link, query: "two" },
      { ...link, tool: "other" },
      link,
    ]).map((g) => g.items.length),
    [2, 1, 1],
  );
});
test("comparison rejects conflicting evidence and credentialed URLs", () => {
  function run(values: number[], synthesis: string) {
    return {
      synthesis,
      answer_check: {
        claims: values.map((value) => ({
          text: value + "%",
          kind: "percent",
          status: "matched",
          expected: { value, label: "test" },
        })),
      },
    } as ResearchRun;
  }
  const first = run([1], "https://example.test");
  const last = run(
    [3],
    "https://example.test/ https://u:p@example.test/ https://example.test/b。",
  );
  assert.deepEqual(compareResearchRuns(first, last).newSources, [
    "https://example.test/b",
  ]);
  assert.equal(compareResearchRuns(first, last).changedFigures[0].before, "1%");
  assert.deepEqual(
    compareResearchRuns(run([1, 2], ""), last).changedFigures,
    [],
  );
});

test("saved team receipts open only the exact internal workspace route", () => {
  assert.equal(
    savedWorkspaceLink(
      "已交给研究团队。[查看研究进度和结果](/dashboard/workspaces/a-1)",
    )?.id,
    "a-1",
  );
  assert.equal(
    savedWorkspaceLink("[link](https://example.test/dashboard/workspaces/a-1)"),
    null,
  );
  assert.equal(
    savedWorkspaceLink("[link](/dashboard/workspaces/../account)"),
    null,
  );
});
