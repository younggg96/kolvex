const { test } = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
const fs = require("node:fs");
const source = fs.readFileSync(require.resolve("../components/chat/parseAnswerVisual.ts"), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const api = {};
new Function("exports", compiled.outputText)(api);
const parse = api.answerVisual;
test("scores use the reading, not the date or a comparison", () => {
  const score = parse("CNN Fear & Greed：12-17 31.97（恐惧），前一日 28.2，一周前 24.49");
  assert.equal(score.value, 31.97);
  assert.equal(score.previous, "28.2");
  assert.equal(
    parse("Kolvex 市场风险模型（实验性，截至 12-17 收盘）：65.2 分，VIX 20.38").value,
    65.2,
  );
  for (const s of [
    "市场风险评分：101",
    "CNN Fear & Greed：12-17 暂缺",
    "市场风险评分：12%",
    "VIX 20.38",
  ])
    assert.equal(parse(s), undefined);
});
test("mention counts ignore rank and keep original precision", () => {
  assert.deepEqual(
    parse("排名第 1，24 小时提及 1,022 次，前一日 291 次、排名第 3").rows.map((r) => r.value),
    [1022, 291],
  );
  assert.equal(parse("24 小时提及 15 次，前一周 23 次"), undefined);
});
test("earnings require a common explicit unit", () => {
  assert.equal(parse("营收 12.3 亿美元，市场预期 11 亿美元。").rows[0].display, "12.3亿美元");
  assert.equal(parse("EPS $1.12, consensus $1.20").kind, "earnings");
  for (const s of [
    "EPS 1，预期 2",
    "营收 3 亿美元，预期 5 万美元",
    "EPS $2, estimate $1,000",
    "营收 $2，预期 $3 亿美元",
    "EPS $1，预期 $2–3",
  ])
    assert.equal(parse(s), undefined);
});
test("sentiment shares preserve gaps and reject duplicates or unrelated figures", () => {
  assert.deepEqual(
    parse("看多 38.0%、谨慎看多 14.6%、中性 37.1%、看空 8.9%").rows.map((r) => r.display),
    ["38.0%", "14.6%", "37.1%", "8.9%"],
  );
  for (const s of [
    "看多 50%、中性 40%、看空 15%",
    "看多 30%、看多 30%、看空 20%",
    "看多 30%，其他样本中性 20%、看空 10%",
  ])
    assert.equal(parse(s), undefined);
});
