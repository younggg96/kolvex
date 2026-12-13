import { router } from "expo-router";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { useState, type ReactNode } from "react";
import { Linking, Pressable, ScrollView, View } from "react-native";
import { quote } from "../lib/api";
import {
  moveSidePanel,
  toggleSidePanel,
  toggleSidePanelCollapsed,
  type SidePanelId,
  type SidePanelLayout,
} from "../lib/chartSidePanels";
import { latestQuote, quoteSessionLabel } from "../lib/chartQuote";
import { holdings, news } from "../lib/contentApi";
import { signedPercent } from "../lib/format";
import { useText } from "../lib/i18n";
import { safeExternal } from "../lib/links";
import { isSymbol, number } from "../lib/models";
import {
  groupBySector,
  sectorLabel,
  useStockSectors,
} from "../lib/stockSectors";
import { useTheme } from "../lib/theme";
import { useMarketPolling } from "../lib/useMarketPolling";
import { useResource } from "../lib/useResource";
import { useAuth } from "../state/Auth";
import { usePreferences } from "../state/Preferences";
import { useWatchlist } from "../state/Watchlist";
import { CompanyLogo } from "./CompanyLogo";
import { Earnings } from "./StockResearch";
import { Button, Copy, Failure, Skeleton, LoadingStatus } from "./UI";

const PANELS: {
  id: SidePanelId;
  label: string;
  icon: SymbolViewProps["name"];
}[] = [
  {
    id: "watchlist",
    label: "自选股",
    icon: { ios: "star", android: "star", web: "star" },
  },
  {
    id: "ai",
    label: "AI 图表操作",
    icon: { ios: "sparkles", android: "auto_awesome", web: "auto_awesome" },
  },
  {
    id: "news",
    label: "新闻",
    icon: { ios: "newspaper", android: "newspaper", web: "newspaper" },
  },
  {
    id: "earnings",
    label: "财报",
    icon: {
      ios: "list.bullet.rectangle",
      android: "receipt_long",
      web: "receipt_long",
    },
  },
];

