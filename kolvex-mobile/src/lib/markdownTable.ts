// Column sizing for Markdown tables: the Web's `columnLayouts`
// (components/markdown/rich-markdown.tsx) plus the share-out a browser's table does itself.

const NUMERIC =
  /^[-+]?[$€£¥]?\s*\d[\d,.]*\s*(%|x|×|bps)?\s*(b|m|k|bn|tn|万亿|亿|万)?$/i;
const isNumericCell = (value: string) =>
  value.length <= 16 && NUMERIC.test(value);

/** What the reader sees of a cell: no bold or code marks, links as their label. */
const plain = (cell: string) =>
  cell
    .replace(/\[([^\]]+)\]\([^)\s]+\)/g, "$1")
    .replace(/\*\*|`/g, "")
    .trim();

/** Text length in em: a CJK glyph fills the em box, Latin text runs about half of it. */
function textUnits(text: string) {
  let units = 0;
  for (const glyph of text)
    units += /[⺀-鿿豈-﫿＀-｠]/.test(glyph)
      ? 1
      : /[A-Z%+]/.test(glyph)
        ? 0.72
        : 0.58;
  return units;
}

/** Anything this short stays on one line; a table of labels should not wrap at all. */
const ONE_LINE_UNITS = 8;
const WRAPPED_UNITS = { min: 8, max: 18 };
const LINES = { header: 2, body: 3 };

export type TableColumn = { numeric: boolean; width: number };

/**
 * A width for each column. Columns take the room their text wants and the table fills
 * `available`; when that is not enough they narrow towards a readable floor, past which
 * the table is wider than the page and scrolls.
 */
export function tableColumns(
  header: string[],
  rows: string[][],
  {
    available,
    fontSize,
    padding,
  }: { available: number; fontSize: number; padding: number },
): TableColumn[] {
  const columns = header.map((title, index) => {
    const body = rows.map((row) => plain(row[index] ?? ""));
    const values = body.filter((value) => value && !/^[—-]$/.test(value));
    const headerUnits = textUnits(plain(title));
    const bodyUnits = Math.max(0, ...body.map(textUnits));
    const longest = Math.max(headerUnits, bodyUnits);
    const floor =
      longest <= ONE_LINE_UNITS
        ? longest
        : Math.min(
            WRAPPED_UNITS.max,
            Math.max(
              WRAPPED_UNITS.min,
              headerUnits / LINES.header,
              bodyUnits / LINES.body,
            ),
          );
    const px = (units: number) => Math.ceil(units * fontSize) + padding;
    return {
      numeric: values.length > 0 && values.every(isNumericCell),
      min: px(floor),
      max: px(longest),
    };
  });
  const sum = (key: "min" | "max") =>
    columns.reduce((total, column) => total + column[key], 0);
  const min = sum("min");
  const max = sum("max");
  return columns.map((column) => ({
    numeric: column.numeric,
    width:
      available >= max
        ? (column.max / max) * available
        : available > min
          ? column.min +
            ((column.max - column.min) / (max - min)) * (available - min)
          : column.min,
  }));
}
