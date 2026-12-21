// The Web's AnswerVisual (components/chat/AnswerVisual.tsx): a small chart under a saved
// answer's paragraph or list item that states adjacent, labelled figures. Decorative, as on
// the Web (aria-hidden): the sentence above already reads the same numbers out.
import { SymbolView } from "expo-symbols";
import { View } from "react-native";
import { answerVisual } from "../lib/answerVisual";
import { useTheme } from "../lib/theme";
import { Copy, phone } from "./UI";

type Series =
  "compare-1" | "compare-2" | "compare-3" | "compare-4" | "compare-5";
/** The Web's series order; the third is the muted foreground. */
const SERIES: (Series | "muted")[] = [
  "compare-1",
  "compare-4",
  "muted",
  "compare-2",
  "compare-3",
  "compare-5",
];

const ROW_GAP = 8;
/** One row's height in each column, so the three columns line up. */
const cell = { height: 20, justifyContent: "center" } as const;

const ICONS = {
  score: { ios: "gauge.with.dots.needle.50percent", android: "speed" },
  sentiment: { ios: "chart.pie", android: "pie_chart" },
  mentions: {
    ios: "bubble.left.and.bubble.right",
    android: "forum",
  },
  earnings: { ios: "chart.bar", android: "bar_chart" },
} as const;

export function AnswerVisual({ text }: { text: string }) {
  const t = useTheme();
  const data = answerVisual(text);
  if (!data) return null;
  const color = (index: number) => {
    const key = SERIES[index % SERIES.length];
    return key === "muted" ? t.secondary : t.chartSeries[key];
  };
  const icon = ICONS[data.kind];
  const frame = {
    borderRadius: 16,
    backgroundColor: t.field,
    paddingHorizontal: phone(16),
    paddingVertical: phone(14),
  };
  const hidden = {
    accessibilityElementsHidden: true,
    importantForAccessibility: "no-hide-descendants" as const,
  };
  const Icon = () => (
    <SymbolView
      name={{ ...icon, web: icon.android } as never}
      size={16}
      tintColor={t.secondary}
    />
  );

  if (data.kind === "score")
    return (
      <View {...hidden} style={frame}>
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Icon />
          <Copy size={13} bold localize={false}>
            {data.label}
          </Copy>
          <View style={{ marginLeft: "auto" }}>
            <Copy size={20} bold localize={false}>
              {data.display}
            </Copy>
          </View>
        </View>
        <View
          style={{
            height: 8,
            marginVertical: 12,
            flexDirection: "row",
            gap: 4,
          }}
        >
          {[0, 1, 2, 3, 4].map((i) => (
            <View
              key={i}
              style={{
                flex: 1,
                borderRadius: 2,
                backgroundColor: t.chartSeries["compare-1"],
                opacity: 0.2 + i * 0.2,
              }}
            />
          ))}
          <View
            style={{
              position: "absolute",
              left: `${data.value}%`,
              top: -3,
              width: 14,
              height: 14,
              marginLeft: -7,
              borderRadius: 7,
              borderWidth: 2,
              borderColor: t.background,
              backgroundColor: t.text,
            }}
          />
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Copy size={12} muted localize={false}>
            0
          </Copy>
          {data.previous ? (
            <Copy size={12} muted>
              {`前一日 ${data.previous}`}
            </Copy>
          ) : null}
          <Copy size={12} muted localize={false}>
            100
          </Copy>
        </View>
      </View>
    );

  const split = data.kind === "sentiment";
  const peak = split ? 100 : Math.max(...data.rows.map((r) => r.value));
  return (
    <View {...hidden} style={[frame, { gap: 10 }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Icon />
        {split ? (
          <Copy size={13} bold>
            情绪占比
          </Copy>
        ) : data.kind === "mentions" ? (
          <Copy size={13} bold>
            提及次数
          </Copy>
        ) : (
          <Copy size={13} bold localize={false}>
            {data.label}
          </Copy>
        )}
      </View>
      {split ? (
        <>
          <View
            style={{
              height: 12,
              flexDirection: "row",
              borderRadius: 6,
              overflow: "hidden",
              backgroundColor: t.wash,
            }}
          >
            {data.rows.map((r, i) => (
              <View
                key={r.label}
                style={{ width: `${r.value}%`, backgroundColor: color(i) }}
              />
            ))}
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 6 }}>
            {data.rows.map((r, i) => (
              <View
                key={r.label}
                style={{
                  width: "50%",
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingRight: 16,
                }}
              >
                <View
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: color(i),
                  }}
                />
                <Copy size={13} muted localize={false}>
                  {r.label}
                </Copy>
                <View style={{ marginLeft: "auto" }}>
                  <Copy size={13} bold localize={false}>
                    {r.display}
                  </Copy>
                </View>
              </View>
            ))}
          </View>
        </>
      ) : (
        // The Web's grid-cols-[auto_1fr_auto]: labels, bars and values each form a
        // column, so every bar starts at the same x whatever the label's width.
        <View style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ gap: ROW_GAP }}>
            {data.rows.map((r, i) => (
              <View key={r.label} style={cell}>
                {data.kind === "earnings" && i === 0 ? (
                  <Copy size={13} muted>
                    实际
                  </Copy>
                ) : (
                  <Copy size={13} muted localize={false}>
                    {r.label}
                  </Copy>
                )}
              </View>
            ))}
          </View>
          <View style={{ flex: 1, gap: ROW_GAP }}>
            {data.rows.map((r, i) => (
              <View key={r.label} style={cell}>
                <View
                  style={{
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: t.wash,
                  }}
                >
                  <View
                    style={{
                      height: "100%",
                      borderRadius: 4,
                      width: `${peak ? (r.value / peak) * 100 : 0}%`,
                      backgroundColor: i ? t.secondary : color(0),
                      opacity: i ? 0.6 : 1,
                    }}
                  />
                </View>
              </View>
            ))}
          </View>
          <View style={{ gap: ROW_GAP, alignItems: "flex-end" }}>
            {data.rows.map((r) => (
              <View key={r.label} style={cell}>
                <Copy size={13} bold localize={false}>
                  {r.display}
                </Copy>
              </View>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}
