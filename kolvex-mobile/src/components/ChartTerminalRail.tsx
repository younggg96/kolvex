import { router } from "expo-router";
import { memo, useState, type ReactNode } from "react";
import { Linking, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { quote } from "../lib/api";
import {
  moveSidePanel,
  toggleSidePanel,
  toggleSidePanelCollapsed,
  type SidePanelId,
  type SidePanelLayout,
} from "../lib/chartSidePanels";
import { latestQuote, shortSessionLabels } from "../lib/chartQuote";
import { holdings, news } from "../lib/contentApi";
import { compactNumber } from "../lib/financialFormat";
import { signedPercent, withSign } from "../lib/format";
import { apiRequest } from "../lib/http";
import { useText } from "../lib/i18n";
import { safeExternal } from "../lib/links";
import { isSymbol, type Quote } from "../lib/models";
import { earningsRows, finite, type EarningsData } from "../lib/stockResearch";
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
import { Popover } from "./DesktopControls";
import { LineIcon, type LineIconName } from "./LineIcon";
import { PriceFlash } from "./PriceFlash";
import { Copy, Failure, LoadingStatus, Skeleton } from "./UI";

const PANELS: {
  id: SidePanelId;
  label: string;
  icon: LineIconName;
}[] = [
  { id: "watchlist", label: "自选", icon: "list" },
  { id: "ai", label: "AI 分析", icon: "sparkles" },
  { id: "news", label: "新闻", icon: "newspaper" },
  { id: "earnings", label: "财报", icon: "calendar" },
];
/** The Web's `min-h-[14rem]`: below it the column scrolls instead of squeezing a panel. */
const PANEL_MIN_HEIGHT = 224;
const PANEL_HEADER_HEIGHT = 36;
/** Earnings is as tall as its table, up to this; the others share what is left. */
const EARNINGS_MAX_HEIGHT = 340;

/**
 * The Web's AdvancedSidePanels.tsx: a stack of flat panels beside the chart, each scrolling
 * on its own, plus the icon rail that shows, hides and orders them.
 */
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
  const insets = useSafeAreaInsets();
  // Once shown, the AI panel stays mounted so a running analysis keeps its state.
  const [keepAi, setKeepAi] = useState(false);
  const [height, setHeight] = useState(0);
  const open = layout.open.length > 0;
  const needed = layout.open.reduce(
    (sum, id) =>
      sum +
      (layout.collapsed.includes(id)
        ? PANEL_HEADER_HEIGHT
        : id === "earnings"
          ? EARNINGS_MAX_HEIGHT
          : PANEL_MIN_HEIGHT),
    0,
  );
  const aiVisible =
    layout.open.includes("ai") && !layout.collapsed.includes("ai");

  function update(next: SidePanelLayout) {
    setKeepAi(keepAi || aiVisible);
    onChange(next);
  }

  return (
    <View
      style={{
        width,
        minWidth: 0,
        flexDirection: "row",
        // Out of full screen a Mac window's title bar covers the top and takes its clicks.
        paddingTop: insets.top,
      }}
    >
      <ScrollView
        style={{
          flex: 1,
          display: open ? "flex" : "none",
          borderLeftWidth: 1,
          borderColor: t.border,
        }}
        keyboardShouldPersistTaps="handled"
        onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
        // A definite height, or the first long list would take the whole column.
        contentContainerStyle={{ height: Math.max(height, needed) }}
      >
        {(keepAi && !layout.open.includes("ai")
          ? [...layout.open, "ai" as const]
          : layout.open
        ).map((id, index) => {
          const visible = index < layout.open.length;
          const expanded = !layout.collapsed.includes(id);
          return (
            <SidePanel
              key={id}
              title={PANELS.find((item) => item.id === id)!.label}
              visible={visible}
              expanded={expanded}
              grow={id !== "earnings"}
              last={index === layout.open.length - 1}
              action={
                id === "watchlist" ? <WatchButton symbol={symbol} /> : null
              }
              onToggle={() => update(toggleSidePanelCollapsed(layout, id))}
              onClose={() => update(toggleSidePanel(layout, id))}
            >
              {id === "watchlist" ? (
                expanded && (
                  <ChartWatchlist
                    symbol={symbol}
                    onSelectSymbol={onSelectSymbol}
                  />
                )
              ) : (
                <ScrollView
                  nestedScrollEnabled
                  style={
                    id === "earnings"
                      ? { flexGrow: 0, flexShrink: 1 }
                      : { flex: 1 }
                  }
                  contentContainerStyle={{
                    paddingHorizontal: 12,
                    paddingBottom: 8,
                  }}
                >
                  {id === "ai"
                    ? ai
                    : expanded &&
                      (id === "news" ? (
                        <ChartNews symbol={symbol} />
                      ) : (
                        <ChartEarnings symbol={symbol} />
                      ))}
                </ScrollView>
              )}
            </SidePanel>
          );
        })}
      </ScrollView>
      <View
        style={{
          width: 44,
          alignItems: "center",
          gap: 4,
          paddingTop: 8,
          borderLeftWidth: 1,
          borderColor: t.border,
        }}
      >
        {PANELS.map(({ id, label, icon }) => {
          const selected = layout.open.includes(id);
          return (
            <View key={id}>
              <RailButton
                icon={icon}
                label={label}
                size={36}
                selected={selected}
                onPress={() => update(toggleSidePanel(layout, id))}
              />
              {selected && (
                <View
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    right: -4,
                    top: 6,
                    width: 2,
                    height: 24,
                    borderRadius: 1,
                    backgroundColor: t.primary,
                  }}
                />
              )}
            </View>
          );
        })}
        <View
          style={{
            width: 24,
            height: 1,
            marginVertical: 4,
            backgroundColor: t.border,
          }}
        />
        <Popover
          side="left"
          width={240}
          trigger={(show) => (
            <RailButton
              icon="panels"
              label="排列面板"
              size={36}
              onPress={show}
            />
          )}
        >
          {() => <ArrangeMenu layout={layout} onChange={update} />}
        </Popover>
      </View>
    </View>
  );
}