export function ChartTerminalRail({
  symbol,
  layout,
  width,
  onChange,
  onSelectSymbol,
  ai,
}: {
  symbol: string;
  layout: SidePanelLayout;
  width: number;
  onChange: (layout: SidePanelLayout) => void;
  onSelectSymbol: (symbol: string) => void;
  ai: ReactNode;
}) {
  const t = useTheme();
  const [arranging, setArranging] = useState(false);
  const [keepAi, setKeepAi] = useState(false);
  const open = layout.open.length > 0;
  const aiVisible =
    layout.open.includes("ai") && !layout.collapsed.includes("ai");
  const panels: Record<SidePanelId, ReactNode> = {
    watchlist: (
      <ChartWatchlist symbol={symbol} onSelectSymbol={onSelectSymbol} />
    ),
    ai,
    news: <ChartNews symbol={symbol} />,
    earnings: <Earnings symbol={symbol} />,
  };

  function update(next: SidePanelLayout) {
    setKeepAi(keepAi || aiVisible);
    onChange(next);
    if (!next.open.length) setArranging(false);
  }

  return (
    <View
      style={{
        width,
        minWidth: 0,
        flexDirection: "row",
        borderLeftWidth: 1,
        borderColor: t.border,
      }}
    >
      <ScrollView
        style={{ flex: 1, display: open ? "flex" : "none" }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 16 }}
      >
        {(keepAi && !layout.open.includes("ai")
          ? [...layout.open, "ai" as const]
          : layout.open
        ).map((id, index) => {
          const visible = index < layout.open.length;
          const label = PANELS.find((item) => item.id === id)!.label;
          const expanded = !layout.collapsed.includes(id);
          return (
            <View
              key={id}
              style={{
                display: visible ? "flex" : "none",
                borderBottomWidth: 1,
                borderColor: t.border,
              }}
            >
              <View
                style={{
                  minHeight: 36,
                  flexDirection: "row",
                  alignItems: "center",
                  paddingHorizontal: 8,
                  gap: 2,
                }}
              >
                <RailButton
                  icon={
                    expanded
                      ? {
                          ios: "chevron.down",
                          android: "expand_more",
                          web: "expand_more",
                        }
                      : {
                          ios: "chevron.right",
                          android: "chevron_right",
                          web: "chevron_right",
                        }
                  }
                  label={expanded ? "折叠面板" : "展开面板"}
                  selected={!expanded}
                  onPress={() => update(toggleSidePanelCollapsed(layout, id))}
                />
                <View style={{ flex: 1 }}>
                  <Copy size={13} bold>
                    {label}
                  </Copy>
                </View>
                {arranging && (
                  <>
                    <RailButton
                      icon={{
                        ios: "chevron.up",
                        android: "expand_less",
                        web: "expand_less",
                      }}
                      label="上移"
                      disabled={index === 0}
                      onPress={() => update(moveSidePanel(layout, id, -1))}
                    />
                    <RailButton
                      icon={{
                        ios: "chevron.down",
                        android: "expand_more",
                        web: "expand_more",
                      }}
                      label="下移"
                      disabled={index === layout.open.length - 1}
                      onPress={() => update(moveSidePanel(layout, id, 1))}
                    />
                  </>
                )}
                <RailButton
                  icon={{ ios: "xmark", android: "close", web: "close" }}
                  label="关闭面板"
                  onPress={() => update(toggleSidePanel(layout, id))}
                />
              </View>
              {id === "ai" ? (
                <View
                  style={{ display: expanded ? "flex" : "none", padding: 12 }}
                >
                  {panels.ai}
                </View>
              ) : expanded ? (
                <View style={{ padding: 12 }}>{panels[id]}</View>
              ) : null}
            </View>
          );
        })}
      </ScrollView>
      <View
        style={{
          width: 43,
          alignItems: "center",
          gap: 4,
          paddingTop: 8,
          borderLeftWidth: open ? 1 : 0,
          borderColor: t.border,
        }}
      >
        {PANELS.map(({ id, label, icon }) => (
          <RailButton
            key={id}
            icon={icon}
            label={label}
            selected={layout.open.includes(id)}
            onPress={() => update(toggleSidePanel(layout, id))}
          />
        ))}
        {open && (
          <RailButton
            icon={{
              ios: "line.3.horizontal",
              android: "reorder",
              web: "reorder",
            }}
            label="排列面板"
            selected={arranging}
            onPress={() => setArranging(!arranging)}
          />
        )}
      </View>
    </View>
  );
}

function RailButton({
  icon,
  label,
  onPress,
  selected,
  disabled,
}: {
  icon: SymbolViewProps["name"];
  label: string;
  onPress: () => void;
  selected?: boolean;
  disabled?: boolean;
}) {
  const t = useTheme();
  const text = useText();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={text(label)}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 34,
        height: 34,
        borderRadius: 17,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: selected ? t.tint : pressed ? t.wash : "transparent",
        opacity: disabled ? 0.4 : 1,
      })}
    >
      <SymbolView
        name={icon}
        size={14}
        tintColor={selected ? t.text : t.secondary}
      />
    </Pressable>
  );
}

const QUOTE_PAGE = 12;

