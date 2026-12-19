import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { nativePathFor } from "../src/lib/deepLinks";
import { signFor } from "../src/lib/format";
import {
  heatColor,
  heatmapHeight,
  heatmapLayout,
  isMarketHeatmap,
  type HeatmapIndustry,
  type HeatmapStock,
} from "../src/lib/marketHeatmap";
import { palette } from "../src/lib/palette";

const web = new URL(
  "../../kolvex-frontend-web-nextjs/lib/marketHeatmap.ts",
  import.meta.url,
);
const native = new URL("../src/lib/marketHeatmap.ts", import.meta.url);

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
      (ts.isFunctionDeclaration(node) || ts.isInterfaceDeclaration(node)) &&
      node.name
    )
      found.set(node.name.text, canonical(node));
  }
  return found;
}

test("contract, layout and labels are the Web's; only fetch and colour output differ", () => {
  const expected = declarations(web);
  const actual = declarations(native);
  for (const name of ["isMarketHeatmap", "labels", "heatmapLayout"])
    assert.ok(expected.has(name), name);
  for (const [name, value] of expected)
    if (name !== "fetchMarketHeatmap" && name !== "heatColor")
      assert.deepEqual(actual.get(name), value, name);
});

test("tile colours carry the Web's token and opacity", () => {
  const source = readFileSync(web, "utf8");
  const body = source.slice(source.indexOf("export function heatColor"));
  const code = ts.transpileModule(
    body.slice(0, body.indexOf("\n}\n") + 2).replace("export ", ""),
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } },
  ).outputText;
  const webColor = new Function("signFor", `${code}; return heatColor;`)(
    signFor,
  ) as (change: number | null, full: number) => string;
  for (const [theme, full] of [
    [palette.light, 3],
    [palette.dark, 3],
    [palette.dark, 45],
  ] as const)
    for (const change of [null, 0, -0.001, 0.4, -1, 2.5, 3, -12]) {
      const css = webColor(change, full);
      const [hex, alpha] = css.includes("--muted-foreground")
        ? [theme.secondary, 0.25]
        : [
            css.includes("--chart-up") ? theme.chartUp : theme.chartDown,
            theme.heatStrength * Number(css.match(/\* ([\d.]+)\)/)![1]),
          ];
      const color = heatColor(change, full, theme);
      assert.equal(color.slice(0, 7), hex, `${change}`);
      assert.ok(
        Math.abs(parseInt(color.slice(7), 16) / 255 - alpha) < 0.01,
        `${change}`,
      );
    }
});

const stock = (
  symbol: string,
  cap: number,
  change: number | null = 1,
): HeatmapStock => ({
  symbol,
  name: `${symbol} Inc`,
  price: 10,
  change_percent: change,
  market_cap: cap,
});
const industry = (key: string, stocks: HeatmapStock[]): HeatmapIndustry => ({
  key,
  sector: "Technology",
  sector_zh: "科技",
  name: key,
  name_zh: "行业",
  stocks,
});

test("a missing move is valid data, a malformed quote is not", () => {
  const payload = (stocks: HeatmapStock[]) => ({
    source: "Yahoo Finance",
    period: "1d",
    session_date: "2026-12-17",
    start_date: null,
    fetched_at: "2026-12-17T21:00:00+00:00",
    stale: false,
    partial: false,
    industries: [industry("banks-diversified", stocks)],
  });
  const jpm = payload([stock("JPM", 8e11, null)]);
  assert.equal(isMarketHeatmap(jpm, "1d"), true);
  assert.equal(isMarketHeatmap(jpm, "1y"), false, "another period's moves");
  assert.equal(isMarketHeatmap(payload([stock("JPM", 0)]), "1d"), false);
  assert.equal(isMarketHeatmap(payload([]), "1d"), false);
});

test("a phone-width map keeps 900 stocks inside their industries", () => {
  const industries = Array.from({ length: 127 }, (_, i) =>
    industry(
      `industry-${i}`,
      Array.from({ length: 7 }, (_, j) => stock(`T${i}X${j}`, 1e12 / (i + 1))),
    ),
  );
  const height = heatmapHeight(358, 889, false);
  assert.equal(height, 358 * 4);
  const boxes = heatmapLayout(industries, 358, height);
  assert.equal(
    boxes.reduce((sum, box) => sum + box.tiles.length, 0),
    889,
  );
  for (const box of boxes)
    for (const tile of box.tiles)
      assert.ok(
        tile.x >= box.x - 1e-6 &&
          tile.y >= box.y + box.header - 1e-6 &&
          tile.x + tile.w <= box.x + box.w + 1e-6 &&
          tile.y + tile.h <= box.y + box.h + 1e-6,
      );
});

test("Web heatmap links open the same view", () => {
  for (const [input, expected] of [
    ["/dashboard?tab=heatmap", "/heatmap"],
    [
      "/dashboard?tab=heatmap&industry=semiconductors",
      "/heatmap/semiconductors",
    ],
    ["/dashboard?tab=heatmap&industry=../admin", "/heatmap"],
    ["/dashboard?tab=heatmap&period=ytd", "/heatmap?period=ytd"],
    [
      "/dashboard?tab=heatmap&industry=semiconductors&period=1m",
      "/heatmap/semiconductors?period=1m",
    ],
    ["/dashboard?tab=heatmap&period=5y", "/heatmap"],
    ["/dashboard", "/"],
    ["/dashboard?tab=calendar", "/"],
  ])
    assert.equal(nativePathFor(input), expected, input);
});
