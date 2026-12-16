// The Web's DataTable for assistant Markdown: hairline rules, one width per column, and
// sideways scrolling only when the columns need it.
import { type ReactNode, useState } from "react";
import { ScrollView, View } from "react-native";
import { tableColumns } from "../lib/markdownTable";
import { useTheme } from "../lib/theme";
import { Copy, phone } from "./UI";

const BODY = 13;

export function MarkdownTable({
  header,
  rows,
  render,
}: {
  header: string[];
  rows: string[][];
  /** Draws a cell's inline Markdown. */
  render: (cell: string) => ReactNode;
}) {
  const t = useTheme();
  const [available, setAvailable] = useState(0);
  const inset = phone(14);
  const columns = tableColumns(header, rows, {
    available,
    fontSize: phone(BODY),
    padding: inset * 2,
  });
  return (
    <View
      // The border sits outside the room the columns share.
      onLayout={(event) => setAvailable(event.nativeEvent.layout.width - 2)}
      style={{
        borderRadius: 16,
        borderWidth: 1,
        borderColor: t.rim,
        backgroundColor: t.field,
        overflow: "hidden",
        opacity: available ? 1 : 0,
      }}
    >
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View>
          {[header, ...rows].map((row, r) => (
            <View
              key={r}
              style={{
                flexDirection: "row",
                borderTopWidth: r ? 1 : 0,
                borderColor: t.border,
                backgroundColor: r ? undefined : t.field,
              }}
            >
              {columns.map(({ width, numeric }, c) => (
                <View
                  key={c}
                  style={{
                    width,
                    paddingHorizontal: inset,
                    paddingVertical: phone(10),
                    alignItems: numeric ? "flex-end" : "flex-start",
                  }}
                >
                  <Copy
                    size={r ? BODY : 12}
                    lineHeight={r ? 24 : 18}
                    bold={!r}
                    muted={!r}
                    selectable
                  >
                    {render(row[c] ?? "")}
                  </Copy>
                </View>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}
