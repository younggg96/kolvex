// The Web's PortfolioChanges: creator opinion shifts on the stocks the user holds.
import { router } from "expo-router";
import { Pressable, View } from "react-native";
import { catalogue } from "../../lib/featureApi";
import { useNow } from "../../lib/useNow";
import { useText } from "../../lib/i18n";
import { useTheme } from "../../lib/theme";
import { useResource } from "../../lib/useResource";
import { usePreferences } from "../../state/Preferences";
import { CompanyLogo } from "../CompanyLogo";
import { OpinionStrength } from "../OpinionStrength";
import { Copy, Failure, Glass, LoadingStatus, Skeleton, phone } from "../UI";

/** 今天, 昨天, then the calendar day, counted in the reader's own time zone. */
export function dayLabel(value: string, locale: "zh" | "en", now = new Date()) {
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (!Number.isFinite(date.getTime())) return value;
  const start = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((start(now) - start(date)) / 86_400_000);
  if (days === 0) return "今天";
  if (days === 1) return "昨天";
  return date.toLocaleDateString(locale === "zh" ? "zh-CN" : "en-US", {
    month: "short",
    day: "numeric",
  });
}

export function Changes({
  tickers,
  revision,
}: {
  /** Held stocks and ETFs; options are left out. */
  tickers: string[];
  revision: number;
}) {
  const t = useTheme();
  const text = useText();
  const { locale } = usePreferences();
  const result = useResource(
    `portfolio-changes:${revision}`,
    catalogue,
    30_000,
  );
  const now = useNow();
  if (!tickers.length) return null;
  const held = new Set(tickers);
  const shifts = (result.data?.changes ?? [])
    .filter((change) => held.has(change.ticker))
    .sort((a, b) => b.current_date.localeCompare(a.current_date))
    .slice(0, 6);
  return (
    <View style={{ gap: phone(8) }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: phone(12),
        }}
      >
        <View style={{ flexShrink: 1 }}>
          <Copy size={18} bold>
            你的持仓有什么变化
          </Copy>
        </View>
        <Pressable
          accessibilityRole="link"
          hitSlop={10}
          onPress={() => router.push("/updates")}
        >
          <Copy size={14} bold>
            变化动态
          </Copy>
        </Pressable>
      </View>
      <Glass clear style={{ padding: 12 }}>
        {result.error ? (
          <Failure message="博主动态暂时无法加载。" retry={result.refresh} />
        ) : !result.data ? (
          <LoadingStatus label="正在加载博主动态">
            <Skeleton height={168} />
          </LoadingStatus>
        ) : !shifts.length ? (
          <View style={{ padding: 8 }}>
            <Copy size={14} muted>
              现有数据中暂无与你持仓相关的博主动态。
            </Copy>
          </View>
        ) : (
          <>
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                paddingHorizontal: 4,
                paddingVertical: 8,
                borderBottomWidth: 1,
                borderColor: t.border,
              }}
            >
              <Copy size={12} muted>
                股票
              </Copy>
              <Copy size={12} muted>
                观点变化
              </Copy>
            </View>
            {shifts.map((shift) => (
              <Pressable
                key={`${shift.current_date}-${shift.ticker}`}
                accessibilityRole="link"
                onPress={() =>
                  router.push(`/stock/${encodeURIComponent(shift.ticker)}`)
                }
                style={({ pressed }) => ({
                  minHeight: 56,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  paddingHorizontal: 8,
                  paddingVertical: 6,
                  borderRadius: 12,
                  backgroundColor: pressed ? t.wash : "transparent",
                })}
              >
                <CompanyLogo symbol={shift.ticker} size={32} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Copy size={14} lineHeight={20} bold localize={false}>
                    {shift.ticker}
                  </Copy>
                  <Copy size={12} lineHeight={16} muted localize={false}>
                    {`${text(dayLabel(shift.current_date, locale, new Date(now)))} · ${text(`${shift.opinion_count} 条观点`)}`}
                  </Copy>
                </View>
                {shift.change == null ? (
                  <View style={{ alignItems: "flex-end", gap: 2 }}>
                    <OpinionStrength value={shift.current_score} size={13} />
                    <Copy size={12} muted>
                      新观点
                    </Copy>
                  </View>
                ) : (
                  <OpinionStrength value={shift.change} change size={13} />
                )}
              </Pressable>
            ))}
          </>
        )}
      </Glass>
    </View>
  );
}
