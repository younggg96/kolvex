import test from "node:test";
import assert from "node:assert/strict";
import { textBlocks } from "../src/lib/markdownBlocks";
import { parseChartSpec } from "../src/lib/markdownChart";
import { tableColumns } from "../src/lib/markdownTable";

const layout = { fontSize: 13, padding: 28 };
const header = ["项目", "数值"];
const rows = [
  ["收盘价", "439.82 美元（+0.70，+0.16%），盘后约 442.21"],
  ["RSI(14)", "61.8"],
];
const total = (columns: { width: number }[]) =>
  columns.reduce((sum, column) => sum + column.width, 0);

test("A two-column table fills the message and gives the long column the room", () => {
  const columns = tableColumns(header, rows, { ...layout, available: 720 });
  assert.ok(Math.abs(total(columns) - 720) < 0.01);
  assert.ok(columns[1].width > columns[0].width * 2);
});
test("A tight table narrows its long column first, then scrolls at the floor", () => {
  const tight = tableColumns(header, rows, { ...layout, available: 320 });
  assert.ok(Math.abs(total(tight) - 320) < 0.01);
  const floor = tableColumns(header, rows, { ...layout, available: 100 });
  assert.ok(total(floor) > 100);
  assert.equal(Math.round(tight[0].width), floor[0].width);
});
test("Only an all-number column counts as numeric; marks and dashes are ignored", () => {
  const columns = tableColumns(
    ["来源", "条数", "说明"],
    [
      ["Reddit", "**12**", "12 条"],
      ["X", "—", "3"],
    ],
    { ...layout, available: 500 },
  );
  assert.deepEqual(
    columns.map((column) => column.numeric),
    [false, true, false],
  );
});

test("A chart block is drawn from its JSON and never turns a missing value into 0", () => {
  const source =
    '{"type":"bar","title":"观点","items":[{"label":"看多","value":4},{"label":"看空","value":"1"},{"label":"缺","value":null}]}';
  const blocks = textBlocks(`前文\n\`\`\`chart\n${source}\n\`\`\`\n后文`);
  assert.deepEqual(blocks, [
    { kind: "paragraph", text: "前文" },
    { kind: "code", language: "chart", text: source },
    { kind: "paragraph", text: "后文" },
  ]);
  assert.deepEqual(parseChartSpec(source)?.items, [
    { label: "看多", value: 4 },
    { label: "看空", value: 1 },
  ]);
  assert.equal(parseChartSpec('{"items":[{"label'), null);
});