function ArrangeMenu({
  layout,
  onChange,
}: {
  layout: SidePanelLayout;
  onChange: (layout: SidePanelLayout) => void;
}) {
  const t = useTheme();
  return (
    <View>
      {PANELS.map(({ id, label }) => {
        const index = layout.open.indexOf(id);
        const shown = index >= 0;
        return (
          <View key={id} style={{ flexDirection: "row", alignItems: "center" }}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: shown }}
              onPress={() => onChange(toggleSidePanel(layout, id))}
              style={({ pressed }) => ({
                flex: 1,
                minHeight: 36,
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                paddingHorizontal: 8,
                borderRadius: 8,
                backgroundColor: pressed ? t.wash : "transparent",
              })}
            >
              <View
                style={{
                  width: 16,
                  height: 16,
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: 4,
                  borderWidth: 1,
                  borderColor: shown ? t.brand : t.border,
                  backgroundColor: shown ? t.brand : "transparent",
                }}
              >
                {shown && <LineIcon name="check" size={12} color={t.onBrand} />}
              </View>
              <Copy size={14}>{label}</Copy>
            </Pressable>
            {shown && (
              <>
                <RailButton
                  icon="arrowUp"
                  label="上移"
                  disabled={index === 0}
                  onPress={() => onChange(moveSidePanel(layout, id, -1))}
                />
                <RailButton
                  icon="arrowDown"
                  label="下移"
                  disabled={index === layout.open.length - 1}
                  onPress={() => onChange(moveSidePanel(layout, id, 1))}
                />
              </>
            )}
          </View>
        );
      })}
    </View>
  );
}