function ChartWatchlist({
  symbol,
  onSelectSymbol,
}: {
  symbol: string;
  onSelectSymbol: (symbol: string) => void;
}) {
  const t = useTheme();
  const text = useText();
  const { locale } = usePreferences();
  const user = useAuth().session?.user.id;
  const list = useWatchlist();
  const [visible, setVisible] = useState(QUOTE_PAGE);
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  const [sort, setSort] = useState<{
    key: "ticker" | "price" | "change";
    direction: -1 | 1;
  }>();
  const held = useResource(
    `chart-held:${user}`,
    async (signal) => {
      if (!user) return [];
      const data = await holdings(user, signal);
      const symbols = data.accounts
        .flatMap((account) => account.portfolio_positions ?? [])
        .filter(
          (position) =>
            position.position_type !== "option" && position.units !== 0,
        )
        .map((position) => position.symbol.trim().toUpperCase())
        .filter(isSymbol);
      return [...new Set(symbols)];
    },
    20_000,
    { cache: true },
  );
  const watchSymbols = list.symbols.slice().reverse().slice(0, visible);
  const heldSymbols = held.data ?? [];
  const symbols = [...new Set([symbol, ...watchSymbols, ...heldSymbols])];
  const prices = useResource(
    `chart-watchlist:${user}:${[...symbols].sort().join(",")}`,
    async (signal) => {
      const quotes = new Map<string, Awaited<ReturnType<typeof quote>>>();
      for (
        let offset = 0;
        offset < symbols.length && !signal.aborted;
        offset += QUOTE_PAGE
      ) {
        const batch = await Promise.allSettled(
          symbols
            .slice(offset, offset + QUOTE_PAGE)
            .map((ticker) => quote(ticker, signal)),
        );
        for (const result of batch)
          if (result.status === "fulfilled")
            quotes.set(result.value.symbol, result.value);
      }
      if (symbols.length && !quotes.size) throw new Error("暂时无法加载行情。");
      return quotes;
    },
    20_000,
  );
  useMarketPolling(prices.refresh, 30_000, !prices.loading);
  const { sectors } = useStockSectors(watchSymbols, list.ready);
  const groups = groupBySector(watchSymbols, sectors);
  if (heldSymbols.length) groups.unshift(["holdings", heldSymbols]);
  const chosen = latestQuote(prices.data?.get(symbol));
  const cols = [
    { key: "ticker", label: "代码", flex: 1 },
    { key: "price", label: "最新价", flex: 0.65 },
    { key: "change", label: "涨跌幅", flex: 0.65 },
  ] as const;

  function sorted(tickers: string[]) {
    if (!sort) return tickers;
    const { key, direction } = sort;
    return tickers.slice().sort((a, b) => {
      if (key === "ticker") return direction * a.localeCompare(b);
      const select = (ticker: string) => {
        const value = latestQuote(prices.data?.get(ticker));
        return key === "price" ? value?.price : value?.changePercent;
      };
      const left = select(a);
      const right = select(b);
      if (left == null) return right == null ? 0 : 1;
      if (right == null) return -1;
      return direction * (left - right);
    });
  }

  return (
    <View style={{ gap: 7 }}>
      {!!list.error && <Failure message={list.error} retry={list.refresh} />}
      {!!held.error && <Failure message={held.error} retry={held.refresh} />}
      {!list.ready && !list.error && <RailLoading />}
      {list.ready && !watchSymbols.length && <Copy muted>还没有自选股</Copy>}
      {!!prices.error && (
        <Failure message={prices.error} retry={prices.refresh} />
      )}
      {!!groups.length && (
        <View style={{ flexDirection: "row", paddingHorizontal: 6 }}>
          {cols.map(({ key, label, flex }) => {
            const active = sort?.key === key;
            return (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() =>
                  setSort(
                    active
                      ? sort.direction === -1
                        ? { key, direction: 1 }
                        : undefined
                      : { key, direction: -1 },
                  )
                }
                style={{
                  flex,
                  minHeight: 28,
                  justifyContent: "center",
                  alignItems: key === "ticker" ? "flex-start" : "flex-end",
                }}
              >
                <Copy
                  size={11}
                  muted
                  localize={false}
                >{`${text(label)}${active ? (sort.direction === -1 ? " ↓" : " ↑") : ""}`}</Copy>
              </Pressable>
            );
          })}
        </View>
      )}
      {groups.map(([group, tickers]) => {
        const label =
          group === "holdings"
            ? text("我的持仓")
            : group === "pending"
              ? text("加载行业中")
              : sectorLabel(group)[locale];
        return (
          <View key={group} style={{ gap: 2 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: !folded[group] }}
              onPress={() => setFolded({ ...folded, [group]: !folded[group] })}
              style={{
                minHeight: 28,
                borderRadius: 8,
                paddingHorizontal: 6,
                alignItems: "center",
                flexDirection: "row",
                gap: 5,
                backgroundColor: t.tint,
              }}
            >
              <SymbolView
                name={folded[group] ? "chevron.right" : "chevron.down"}
                size={9}
                tintColor={t.secondary}
              />
              <Copy size={11} bold localize={false}>
                {label}
              </Copy>
            </Pressable>
            {!folded[group] &&
              sorted(tickers).map((ticker) => {
                const data = latestQuote(prices.data?.get(ticker));
                const change = data?.changePercent;
                const selected = ticker === symbol;
                return (
                  <Pressable
                    key={ticker}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => onSelectSymbol(ticker)}
                    style={({ pressed }) => ({
                      minHeight: 34,
                      paddingHorizontal: 6,
                      flexDirection: "row",
                      alignItems: "center",
                      borderRadius: 8,
                      backgroundColor: selected
                        ? t.tint
                        : pressed
                          ? t.wash
                          : "transparent",
                    })}
                  >
                    <View
                      style={{
                        flex: 1,
                        minWidth: 0,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 5,
                      }}
                    >
                      <CompanyLogo symbol={ticker} size={20} />
                      <Copy size={12} bold lines={1} localize={false}>
                        {ticker}
                      </Copy>
                    </View>
                    <View style={{ flex: 0.65, alignItems: "flex-end" }}>
                      <Copy size={12} localize={false}>
                        {number(data?.price)}
                      </Copy>
                    </View>
                    <View style={{ flex: 0.65, alignItems: "flex-end" }}>
                      <Copy
                        size={12}
                        localize={false}
                        color={
                          change == null
                            ? t.secondary
                            : change > 0
                              ? t.chartUp
                              : change < 0
                                ? t.chartDown
                                : t.secondary
                        }
                      >
                        {change == null ? "—" : signedPercent(change)}
                      </Copy>
                    </View>
                  </Pressable>
                );
              })}
          </View>
        );
      })}
      {visible < list.symbols.length && (
        <Button
          size="sm"
          onPress={() => setVisible((count) => count + QUOTE_PAGE)}
        >
          加载更多
        </Button>
      )}
      <View
        style={{
          borderTopWidth: 1,
          borderColor: t.border,
          gap: 5,
          paddingTop: 8,
          alignItems: "flex-start",
        }}
      >
        <Copy size={13} bold localize={false}>
          {symbol}
        </Copy>
        <Copy size={12} localize={false}>
          {`${number(chosen?.price)}${chosen?.changePercent != null ? ` · ${signedPercent(chosen.changePercent)}` : ""}`}
        </Copy>
        {chosen && (
          <Copy size={11} muted>
            {quoteSessionLabel(chosen)}
          </Copy>
        )}
        <Button
          size="sm"
          onPress={() =>
            router.push({ pathname: "/stock/[symbol]", params: { symbol } })
          }
        >
          股票详情
        </Button>
      </View>
    </View>
  );
}

