// The Web's PolymarketTechMarkets (components/decision/PolymarketTechMarkets.tsx), on the
// macro page: active Polymarket events on tracked technology stocks, ranked by the backend
// by 24-hour volume, with implied probabilities. Collapsed by default and loaded only
// once opened, as on the Web. The Web's stock Select is the native option sheet here.
import { useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { SymbolView } from "expo-symbols";
import { useText } from "../lib/i18n";
import { safeExternal } from "../lib/links";
import {
  readPolymarketTech,
  type TechPredictionMarket,
} from "../lib/polymarketTech";
import { useTheme } from "../lib/theme";
import { useResource } from "../lib/useResource";
import { useVisiblePolling } from "../lib/useVisiblePolling";
import { usePreferences } from "../state/Preferences";
import { CompanyLogo } from "./CompanyLogo";
import { OptionGroup, OptionSheet } from "./OptionSheet";
import {
  Button,
  Copy,
  Glass,
  GlassIconButton,
  LoadingStatus,
  phone,
} from "./UI";

const MARKET_BATCH_SIZE = 10;
const POLL_MS = 60_000;

function useFormats() {
  const { locale } = usePreferences();
  const intl = locale === "en" ? "en-US" : "zh-CN";
  return {
    date: (value: string) =>
      `${new Intl.DateTimeFormat(intl, {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "America/New_York",
      }).format(new Date(value))} ET`,
    percent: (value: number) =>
      new Intl.NumberFormat(intl, {
        style: "percent",
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }).format(value / 100),
    money: (value: number | null) =>
      value === null
        ? "—"
        : new Intl.NumberFormat(intl, { maximumFractionDigits: 0 }).format(
            value,
          ),
  };
}

function PredictionRow({
  market,
  delayed,
  first,
}: {
  market: TechPredictionMarket;
  delayed: boolean;
  first: boolean;
}) {
  const t = useTheme();
  const f = useFormats();
  const text = useText();
  const [source, setSource] = useState(false);
  const url = safeExternal(market.source_url);
  return (
    <View
      style={{
        paddingVertical: 12,
        gap: 8,
        borderTopWidth: first ? 0 : 1,
        borderColor: t.border,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          columnGap: 8,
          rowGap: 4,
        }}
      >
        {market.symbols.map((symbol) => (
          <View
            key={symbol}
            style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
          >
            <CompanyLogo symbol={symbol} size={phone(24)} />
            <Copy size={12} bold localize={false}>
              {symbol}
            </Copy>
          </View>
        ))}
        {delayed || market.status === "stale" ? (
          <View
            style={{
              borderRadius: 999,
              paddingHorizontal: 8,
              paddingVertical: 2,
              backgroundColor: `${t.warning}1A`,
            }}
          >
            <Copy size={12} color={t.warning}>
              数据已过期
            </Copy>
          </View>
        ) : null}
      </View>
      <Pressable
        accessibilityRole="link"
        disabled={!url}
        onPress={() => url && void Linking.openURL(url).catch(() => undefined)}
        style={({ pressed }) => ({
          minHeight: 44,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <View style={{ flex: 1 }}>
          {/* The question stays in its source language. */}
          <Copy size={14} bold localize={false}>
            {market.question}
          </Copy>
        </View>
        <SymbolView
          name={{
            ios: "arrow.up.right",
            android: "north_east",
            web: "north_east",
          }}
          size={12}
          tintColor={t.secondary}
        />
      </Pressable>
      <View
        accessible
        accessibilityLabel={text("隐含概率")}
        style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}
      >
        {market.outcomes.map((outcome) => (
          <View
            key={outcome.label}
            style={{
              flexBasis: "48%",
              flexGrow: 1,
              borderRadius: 12,
              paddingHorizontal: 10,
              paddingVertical: 6,
              backgroundColor: t.wash,
            }}
          >
            <Copy
              size={12}
              color={t.secondaryOnTint}
              localize={outcome.label === "Yes" || outcome.label === "No"}
            >
              {outcome.label === "Yes"
                ? "是"
                : outcome.label === "No"
                  ? "否"
                  : outcome.label}
            </Copy>
            <Copy size={16} bold localize={outcome.probability === null}>
              {outcome.probability === null
                ? "暂无概率"
                : f.percent(outcome.probability)}
            </Copy>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 16 }}>
        <Copy size={12} muted>
          {`24小时成交量 USD ${f.money(market.volume_24h_usd)}`}
        </Copy>
        {market.ends_at ? (
          <Copy size={12} muted>
            {`截止 ${f.date(market.ends_at)}`}
          </Copy>
        ) : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: source }}
        onPress={() => setSource((value) => !value)}
        style={{
          minHeight: 44,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          alignSelf: "flex-start",
        }}
      >
        <SymbolView
          name={{
            ios: source ? "chevron.up" : "chevron.down",
            android: source ? "expand_less" : "expand_more",
            web: source ? "expand_less" : "expand_more",
          }}
          size={11}
          tintColor={t.secondary}
        />
        <Copy size={12} muted>
          来源详情
        </Copy>
      </Pressable>
      {source ? (
        <View style={{ gap: 2 }}>
          <Copy size={12} muted localize={false}>
            {market.event_title}
          </Copy>
          <Copy size={12} muted>
            {`来源记录更新：${market.source_updated_at ? f.date(market.source_updated_at) : "未知"}`}
          </Copy>
        </View>
      ) : null}
    </View>
  );
}

export function PolymarketTechMarkets({ user }: { user: string }) {
  const t = useTheme();
  const f = useFormats();
  const text = useText();
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(MARKET_BATCH_SIZE);
  const [symbol, setSymbol] = useState("all");
  const [filtering, setFiltering] = useState(false);
  const [info, setInfo] = useState(false);
  const r = useResource(
    `polymarket-tech:${user}:${open}`,
    (signal) =>
      open ? readPolymarketTech(user, signal) : Promise.resolve(undefined),
    60_000,
    { cache: true },
  );
  useVisiblePolling(r.refresh, POLL_MS, open);
  const data = r.data;
  const markets = data?.markets ?? [];
  const visible =
    symbol === "all"
      ? markets
      : markets.filter((market) => market.symbols.includes(symbol));
  const delayed = !!r.error || data?.status === "stale";
  const partial = data?.status === "partial";
  const failed =
    !!r.error || data?.status === "unavailable" || data?.status === "stale";
  const refreshing = r.loading && !!data;
  const pick = (value: string) => {
    setSymbol(value);
    setCount(MARKET_BATCH_SIZE);
  };
  return (
    <View style={{ gap: 8 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((value) => !value)}
        style={({ pressed }) => ({
          minHeight: phone(56),
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          paddingHorizontal: 12,
          borderRadius: 16,
          backgroundColor: pressed ? t.wash : "transparent",
        })}
      >
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
          <Copy size={14} bold>
            科技股预测事件
          </Copy>
          <Copy size={12} muted localize={false}>
            Polymarket
          </Copy>
        </View>
        <SymbolView
          name={{
            ios: open ? "chevron.up" : "chevron.down",
            android: open ? "expand_less" : "expand_more",
            web: open ? "expand_less" : "expand_more",
          }}
          size={13}
          tintColor={t.secondary}
        />
      </Pressable>
      {open && (
        <Glass style={{ paddingHorizontal: 16, paddingVertical: 8 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingBottom: 8,
              borderBottomWidth: 1,
              borderColor: t.border,
            }}
          >
            <View
              style={{
                flex: 1,
                flexDirection: "row",
                flexWrap: "wrap",
                alignItems: "center",
                columnGap: 10,
                rowGap: 4,
              }}
            >
              {data?.tracked_symbols.length && markets.length ? (
                <Button size="sm" onPress={() => setFiltering(true)}>
                  {symbol === "all" ? "全部股票" : symbol}
                </Button>
              ) : null}
              <Copy size={12} muted>
                按24小时成交量排序
              </Copy>
            </View>
            <GlassIconButton
              icon={{ ios: "info.circle", android: "info", web: "info" }}
              label="预测事件说明"
              selected={info}
              onPress={() => setInfo((value) => !value)}
            />
            <GlassIconButton
              icon={{
                ios: "arrow.clockwise",
                android: "refresh",
                web: "refresh",
              }}
              label="刷新"
              disabled={refreshing}
              onPress={r.refresh}
            />
          </View>
          {info ? (
            <View style={{ gap: 6, paddingVertical: 8 }}>
              <Copy size={12} muted>
                市场价格反映事件的隐含概率，不代表投资收益或公司预测。问题保留来源原文。
              </Copy>
              {data?.tracked_symbols.length ? (
                <Copy size={12} muted>
                  {`覆盖股票：${data.tracked_symbols.join(" · ")}`}
                </Copy>
              ) : null}
              <Copy size={12} muted>
                有限搜索样本，最多展示50个市场，不代表 Polymarket 全部事件。
              </Copy>
            </View>
          ) : null}
          {(delayed || partial) && markets.length > 0 ? (
            <View
              accessibilityRole="alert"
              style={{
                marginTop: 8,
                borderRadius: 12,
                paddingHorizontal: 12,
                paddingVertical: 8,
                backgroundColor: `${t.warning}1A`,
              }}
            >
              <Copy size={12} color={t.warning}>
                {delayed
                  ? "数据已过期，请核对来源时间。"
                  : `部分数据源失败：${data?.failed_symbols.join("、")}。保留的旧条目已标注过期。`}
              </Copy>
            </View>
          ) : null}
          {r.loading && !data ? (
            <LoadingStatus label="正在获取预测事件">
              <View style={{ minHeight: phone(128) }} />
            </LoadingStatus>
          ) : visible.length ? (
            <>
              {visible.slice(0, count).map((market, index) => (
                <PredictionRow
                  key={market.id}
                  market={market}
                  delayed={delayed}
                  first={index === 0}
                />
              ))}
              {visible.length > count ? (
                <Button
                  onPress={() => setCount((value) => value + MARKET_BATCH_SIZE)}
                >
                  加载更多
                </Button>
              ) : null}
            </>
          ) : markets.length ? (
            <View
              style={{ gap: 8, paddingVertical: 16, alignItems: "flex-start" }}
            >
              <Copy size={14}>{`当前快照没有 ${symbol} 的进行中事件。`}</Copy>
              <Button size="sm" onPress={() => pick("all")}>
                查看全部股票
              </Button>
            </View>
          ) : (
            <View
              accessibilityRole={failed ? "alert" : undefined}
              style={{ gap: 8, paddingVertical: 16, alignItems: "flex-start" }}
            >
              <Copy size={14}>
                {failed || partial
                  ? "预测事件暂不可用，请重试刷新。"
                  : data?.status === "pending"
                    ? "正在准备首份预测事件数据。"
                    : "本次搜索没有找到匹配的进行中事件。"}
              </Copy>
              <Button size="sm" disabled={refreshing} onPress={r.refresh}>
                重试
              </Button>
            </View>
          )}
          {data?.fetched_at ? (
            <View
              style={{
                marginTop: 4,
                paddingTop: 12,
                paddingBottom: 4,
                borderTopWidth: 1,
                borderColor: t.border,
              }}
            >
              <Copy size={12} muted>
                {`Polymarket · 采集时间：${f.date(data.fetched_at)}`}
              </Copy>
            </View>
          ) : null}
          <OptionSheet
            title="按股票筛选"
            visible={filtering}
            onClose={() => setFiltering(false)}
            onReset={symbol === "all" ? undefined : () => pick("all")}
          >
            <OptionGroup
              label="股票"
              localize={false}
              options={[
                ["all", text("全部股票")] as const,
                ...(data?.tracked_symbols ?? []).map(
                  (ticker) => [ticker, ticker] as const,
                ),
              ]}
              value={symbol}
              onChange={(value) => {
                pick(value);
                setFiltering(false);
              }}
            />
          </OptionSheet>
        </Glass>
      )}
    </View>
  );
}
