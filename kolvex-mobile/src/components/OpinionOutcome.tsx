// The Web's OpinionOutcomeLine (components/youtube/OpinionOutcome.tsx): one quiet line under
// an opinion with how the stock moved after the video, next to the benchmark. Facts only;
// it never says a call was right. The expanded ⓘ note ends with the Web's link to the 回看 page.
import { useState } from "react";
import { router } from "expo-router";
import { Pressable, View } from "react-native";
import { SymbolView } from "expo-symbols";
import {
  outcomeRows,
  type OpinionOutcome,
  type OutcomeTone,
} from "../lib/opinionOutcome";
import { useTheme } from "../lib/theme";
import { Copy } from "./UI";

export function OpinionOutcomeLine({
  outcome,
  horizons,
  benchmark,
}: {
  /** "unavailable" when prices could not be loaded; undefined while loading (renders nothing). */
  outcome?: OpinionOutcome | "unavailable";
  horizons: number[];
  benchmark: string;
}) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  if (!outcome) return null;
  const rows = outcome === "unavailable" ? [] : outcomeRows(outcome, horizons);
  const note =
    outcome === "unavailable"
      ? "发布后的股价变化暂时无法加载。"
      : outcome.status === "no_price_data"
        ? "暂无这只股票的行情数据，无法显示发布后的股价变化。"
        : outcome.status === "no_publish_time"
          ? "缺少视频发布时间，无法计算发布后的股价变化。"
          : rows.length === 0
            ? "视频发布后还没有完整的交易日。"
            : null;
  if (note)
    return (
      <Copy size={12} muted>
        {note}
      </Copy>
    );
  const tone: Record<OutcomeTone, string> = {
    positive: t.accent,
    negative: t.negative,
    flat: t.text,
  };
  return (
    <View style={{ gap: 4 }}>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          columnGap: 12,
          rowGap: 2,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Copy size={12} muted>
            发布后股价
          </Copy>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="如何计算"
            accessibilityState={{ expanded: open }}
            hitSlop={12}
            onPress={() => setOpen((value) => !value)}
          >
            <SymbolView
              name={{ ios: "info.circle", android: "info", web: "info" }}
              size={12}
              tintColor={t.secondary}
            />
          </Pressable>
        </View>
        {rows.map((row) => (
          <Copy key={`${row.kind}:${row.days}`} size={12} muted>
            {row.kind === "toDate"
              ? `至今 ${row.days} 个交易日`
              : `${row.days} 个交易日`}{" "}
            <Copy size={12} bold color={tone[row.tone]} localize={false}>
              {row.stock}
            </Copy>
            {row.benchmark !== null && (
              <Copy size={12} muted>
                {" "}
                {`同期 ${benchmark} ${row.benchmark}`}
              </Copy>
            )}
          </Copy>
        ))}
      </View>
      {open && (
        <View style={{ gap: 6 }}>
          <Copy size={12} muted>
            {`从视频发布后的第一个开盘价起算，到第 5 和第 20 个交易日收盘为止；还没满的，显示到最近一个收盘日为止的变化。使用复权价，并列出同期 ${benchmark} 的涨跌。不含交易成本。这只是事后的价格变化，不代表观点对错，也不预示未来走势。`}
          </Copy>
          <View style={{ alignItems: "flex-start" }}>
            <Copy
              size={12}
              bold
              role="link"
              onPress={() => router.push("/opinion-review")}
            >
              看全部观点之后的整体表现
            </Copy>
          </View>
        </View>
      )}
    </View>
  );
}
