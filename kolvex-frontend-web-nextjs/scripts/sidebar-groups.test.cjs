const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const exports_ = {};
vm.runInNewContext(
  ts.transpileModule(
    fs.readFileSync(path.join(__dirname, "../components/layout/navItems.ts"), "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } },
  ).outputText,
  { exports: exports_, require: () => ({}) },
);
const { MAIN_NAV_ITEMS, NAV_GROUPS, activeNavGroup } = exports_;

test("every sidebar route opens the group that lists it", () => {
  for (const item of MAIN_NAV_ITEMS) {
    assert.equal(activeNavGroup(item.href), item.group, item.href);
    for (const child of item.children ?? [])
      assert.equal(activeNavGroup(child.href), item.group, child.href);
  }
});

test("detail pages open their section; pages outside the nav open none", () => {
  assert.equal(activeNavGroup("/dashboard/market/NVDA"), "track");
  assert.equal(activeNavGroup("/dashboard/trading-analysis/some-id"), "research");
  assert.equal(activeNavGroup("/dashboard/settings"), null);
});

test("every group has at least one route to fold", () => {
  for (const group of NAV_GROUPS)
    assert.ok(
      MAIN_NAV_ITEMS.some((item) => item.group === group.id),
      group.id,
    );
});