function ChartNews({ symbol }: { symbol: string }) {
  const t = useTheme();
  const { locale } = usePreferences();
  const articles = useResource(`chart-news:${symbol}`, (signal) =>
    news(signal, symbol),
  );
  if (articles.error)
    return <Failure message={articles.error} retry={articles.refresh} />;
  if (!articles.data) return <RailLoading />;
  if (!articles.data.articles.length) return <Copy muted>暂无新闻。</Copy>;
  return (
    <View style={{ gap: 4 }}>
      {articles.data.articles.map((item, index) => {
        const href = safeExternal(item.link);
        const headline =
          locale === "zh" ? item.title_zh || item.title : item.title;
        return (
          <Pressable
            key={`${item.id ?? item.uuid ?? item.link}:${index}`}
            accessibilityRole={href ? "link" : undefined}
            disabled={!href}
            onPress={() => {
              if (href) void Linking.openURL(href).catch(() => {});
            }}
            style={({ pressed }) => ({
              padding: 8,
              gap: 4,
              borderRadius: 12,
              backgroundColor: pressed ? t.wash : "transparent",
            })}
          >
            <Copy size={13} bold localize={false}>
              {headline}
            </Copy>
            {!!item.publisher && (
              <Copy size={11} muted localize={false}>
                {item.publisher}
              </Copy>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

function RailLoading() {
  return (
    <LoadingStatus>
      <Skeleton height={40} />
    </LoadingStatus>
  );
}
