import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { answerVisual as parse, visualText } from "../src/lib/answerVisual";

const web = new URL(
  "../../kolvex-frontend-web-nextjs/components/chat/parseAnswerVisual.ts",
  import.meta.url,
);
const native = new URL("../src/lib/answerVisual.ts", import.meta.url);

/** Each top-level declaration as kinds, names, literals and regexes; formatting ignored. */
function declarations(url: URL) {
  const source = ts.createSourceFile(
    url.pathname,
    readFileSync(url, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  const canonical = (node: ts.Node): unknown => {
    if (ts.isParenthesizedExpression(node)) return canonical(node.expression);
    const children: unknown[] = [];
    ts.forEachChild(node, (child) => void children.push(canonical(child)));
    return [
      node.kind,
      ts.isIdentifier(node) ||
      ts.isStringLiteral(node) ||
      ts.isNumericLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isRegularExpressionLiteral(node)
        ? node.text
        : undefined,
      children,
    ];
  };
  const found = new Map<string, unknown>();
  for (const node of source.statements) {
    const name =
      ts.isFunctionDeclaration(node) || ts.isTypeAliasDeclaration(node)
        ? node.name?.getText(source)
        : undefined;
    if (name) found.set(name, canonical(node));
  }
  return found;
}

test("the parser matches the Web's parseAnswerVisual.ts", () => {
  const ours = declarations(native);
  const theirs = declarations(web);
  // visualText is the App's stand-in for the Web's textOf(children).
  ours.delete("visualText");
  assert.deepEqual([...ours.keys()].sort(), [...theirs.keys()].sort());
  for (const [name, node] of theirs)
    assert.deepEqual(ours.get(name), node, `${name} differs from the Web`);
});

// The Web's scripts/chat-visuals.test.cjs.
test("scores use the reading, not the date or a comparison", () => {
  const score = parse(
    "CNN Fear & Greed：12-17 31.97（恐惧），前一日 28.2，一周前 24.49",
  );
  assert.ok(score?.kind === "score");
  assert.equal(score.value, 31.97);
  assert.equal(score.previous, "28.2");
  const risk = parse(
    "Kolvex 市场风险模型（实验性，截至 12-17 收盘）：65.2 分，VIX 20.38",
  );
  assert.ok(risk?.kind === "score");
  assert.equal(risk.value, 65.2);
  for (const s of [
    "市场风险评分：101",
    "CNN Fear & Greed：12-17 暂缺",
    "市场风险评分：12%",
    "VIX 20.38",
  ])
    assert.equal(parse(s), undefined);
});

test("mention counts ignore rank and keep original precision", () => {
  const mentions = parse(
    "排名第 1，24 小时提及 1,022 次，前一日 291 次、排名第 3",
  );
  assert.ok(mentions && mentions.kind !== "score");
  assert.deepEqual(
    mentions.rows.map((r) => r.value),
    [1022, 291],
  );
  assert.equal(parse("24 小时提及 15 次，前一周 23 次"), undefined);
});

test("earnings require a common explicit unit", () => {
  const revenue = parse("营收 12.3 亿美元，市场预期 11 亿美元。");
  assert.ok(revenue && revenue.kind !== "score");
  assert.equal(revenue.rows[0].display, "12.3亿美元");
  assert.equal(parse("EPS $1.12, consensus $1.20")?.kind, "earnings");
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
  const shares = parse("看多 38.0%、谨慎看多 14.6%、中性 37.1%、看空 8.9%");
  assert.ok(shares && shares.kind !== "score");
  assert.deepEqual(
    shares.rows.map((r) => r.display),
    ["38.0%", "14.6%", "37.1%", "8.9%"],
  );
  for (const s of [
    "看多 50%、中性 40%、看空 15%",
    "看多 30%、看多 30%、看空 20%",
    "看多 30%，其他样本中性 20%、看空 10%",
  ])
    assert.equal(parse(s), undefined);
});

test("Markdown is read as the Web reads rendered text; inline code is skipped", () => {
  assert.equal(
    visualText("**看多** 38%、[中性](https://kolvex.app) 37%"),
    "看多 38%、中性 37%",
  );
  assert.equal(visualText("`SPX` 情绪：看多 40%"), undefined);
});