function SidePanel({
  title,
  visible,
  expanded,
  grow,
  last,
  action,
  onToggle,
  onClose,
  children,
}: {
  title: string;
  visible: boolean;
  expanded: boolean;
  /** Shares the column's height; the others take what their content needs. */
  grow: boolean;
  last: boolean;
  action: ReactNode;
  onToggle: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const t = useTheme();
  return (
    <View
      style={{
        display: visible ? "flex" : "none",
        minHeight: expanded ? PANEL_MIN_HEIGHT : undefined,
        maxHeight: expanded && !grow ? EARNINGS_MAX_HEIGHT : undefined,
        // A zero basis, so a long list scrolls inside its panel instead of growing it.
        ...(expanded && grow
          ? { flexGrow: 1, flexShrink: 0, flexBasis: 0 }
          : { flexShrink: 0 }),
        borderBottomWidth: last ? 0 : 1,
        borderColor: t.border,
      }}
    >
      <View
        style={{
          height: PANEL_HEADER_HEIGHT,
          flexDirection: "row",
          alignItems: "center",
          paddingHorizontal: 6,
          gap: 2,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          onPress={onToggle}
          style={({ pressed }) => ({
            flex: 1,
            height: 28,
            flexDirection: "row",
            alignItems: "center",
            gap: 5,
            paddingHorizontal: 4,
            borderRadius: 6,
            backgroundColor: pressed ? t.wash : "transparent",
          })}
        >
          <LineIcon
            name={expanded ? "chevronDown" : "chevronRight"}
            size={14}
            color={t.secondary}
          />
          <Copy size={13} bold>
            {title}
          </Copy>
        </Pressable>
        {action}
        <RailButton icon="close" label="关闭面板" onPress={onClose} />
      </View>
      <View
        style={{
          display: expanded ? "flex" : "none",
          ...(grow
            ? { flexGrow: 1, flexShrink: 1, flexBasis: 0 }
            : { flexShrink: 1 }),
        }}
      >
        {children}
      </View>
    </View>
  );
}

// The chart beside the rail re-renders with every hovered bar; the panels must not.
const WatchButton = memo(function WatchButton({ symbol }: { symbol: string }) {
  const list = useWatchlist();
  const saved = list.symbols.includes(symbol);
  return (
    <RailButton
      icon={saved ? "starFilled" : "star"}
      label={saved ? `将 ${symbol} 移出自选股` : `将 ${symbol} 加入自选股`}
      strong={saved}
      disabled={!list.ready || list.pending}
      onPress={() => list.toggle(symbol)}
    />
  );
});

/** The Web's `bg-primary/10` behind a selected icon or row. */
const selectedFill = (primary: string) => `${primary}1A`;

function RailButton({
  icon,
  label,
  onPress,
  size = 28,
  selected,
  strong,
  disabled,
}: {
  icon: LineIconName;
  label: string;
  onPress: () => void;
  size?: number;
  selected?: boolean;
  /** Full-strength icon without the selected background. */
  strong?: boolean;
  disabled?: boolean;
}) {
  const t = useTheme();
  const text = useText();
  const [hover, setHover] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={text(label)}
      accessibilityState={{ selected: selected || strong, disabled }}
      disabled={disabled}
      onPress={onPress}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: 6,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: selected
          ? selectedFill(t.primary)
          : pressed
            ? t.wash
            : hover
              ? t.field
              : "transparent",
        opacity: disabled ? 0.4 : 1,
      })}
    >
      <LineIcon
        name={icon}
        size={size > 30 ? 18 : 14}
        color={selected ? t.primary : strong || hover ? t.text : t.secondary}
      />
    </Pressable>
  );
}

const QUOTE_BATCH = 12;
/** Wide enough for the Web's fourth column, the absolute change. */
const CHANGE_MIN_WIDTH = 300;
type SortKey = "ticker" | "price" | "change" | "percent";
type Sort = { key: SortKey; direction: 1 | -1 };

/** A column cycles: descending, ascending, then list order (symbols start ascending). */
function nextSort(sort: Sort | undefined, key: SortKey): Sort | undefined {
  const first = key === "ticker" ? 1 : -1;
  if (sort?.key !== key) return { key, direction: first };
  return sort.direction === first
    ? { key, direction: first === 1 ? -1 : 1 }
    : undefined;
}

const signedPrice = (value: number | null | undefined) =>
  typeof value === "number" && Number.isFinite(value)
    ? withSign(value, (magnitude) => magnitude.toFixed(2), { digits: 2 })
    : "—";
/** Hermes has no compact Intl notation, so the units are written here. */
const shortNumber = (value: number | null | undefined) =>
  typeof value === "number" && Number.isFinite(value)
    ? compactNumber(value, "en")
    : "—";

function useTone() {
  const t = useTheme();
  return (value: number | null | undefined) =>
    !value || !Number.isFinite(value)
      ? t.secondary
      : value > 0
        ? t.chartUp
        : t.chartDown;
}

