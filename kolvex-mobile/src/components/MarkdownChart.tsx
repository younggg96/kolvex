// The Web's charts for a ```chart block in an assistant answer.
import { View } from "react-native";
import Svg, { Polyline } from "react-native-svg";
import { withSign } from "../lib/format";
import type { ChartSpec } from "../lib/markdownChart";
import { useTheme } from "../lib/theme";
import { Copy, phone } from "./UI";

/** Values carry a sign only where the chart mixes gains and losses; a count of 4 is not +4. */
function formatter({ items, unit = "" }: ChartSpec) {
  const text = (value: number) =>
    value.toLocaleString("en-US", { maximumFractionDigits: 2 }) + unit;
  return items.some((item) => item.value < 0)
    ? (value: number) => withSign(value, text)
    : text;
}

export function MarkdownChart({ spec }: { spec: ChartSpec }) {
  const t = useTheme();
  return (
    <View
      style={{
        borderRadius: 16,
        borderWidth: 1,
        borderColor: t.rim,
        backgroundColor: t.field,
        padding: phone(14),
        gap: phone(10),
      }}
    >
      {!!(spec.title || spec.unit) && (
        <View
          style={{
            flexDirection: "row",
            alignItems: "baseline",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <View style={{ flexShrink: 1 }}>
            <Copy size={14} bold localize={false}>
              {spec.title}
            </Copy>
          </View>
          <Copy size={12} muted localize={false}>
            {spec.unit}
          </Copy>
        </View>
      )}
      {spec.type === "line" ? <Lines spec={spec} /> : <Bars spec={spec} />}
    </View>
  );
}

/** Ranked values as horizontal bars; negative values hang left of the zero line. */
function Bars({ spec }: { spec: ChartSpec }) {
  const t = useTheme();
  const format = formatter(spec);
  const peak = Math.max(...spec.items.map((item) => Math.abs(item.value)), 1);
  const diverging = spec.items.some((item) => item.value < 0);
  return (
    <View style={{ gap: phone(6) }}>
      {[...spec.items]
        .sort((a, b) => b.value - a.value)
        .map((item, index) => {
          const share = (Math.abs(item.value) / peak) * (diverging ? 50 : 100);
          const positive = item.value >= 0;
          return (
            <View
              key={`${item.label}-${index}`}
              accessible
              accessibilityLabel={`${item.label} ${format(item.value)}`}
              style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
            >
              <View style={{ width: phone(88) }}>
                <Copy size={12} muted lines={1} localize={false}>
                  {item.label}
                </Copy>
              </View>
              <View
                style={{
                  flex: 1,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: t.wash,
                }}
              >
                {diverging && (
                  <View
                    style={{
                      position: "absolute",
                      left: "50%",
                      top: 0,
                      bottom: 0,
                      width: 1,
                      backgroundColor: t.border,
                    }}
                  />
                )}
                <View
                  style={{
                    position: "absolute",
                    top: 0,
                    bottom: 0,
                    ...(diverging
                      ? positive
                        ? { left: "50%" }
                        : { right: "50%" }
                      : { left: 0 }),
                    width: `${share}%`,
                    borderRadius: 4,
                    opacity: 0.8,
                    backgroundColor: positive ? t.accent : t.negative,
                  }}
                />
              </View>
              <View style={{ minWidth: phone(56), alignItems: "flex-end" }}>
                <Copy
                  size={12}
                  color={positive ? undefined : t.negative}
                  localize={false}
                >
                  {format(item.value)}
                </Copy>
              </View>
            </View>
          );
        })}
    </View>
  );
}

/** A series over time: one line, with its ends and its range written below. */
function Lines({ spec }: { spec: ChartSpec }) {
  const t = useTheme();
  const format = formatter(spec);
  const values = spec.items.map((item) => item.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const points = values
    .map(
      (value, index) =>
        `${(index / (values.length - 1)) * 100},${30 - ((value - min) / (max - min || 1)) * 28}`,
    )
    .join(" ");
  const range = `${format(min)} – ${format(max)}`;
  return (
    <View accessible accessibilityLabel={`${spec.title ?? ""} ${range}`}>
      <Svg
        width="100%"
        height={64}
        viewBox="0 0 100 32"
        preserveAspectRatio="none"
      >
        <Polyline
          points={points}
          fill="none"
          stroke={t.accent}
          strokeWidth={1.25}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </Svg>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        {[spec.items[0].label, range, spec.items[values.length - 1].label].map(
          (label, index) => (
            <Copy key={index} size={11} muted localize={false}>
              {label}
            </Copy>
          ),
        )}
      </View>
    </View>
  );
}
