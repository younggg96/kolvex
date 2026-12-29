const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../lib/llmUsage.ts"), "utf8");
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const module_ = { exports: {} };
vm.runInNewContext(code, { module: module_, exports: module_.exports });
const lib = module_.exports;

test("a small cost never reads as free", () => {
  assert.equal(lib.formatYuan(0), "¥0.00");
  assert.equal(lib.formatYuan(1), "<¥0.0001");
  assert.equal(lib.formatYuan(12_300), "¥0.0123");
  assert.equal(lib.formatYuan(2_345_000), "¥2.35");
});

test("jobs, known users and deleted users are told apart", () => {
  const label = (user) => lib.userLabel({ email: null, username: null, ...user })[1];
  assert.equal(label({ user_id: null }), "后台任务");
  assert.equal(label({ user_id: "12345678-aaaa", email: "a@example.com" }), "a@example.com");
  assert.equal(label({ user_id: "12345678-aaaa" }), "已删除用户 12345678");
});

test("402 reads as an empty balance and unknown codes stay visible", () => {
  assert.equal(lib.errorLabel("http_402")[1], "余额不足");
  assert.equal(lib.errorLabel("http_500")[1], "失败（HTTP 500）");
  assert.equal(lib.errorLabel("ReadTimeout")[0], "Failed (ReadTimeout)");
  assert.equal(lib.featureLabel("new_feature")[1], "new_feature");
});

test("missing token counts are not shown as zero", () => {
  assert.equal(lib.inputTokens({ cache_hit_tokens: null, cache_miss_tokens: null }), null);
  assert.equal(lib.inputTokens({ cache_hit_tokens: 4, cache_miss_tokens: 6 }), 10);
});

test("every feature the backend logs has a label", () => {
  const root = path.join(__dirname, "../../kolvex-backend-py/app");
  const files = fs.readdirSync(root, { recursive: true }).filter((f) => f.endsWith(".py"));
  const found = new Set();
  for (const file of files) {
    const text = fs.readFileSync(path.join(root, file), "utf8");
    for (const match of text.matchAll(
      /(?:track_feature\(|usage_log\(|client_hooks\(db, |record_response\(\s*response, feature=)"([a-z_]+)"/g,
    ))
      found.add(match[1]);
  }
  assert.ok(found.size >= 13, `only found ${[...found]}`);
  for (const feature of found) assert.notEqual(lib.featureLabel(feature)[1], feature);
});