const ChartWatchlist = memo(function ChartWatchlist({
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
  const [width, setWidth] = useState(0);
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  const [sort, setSort] = useState<Sort>();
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
  const watchSymbols = list.symbols.slice().reverse();
  const heldSymbols = held.data ?? [];
  const symbols = [...new Set([...heldSymbols, ...watchSymbols])];
  const prices = useResource(
    `chart-watchlist:${user}:${[...symbols].sort().join(",")}`,
    async (signal) => {
      const quotes = new Map<string, Quote>();
      for (
        let offset = 0;
        offset < symbols.length && !signal.aborted;
        offset += QUOTE_BATCH
      ) {
        const batch = await Promise.allSettled(
          symbols
            .slice(offset, offset + QUOTE_BATCH)
            .map((ticker) => quote(ticker, signal)),
        );
        for (const result of batch)
          if (result.status === "fulfilled")
            quotes.set(result.value.symbol, result.value);
      }
      if (symbols.length && !quotes.size) throw new Error("暂时无法加载行情。");
      return quotes;
    },
    60_000,
    { cache: true },
  );
  useMarketPolling(prices.refresh, 30_000, !prices.loading);
  const { sectors } = useStockSectors(watchSymbols, list.ready);

  function sorted(tickers: string[]) {
    if (!sort) return tickers;
    const { key, direction } = sort;
    return tickers.slice().sort((a, b) => {
      if (key === "ticker") return direction * a.localeCompare(b);
      const select = (ticker: string) => {
        const value = latestQuote(prices.data?.get(ticker));
        return key === "price"
          ? value?.price
          : key === "change"
            ? value?.change
            : value?.changePercent;
      };
      const left = select(a);
      const right = select(b);
      // Missing quotes sink to the bottom instead of pretending to be zero.
      if (left == null) return right == null ? 0 : 1;
      if (right == null) return -1;
      return direction * (left - right);
    });
  }
  const groups = groupBySector(watchSymbols, sectors);
  if (heldSymbols.length) groups.unshift(["@holdings", heldSymbols]);
  const showChange = width >= CHANGE_MIN_WIDTH;
  const columns = [
    { key: "ticker", label: "代码", width: undefined },
    { key: "price", label: "最新价", width: 68 },
    ...(showChange
      ? [{ key: "change", label: "涨跌", width: 58 } as const]
      : []),
    { key: "percent", label: "涨跌幅", width: 66 },
  ] as const;

  return (
    <View
      style={{ flex: 1 }}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      {!!groups.length && (
        <View
          style={{
            flexDirection: "row",
            gap: 8,
            paddingHorizontal: 12,
            borderBottomWidth: 1,
            borderColor: t.border,
          }}
        >
          {columns.map((column) => {
            const active = sort?.key === column.key;
            return (
              <Pressable
                key={column.key}
                accessibilityRole="button"
                accessibilityLabel={text(`按${text(column.label)}排序`)}
                accessibilityState={{ selected: active }}
                onPress={() => setSort(nextSort(sort, column.key))}
                style={{
                  ...(column.width ? { width: column.width } : { flex: 1 }),
                  minHeight: 32,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 2,
                  justifyContent:
                    column.key === "ticker" ? "flex-start" : "flex-end",
                }}
              >
                <Copy size={11} muted={!active} lines={1}>
                  {column.label}
                </Copy>
                {active && (
                  <LineIcon
                    name={sort.direction === 1 ? "arrowUp" : "arrowDown"}
                    size={12}
                    color={t.text}
                  />
                )}
              </Pressable>
            );
          })}
        </View>
      )}
      <ScrollView
        nestedScrollEnabled
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingVertical: 4 }}
      >
        {!!list.error && (
          <View style={{ padding: 12 }}>
            <Failure message={list.error} retry={list.refresh} />
          </View>
        )}
        {!!held.error && (
          <View style={{ padding: 12 }}>
            <Failure message={held.error} retry={held.refresh} />
          </View>
        )}
        {!list.ready && !list.error && <RailLoading />}
        {list.ready && !groups.length && !held.loading && (
          <View style={{ padding: 20, alignItems: "center" }}>
            <Copy size={13} muted>
              还没有自选股
            </Copy>
          </View>
        )}
        {groups.map(([group, tickers]) => (
          <View key={group}>
            {group !== "pending" && (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: !folded[group] }}
                onPress={() =>
                  setFolded({ ...folded, [group]: !folded[group] })
                }
                style={({ pressed }) => ({
                  minHeight: 32,
                  paddingLeft: 10,
                  paddingRight: 12,
                  alignItems: "center",
                  flexDirection: "row",
                  gap: 6,
                  backgroundColor: pressed ? t.wash : "transparent",
                })}
              >
                <LineIcon
                  name={folded[group] ? "chevronRight" : "chevronDown"}
                  size={14}
                  color={t.secondary}
                />
                <View style={{ flex: 1 }}>
                  <Copy size={11} bold muted localize={false}>
                    {group === "@holdings"
                      ? text("我的持仓")
                      : sectorLabel(group)[locale]}
                  </Copy>
                </View>
                <Copy size={11} muted localize={false}>
                  {tickers.length}
                </Copy>
              </Pressable>
            )}
            {!folded[group] &&
              sorted(tickers).map((ticker) => (
                <WatchlistRow
                  key={ticker}
                  symbol={ticker}
                  quote={prices.data?.get(ticker)}
                  active={ticker === symbol}
                  showChange={showChange}
                  onPress={() => onSelectSymbol(ticker)}
                />
              ))}
          </View>
        ))}
        {!!prices.error && (
          <View style={{ padding: 12 }}>
            <Failure message={prices.error} retry={prices.refresh} />
          </View>
        )}
        {!prices.error &&
          !!prices.data &&
          symbols.some((ticker) => !prices.data!.has(ticker)) && (
            <View style={{ paddingHorizontal: 12, paddingTop: 8 }}>
              <Copy size={12} muted>
                部分报价暂不可用。
              </Copy>
            </View>
          )}
      </ScrollView>
      <SymbolDetails symbol={symbol} />
    </View>
  );
});

