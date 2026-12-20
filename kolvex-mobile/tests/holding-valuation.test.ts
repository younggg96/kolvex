import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import {
  averageGap,
  compactDollars,
  heldStocks,
  isValuationResponse,
} from "../src/lib/holdingValuation";

const web = new URL(
  "../../kolvex-frontend-web-nextjs/lib/holdingValuation.ts",
  import.meta.url,
);
const native = new URL("../src/lib/holdingValuation.ts", import.meta.url);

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
      ts.isRegularExpressionLiteral(node)
        ? node.text
        : undefined,
      children,
    ];
  };
  const found = new Map<string, unknown>();
  for (const node of source.statements) {
    if (ts.isVariableStatement(node))
      for (const item of node.declarationList.declarations)
        found.set(item.name.getText(source), canonical(item));
    else if (
      (ts.isFunctionDeclaration(node) ||
        ts.isInterfaceDeclaration(node) ||
        ts.isTypeAliasDeclaration(node)) &&
      node.name
    )
      found.set(node.name.text, canonical(node));
  }
  return found;
}

test("everything but the fetch is the Web's", () => {
  const expected = declarations(web);
  const actual = declarations(native);
  for (const name of ["heldStocks", "isValuationResponse", "ValuationRow"])
    assert.ok(expected.has(name), name);
  for (const [name, value] of expected)
    if (name !== "loadValuations")
      assert.deepEqual(actual.get(name), value, name);
});

test("held stocks merge across accounts, largest first, options left out", () => {
  assert.deepEqual(
    heldStocks([
      {
        portfolio_positions: [
          { symbol: "aapl", security_name: "Apple", units: 2, price: 100 },
          { symbol: "NVDA", units: 1, price: 500 },
          {
            symbol: "AAPL250117C00200000",
            position_type: "option",
            units: 9,
            price: 9,
          },
        ],
      },
      { portfolio_positions: [{ symbol: "AAPL", units: 2, price: 100 }] },
    ]),
    [
      { symbol: "NVDA", name: "" },
      { symbol: "AAPL", name: "Apple" },
    ],
  );
});

test("average gap and compact dollars", () => {
  assert.equal(averageGap(110, 100)?.toFixed(1), "10.0");
  assert.equal(averageGap(null, 100), null);
  assert.equal(averageGap(110, 0), null);
  assert.equal(compactDollars(1_050_000_000), "$1.05B");
  assert.equal(
    isValuationResponse({
      as_of: "x",
      thresholds: {},
      stocks: {},
      unavailable: [],
    }),
    true,
  );
  assert.equal(isValuationResponse({ stocks: {} }), false);
});