function WatchlistRow({
  symbol,
  quote: data,
  active,
  showChange,
  onPress,
}: {
  symbol: string;
  quote: Quote | undefined;
  active: boolean;
  showChange: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  const text = useText();
  const tone = useTone();
  const [hover, setHover] = useState(false);
  const live = latestQuote(data);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={text(`在图表中查看 ${symbol}`)}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      style={({ pressed }) => ({
        height: 32,
        paddingHorizontal: 12,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        backgroundColor: active
          ? selectedFill(t.primary)
          : pressed
            ? t.wash
            : hover
              ? t.field
              : "transparent",
      })}
    >
      {active && (
        <View
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            bottom: 0,
            width: 2,
            backgroundColor: t.primary,
          }}
        />
      )}
      <View
        style={{
          flex: 1,
          minWidth: 0,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
        }}
      >
        <CompanyLogo symbol={symbol} size={20} />
        <Copy size={13} bold lines={1} localize={false}>
          {symbol}
        </Copy>
        {live && live.session !== "regular" && (
          <View
            style={{
              flexShrink: 1,
              paddingHorizontal: 4,
              borderRadius: 3,
              backgroundColor: t.wash,
            }}
          >
            <Copy size={9} muted lines={1}>
              {shortSessionLabels[live.session]}
            </Copy>
          </View>
        )}
      </View>
      <Cell width={68}>
        <PriceFlash value={live?.price} identity={symbol}>
          <Copy size={13} lines={1} localize={false}>
            {live ? live.price.toFixed(2) : "—"}
          </Copy>
        </PriceFlash>
      </Cell>
      {showChange && (
        <Cell width={58}>
          <PriceFlash value={live?.price} identity={symbol}>
            <Copy
              size={13}
              lines={1}
              localize={false}
              color={tone(live?.change)}
            >
              {signedPrice(live?.change)}
            </Copy>
          </PriceFlash>
        </Cell>
      )}
      <Cell width={66}>
        <PriceFlash value={live?.price} identity={symbol}>
          <Copy
            size={13}
            lines={1}
            localize={false}
            color={tone(live?.changePercent)}
          >
            {signedPercent(live?.changePercent)}
          </Copy>
        </PriceFlash>
      </Cell>
    </Pressable>
  );
}

function Cell({ width, children }: { width: number; children: ReactNode }) {
  return <View style={{ width, alignItems: "flex-end" }}>{children}</View>;
}

/** The charted symbol's price and day statistics, pinned under the list. */
function SymbolDetails({ symbol }: { symbol: string }) {
  const t = useTheme();
  const text = useText();
  const tone = useTone();
  // Its own request: the list can hold dozens of symbols, and this price should not wait.
  const details = useResource(`chart-details:${symbol}`, (signal) =>
    quote(symbol, signal),
  );
  useMarketPolling(details.refresh, 15_000);
  const data = details.data;
  const live = latestQuote(data);
  const money = (value: number | null | undefined) =>
    typeof value === "number" && Number.isFinite(value)
      ? `$${value.toFixed(2)}`
      : "—";
  const stats = [
    ["开盘", money(data?.open)],
    ["昨收", money(data?.previous_close)],
    ["最高", money(data?.day_high)],
    ["最低", money(data?.day_low)],
    ["成交量", shortNumber(data?.volume)],
    ["市值", data?.market_cap ? `$${shortNumber(data.market_cap)}` : "—"],
  ];
  return (
    <View
      style={{
        borderTopWidth: 1,
        borderColor: t.border,
        paddingHorizontal: 12,
        paddingTop: 8,
        paddingBottom: 12,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <CompanyLogo symbol={symbol} size={20} />
        <Copy size={14} bold localize={false}>
          {symbol}
        </Copy>
        <View style={{ flex: 1, minWidth: 0 }}>
          {!!data?.name && (
            <Copy size={12} muted lines={1} localize={false}>
              {data.name}
            </Copy>
          )}
        </View>
        <RailButton
          icon="external"
          label={`打开 ${symbol} 行情页`}
          onPress={() =>
            router.push({ pathname: "/stock/[symbol]", params: { symbol } })
          }
        />
      </View>
      {details.error && !data ? (
        <Failure message={details.error} retry={details.refresh} />
      ) : (
        <>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "baseline",
              columnGap: 8,
            }}
          >
            <PriceFlash value={live?.price} identity={symbol}>
              <Copy size={24} bold localize={false}>
                {live ? live.price.toFixed(2) : "—"}
              </Copy>
            </PriceFlash>
            <Copy size={11} muted localize={false}>
              {data?.currency || "USD"}
            </Copy>
            <PriceFlash value={live?.price} identity={symbol}>
              <Copy size={14} bold localize={false} color={tone(live?.change)}>
                {`${signedPrice(live?.change)}${live?.changePercent == null ? "" : ` (${signedPercent(live.changePercent)})`}`}
              </Copy>
            </PriceFlash>
            {live && (
              <Copy size={11} muted>
                {shortSessionLabels[live.session]}
              </Copy>
            )}
          </View>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              marginTop: 6,
              marginHorizontal: -8,
            }}
          >
            {stats.map(([label, value]) => (
              <View
                key={label}
                style={{
                  width: "50%",
                  paddingHorizontal: 8,
                  minHeight: 20,
                  flexDirection: "row",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <Copy size={12} muted localize={false}>
                  {text(label)}
                </Copy>
                <Copy size={12} localize={false}>
                  {value}
                </Copy>
              </View>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

const ChartNews = memo(function ChartNews({ symbol }: { symbol: string }) {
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
    <View>
      {articles.data.articles.slice(0, 20).map((item, index) => {
        const href = safeExternal(item.link);
        const headline =
          locale === "zh" ? item.title_zh || item.title : item.title;
        const published = item.publish_time
          ? new Date(item.publish_time * 1000).toLocaleString(
              locale === "zh" ? "zh-CN" : "en-US",
              {
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              },
            )
          : "";
        return (
          <Pressable
            key={`${item.id ?? item.uuid ?? item.link}:${index}`}
            accessibilityRole={href ? "link" : undefined}
            disabled={!href}
            onPress={() => {
              if (href) void Linking.openURL(href).catch(() => {});
            }}
            style={({ pressed }) => ({
              paddingVertical: 8,
              gap: 2,
              borderTopWidth: index ? 1 : 0,
              borderColor: t.border,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Copy size={12} muted lines={1} localize={false}>
              {[item.publisher, published].filter(Boolean).join(" · ")}
            </Copy>
            <Copy size={14} bold lines={3} localize={false}>
              {headline}
            </Copy>
          </Pressable>
        );
      })}
    </View>
  );
});

/** The next report and the last eight, as the Web's compact EPS table. */
const ChartEarnings = memo(function ChartEarnings({
  symbol,
}: {
  symbol: string;
}) {
  const t = useTheme();
  const text = useText();
  const tone = useTone();
  const { locale } = usePreferences();
  const resource = useResource(`chart-earnings:${symbol}`, (signal) =>
    apiRequest<EarningsData>(`/market/earnings/${encodeURIComponent(symbol)}`, {
      signal,
    }),
  );
  const [now] = useState(Date.now);
  if (resource.error && !resource.data)
    return <Failure message={resource.error} retry={resource.refresh} />;
  if (!resource.data) return <RailLoading />;
  const rows = earningsRows(resource.data);
  // The source's own date for the next report, never a guess.
  const upcoming = rows.find(
    (row) => Date.parse(row.period) > now && !finite(row.actual),
  );
  const reported = rows
    .filter((row) => finite(row.actual))
    .reverse()
    .slice(0, 8);
  if (!upcoming && !reported.length)
    return (
      <Copy size={13} muted>
        数据源暂无财报数据。
      </Copy>
    );
  const eps = (value: number | null) =>
    finite(value) ? value.toFixed(2) : "—";
  const date = (value: string) => {
    const [year, month, day] = value.slice(0, 10).split("-").map(Number);
    return new Date(year, month - 1, day).toLocaleDateString(
      locale === "zh" ? "zh-CN" : "en-US",
      { year: "numeric", month: "short", day: "numeric" },
    );
  };
  return (
    <View style={{ gap: 8 }}>
      {upcoming && (
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            justifyContent: "space-between",
            columnGap: 8,
          }}
        >
          <Copy size={13} muted>
            下次财报
          </Copy>
          <Copy size={13} bold localize={false}>
            {`${date(upcoming.period)}${finite(upcoming.estimate) ? `  ${text("预期 EPS")} ${eps(upcoming.estimate)}` : ""}`}
          </Copy>
        </View>
      )}
      {reported.length > 0 && (
        <View>
          <View style={{ flexDirection: "row", paddingBottom: 4 }}>
            <View style={{ flex: 1.5 }}>
              <Copy size={12} muted>
                日期
              </Copy>
            </View>
            {["预期", "实际", "超预期"].map((label) => (
              <View key={label} style={{ flex: 1, alignItems: "flex-end" }}>
                <Copy size={12} muted>
                  {label}
                </Copy>
              </View>
            ))}
          </View>
          {reported.map((row) => (
            <View
              key={row.period}
              style={{
                flexDirection: "row",
                paddingVertical: 6,
                borderTopWidth: 1,
                borderColor: t.border,
              }}
            >
              <View style={{ flex: 1.5 }}>
                <Copy size={13} lines={1} localize={false}>
                  {date(row.period)}
                </Copy>
              </View>
              <View style={{ flex: 1, alignItems: "flex-end" }}>
                <Copy size={13} muted localize={false}>
                  {eps(row.estimate)}
                </Copy>
              </View>
              <View style={{ flex: 1, alignItems: "flex-end" }}>
                <Copy size={13} bold localize={false}>
                  {eps(row.actual)}
                </Copy>
              </View>
              <View style={{ flex: 1, alignItems: "flex-end" }}>
                <Copy size={13} localize={false} color={tone(row.surprise)}>
                  {signedPercent(row.surprise)}
                </Copy>
              </View>
            </View>
          ))}
        </View>
      )}
      <Copy size={12} muted>
        EPS 来源：Yahoo Finance
      </Copy>
    </View>
  );
});

function RailLoading() {
  return (
    <LoadingStatus>
      <View style={{ padding: 12, gap: 10 }}>
        <Skeleton height={20} />
        <Skeleton height={20} />
        <Skeleton height={20} />
      </View>
    </LoadingStatus>
  );
}
