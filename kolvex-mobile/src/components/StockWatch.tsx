import { latestQuote, quoteSessionLabel } from "../lib/chartQuote";
import { useNow } from "../lib/useNow";
import { useMarketPolling } from "../lib/useMarketPolling";
// The Web's "Stock watch" panel (components/decision/StockObservationList.tsx) for the
// market-wide lists: today's movers, volume surges and the curated core list.
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { SymbolView } from "expo-symbols";
import { useDesktop } from "../lib/layout";
import { MARKET_RANGES } from "../lib/marketObservations";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import {
  CORE_STOCKS,
  STOCK_SECTORS,
  currentMarketDiscovery,
  fetchMarketDiscovery,
  type DiscoveryStock,
} from "../lib/marketDiscovery";
import { quote } from "../lib/api";
import { holdings } from "../lib/contentApi";
import { money } from "../lib/paperTrading";
import { portfolioEnabled } from "../lib/productFeatures";
import {
  BUZZ_SOURCES,
  buzzReason,
  buzzSymbols,
  loadBuzz,
  type BuzzData,
  type BuzzSource,
} from "../lib/creatorBuzz";
import { useText } from "../lib/i18n";
import {
  reconcileStockObservationRanking,
  type RankingSnapshot,
  type StockObservationRanking,
} from "../lib/stockDiscovery";
import { matchesStock, searchTerm } from "../lib/stockSearch";
import { useTheme } from "../lib/theme";
import { useResource } from "../lib/useResource";
import { useAuth } from "../state/Auth";
import { usePreferences } from "../state/Preferences";
import { useWatchlist } from "../state/Watchlist";
import { Filters } from "./Content";
import { CompanyLogo } from "./CompanyLogo";
import { ToolbarSearch } from "./DesktopControls";
import { OptionGroup, OptionSheet } from "./OptionSheet";
import { MiniTrend, type RangeKey } from "./MarketCards";
import { PriceFlash } from "./PriceFlash";
import { CardsSkeleton } from "./Skeletons";
import {
  Button,
  Copy,
  Empty,
  Failure,
  Glass,
  GlassIconButton,
  LoadingStatus,
  phone,
  styles,
} from "./UI";
import { signedPercent } from "../lib/format";

type Scope =
  "movers" | "active" | "creators" | "core" | "watchlist" | "holdings";
type Personal = "watchlist" | "holdings";
// The Web's stockSorts for the watchlist and holdings scopes: by the live quote, or list order.
const PERSONAL_SORTS: [string, string][] = [
  ["move", "报价波动"],
  ["gainers", "报价涨幅优先"],
  ["losers", "报价跌幅优先"],
  ["default", "名单顺序"],
];
const PAGE = 10;
const SORTS: Record<Scope, [string, string][]> = {
  movers: [
    ["move", "今日波动"],
    ["gainers", "涨幅优先"],
    ["losers", "跌幅优先"],
  ],
  active: [
    ["volume", "放量倍数"],
    ["move", "今日波动"],
    ["gainers", "涨幅优先"],
    ["losers", "跌幅优先"],
  ],
  creators: [
    ["heat", "近期讨论 · 7 天"],
    ["latest", "最新观点"],
  ],
  core: [["default", "名单顺序"]],
  watchlist: PERSONAL_SORTS,
  holdings: PERSONAL_SORTS,
};
const DESCRIPTIONS: Record<Scope, string> = {
  movers: "Yahoo 涨跌榜候选 · 按快照涨跌排序",
  active: "活跃股候选 · 成交量至少为3个月日均的1.5倍",
  creators:
    "YouTube 观点（7天）+ Reddit 提及（24小时）+ X 帖子（7天）· 按各来源名次综合排序",
  core: "精选观察名单 · 名单内排序",
  watchlist: "你保存的自选股，最新添加在前",
  holdings: "已连接的股票持仓",
};
const EMPTY: Record<Scope, string> = {
  movers: "来源榜单中暂时没有符合条件的异动股票。",
  active: "本交易日活跃候选中，暂无成交量达到全天日均1.5倍的股票，可稍后刷新。",
  creators: "近 7 天暂时没有博主观点更新。",
  core: "这个列表暂时没有股票。",
  watchlist: "还没有自选股，点任意股票旁的星标即可添加。",
  holdings: "这个列表暂时没有股票。",
};

const SCOPES = (
  [
    ["movers", "今日异动"],
    ["active", "放量活跃"],
    ["creators", "博主热议"],
    ["core", "常看美股"],
    ["watchlist", "自选股"],
    ["holdings", "我的持仓"],
  ] as [Scope, string][]
).filter(([key]) => key !== "holdings" || portfolioEnabled);

/** The range on show, for the desktop column header ("走势 · 1天"). */
const RangeContext = createContext<RangeKey>("1D");
/** The sheet's "search this list" text; every list filters its own candidates by it. */
const SearchContext = createContext("");
/** Symbols in the linked holdings, for the held mark; empty in the holdings list itself. */
const HeldContext = createContext<readonly string[]>([]);

const NO_MATCH = "没有符合条件的股票，试试其他关键词或重置筛选。";

/** The Web's applied / pending ranking, kept by StockWatch so its header can offer 更新排名. */
const RankingContext = createContext<{
  key: string;
  ranking: StockObservationRanking | null;
  setRanking: Dispatch<SetStateAction<StockObservationRanking | null>>;
}>({ key: "", ranking: null, setRanking: () => {} });

/**
 * The rows on show: the applied ranking, or `latest` until one is applied. A list passes null
 * while its data or quotes are still loading, so a half-loaded order is never applied.
 */
function useAppliedRanking(latest: RankingSnapshot | null) {
  const { key, ranking, setRanking } = useContext(RankingContext);
  useEffect(() => {
    if (latest)
      setRanking((previous) =>
        reconcileStockObservationRanking(previous, key, latest),
      );
  }, [key, latest, setRanking]);
  return ranking?.key === key ? ranking.applied : latest;
}

/** Refetch when the page is pulled to refresh, keeping the current rows on show meanwhile. */
function useRefreshOn(revision: number, refresh: () => void) {
  const seen = useRef(revision);
  useEffect(() => {
    if (seen.current === revision) return;
    seen.current = revision;
    refresh();
  }, [revision, refresh]);
}

/** The account's stock holdings, one request shared by the held marks and the holdings list. */
function useHeldTickers(revision: number) {
  const user = useAuth().session?.user.id;
  return useResource(
    `watch-holdings:${user ?? "-"}:${revision}`,
    async (signal) => {
      if (!portfolioEnabled || !user) return [];
      const data = await holdings(user, signal);
      // Options are contracts, not stocks to observe; the Web lists equity tickers only.
      return [
        ...new Set(
          data.accounts
            .flatMap((account) => account.portfolio_positions ?? [])
            .filter((position) => position.position_type !== "option")
            .map((position) => position.symbol.trim().toUpperCase()),
        ),
      ];
    },
    20_000,
  );
}

export function StockWatch({
  revision,
  range = "1D",
}: {
  revision: number;
  range?: RangeKey;
}) {
  const t = useTheme();
  const { locale } = usePreferences();
  const [scope, setScope] = useState<Scope>("movers");
  const [sort, setSort] = useState("move");
  const [sector, setSector] = useState("all");
  const [source, setSource] = useState<BuzzSource>("all");
  const [rows, setRows] = useState(PAGE);
  const [showNotes, setShowNotes] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const [search, setSearch] = useState("");
  const held = useHeldTickers(revision);
  const [ranking, setRanking] = useState<StockObservationRanking | null>(null);
  // The Web's rankingKey: another list, sort, source or search applies its order at once.
  const rankingKey = JSON.stringify([
    scope,
    sort,
    sector,
    source,
    searchTerm(search),
  ]);
  const pending = ranking?.key === rankingKey ? ranking.pending : null;
  const changeSearch = (next: string) => {
    setSearch(next);
    setRows(PAGE);
  };
  const changeScope = (next: string) => {
    setScope(next as Scope);
    setSort(SORTS[next as Scope][0][0]);
    setSector("all");
    setSource("all");
    changeSearch("");
  };
  // The list itself is chosen in the tab track; the badge marks only sheet changes.
  const filtered =
    sort !== SORTS[scope][0][0] ||
    sector !== "all" ||
    source !== "all" ||
    !!searchTerm(search);
  const description =
    scope === "creators" && sort === "latest"
      ? "按原文发布时间 · 包含历史观点"
      : scope === "creators" && source === "reddit"
        ? "Reddit 近 24 小时股票提及 · 来自 ApeWisdom"
        : scope === "creators" && source === "x"
          ? "已收录 X 博主帖子中的股票代码 · 近 7 天"
          : scope === "creators" && source === "youtube"
            ? "近 7 天发布的观点"
            : DESCRIPTIONS[scope];
  const desktop = useDesktop();
  return (
    <RangeContext.Provider value={range}>
      <View style={{ gap: 12 }}>
        <View style={[styles.row, desktop && { gap: 8, minHeight: 56 }]}>
          <View style={desktop && { flex: 1, minWidth: 88 }}>
            <Copy size={20} bold>
              股票观察
            </Copy>
          </View>
          {/* Wide windows: the Web centres the list tabs between the title and the buttons. */}
          {desktop && (
            <View style={{ flexShrink: 1 }}>
              <Filters values={SCOPES} value={scope} onChange={changeScope} />
            </View>
          )}
          <View
            style={[
              { flexDirection: "row", alignItems: "center", gap: 6 },
              desktop && { flex: 1, gap: 4, justifyContent: "flex-end" },
            ]}
          >
            {pending && (
              <GlassIconButton
                bare={desktop}
                icon="arrow.clockwise"
                label="更新排名"
                tint={desktop ? t.text : t.secondary}
                onPress={() =>
                  setRanking({
                    key: rankingKey,
                    applied: pending,
                    pending: null,
                  })
                }
              />
            )}
            <GlassIconButton
              bare={desktop}
              icon="info.circle"
              label="名单说明"
              selected={showNotes}
              tint={t.secondary}
              onPress={() => setShowNotes((v) => !v)}
            />
            <GlassIconButton
              bare={desktop}
              icon="magnifyingglass"
              label="打开搜索页"
              tint={desktop ? t.text : t.secondary}
              onPress={() => router.navigate("/search")}
            />
            <GlassIconButton
              icon="slider.horizontal.3"
              label="筛选股票"
              badge={filtered}
              onPress={() => setFiltering(true)}
            />
          </View>
        </View>
        {/* The Web's 股票列表 segmented control: one Liquid Glass track that scrolls sideways. */}
        {!desktop && (
          <Filters values={SCOPES} value={scope} onChange={changeScope} />
        )}
        {showNotes && (
          <View
            style={{
              gap: 6,
              padding: 12,
              borderRadius: phone(16),
              backgroundColor: t.wash,
            }}
          >
            <Copy size={12}>{description}</Copy>
            {scope !== "core" && (
              <Copy size={12} muted>
                报价原位更新。名单或顺序有变化时，点「更新排名」应用。
              </Copy>
            )}
            {(scope === "movers" || scope === "active") && (
              <Copy size={12} muted>
                来自 Yahoo Finance
                筛选候选，并非全市场完整排名。范围为美元美股，股价至少5美元、市值至少20亿美元、当日成交量至少2万股；每个来源榜单最多100只，页面可见时每分钟更新。右侧报价单独刷新。
              </Copy>
            )}
            {scope === "active" && (
              <Copy size={12} muted>
                放量倍数 = 当日累计成交量 /
                3个月全天日均成交量，不是与平常同一时刻比较；开盘初期可能暂无符合条件的股票。
              </Copy>
            )}
          </View>
        )}
        {!!searchTerm(search) && (
          <SearchChip value={search.trim()} onRemove={() => changeSearch("")} />
        )}
        <RankingContext.Provider
          value={{ key: rankingKey, ranking, setRanking }}
        >
          <SearchContext.Provider value={search}>
            <HeldContext.Provider
              value={scope === "holdings" ? [] : (held.data ?? [])}
            >
              {scope === "watchlist" || scope === "holdings" ? (
                <PersonalList
                  key={scope}
                  scope={scope}
                  held={held}
                  sort={sort}
                  rows={rows}
                  range={range}
                  revision={revision}
                  more={() => setRows((v) => v + PAGE)}
                />
              ) : scope === "creators" ? (
                <BuzzList
                  source={source}
                  sort={
                    sort === "latest" && source !== "reddit" ? "latest" : "heat"
                  }
                  rows={rows}
                  range={range}
                  revision={revision}
                  more={() => setRows((v) => v + PAGE)}
                />
              ) : scope === "core" ? (
                <CoreList
                  sector={sector}
                  rows={rows}
                  range={range}
                  revision={revision}
                  more={() => setRows((v) => v + PAGE)}
                />
              ) : (
                <DiscoveryList
                  scope={scope}
                  sort={sort}
                  rows={rows}
                  range={range}
                  revision={revision}
                  more={() => setRows((v) => v + PAGE)}
                />
              )}
            </HeldContext.Provider>
          </SearchContext.Provider>
        </RankingContext.Provider>
        <OptionSheet
          title="筛选股票"
          visible={filtering}
          onClose={() => setFiltering(false)}
          onReset={filtered ? () => changeScope(scope) : undefined}
        >
          <View style={{ gap: 8 }}>
            <Copy size={12} muted>
              搜索当前名单
            </Copy>
            <ToolbarSearch
              value={search}
              onChange={changeSearch}
              placeholder="股票代码或公司名称"
              maxLength={100}
            />
          </View>
          {scope === "core" && (
            <OptionGroup
              label="行业"
              options={STOCK_SECTORS.map(
                (item) =>
                  [item.key, locale === "en" ? item.en : item.zh] as const,
              )}
              value={sector}
              onChange={(value) => {
                setSector(value);
                setRows(PAGE);
              }}
            />
          )}
          {scope === "creators" && (
            <OptionGroup
              label="来源"
              options={BUZZ_SOURCES}
              value={source}
              onChange={(value) => {
                setSource(value as BuzzSource);
                // Reddit rankings carry no per-post dates, so there is no "latest" order for them.
                if (value === "reddit") setSort("heat");
                setRows(PAGE);
              }}
            />
          )}
          <OptionGroup
            label="排序"
            options={
              scope === "creators" && source === "reddit"
                ? SORTS.creators.slice(0, 1)
                : SORTS[scope]
            }
            value={sort}
            onChange={(value) => {
              setSort(value);
              setRows(PAGE);
            }}
          />
        </OptionSheet>
      </View>
    </RangeContext.Provider>
  );
}

/** The Web's active-filter pill: the search text, pressed to remove it. */
function SearchChip({
  value,
  onRemove,
}: {
  value: string;
  onRemove: () => void;
}) {
  const t = useTheme();
  const text = useText();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${text("清除")} ${value}`}
      onPress={onRemove}
      hitSlop={4}
      style={({ pressed }) => ({
        alignSelf: "flex-start",
        maxWidth: "100%",
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        minHeight: phone(36),
        paddingHorizontal: phone(14),
        borderRadius: 999,
        backgroundColor: t.wash,
        opacity: pressed ? 0.65 : 1,
      })}
    >
      <View style={{ flexShrink: 1 }}>
        <Copy size={13} lines={1} localize={false}>
          {value}
        </Copy>
      </View>
      <SymbolView
        name={{ ios: "xmark", android: "close", web: "close" }}
        size={phone(11)}
        tintColor={t.text}
      />
    </Pressable>
  );
}

/** Both languages live here: the shared copy already has "持有" as the verb "Hold". */
const heldLabel = (locale: string) => (locale === "en" ? "Held" : "持有");

/** The Web's HeldMark: a small outline pill beside the ticker. */
function HeldMark() {
  const t = useTheme();
  const { locale } = usePreferences();
  return (
    <View
      style={{
        paddingHorizontal: phone(6),
        paddingVertical: 1,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: t.border,
      }}
    >
      <Copy size={11} muted localize={false}>
        {heldLabel(locale)}
      </Copy>
    </View>
  );
}

/** The list surface: the Web's dark glass card (bg-card-glass, border-foreground/10). */
function ListCard({
  children,
  more,
}: {
  children: React.ReactNode;
  /** The "load more" button: inside the card on wide windows, below it on phones. */
  more?: React.ReactNode;
}) {
  const desktop = useDesktop();
  if (desktop)
    return (
      <Glass clear style={{ padding: 16 }}>
        <ColumnHeader />
        {children}
        {more}
      </Glass>
    );
  return (
    <View style={{ gap: 8 }}>
      <Glass clear style={{ paddingHorizontal: 12, paddingVertical: 4 }}>
        {children}
      </Glass>
      {more}
    </View>
  );
}

/** The Web's desktop table head: 股票 · 走势 · 价格 / 今日 · 自选. */
function ColumnHeader() {
  const t = useTheme();
  const { locale } = usePreferences();
  const range = useContext(RangeContext);
  const spec = MARKET_RANGES.find((item) => item.key === range);
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 16,
        paddingLeft: 8,
        paddingRight: 8,
        paddingTop: 8,
        paddingBottom: 12,
        marginBottom: 4,
        borderBottomWidth: 1,
        borderColor: t.border,
      }}
    >
      <View style={{ flex: 1 }}>
        <Copy size={12} muted>
          股票
        </Copy>
      </View>
      <View style={{ width: 100, alignItems: "center" }}>
        <Copy size={12} muted localize={false}>
          {`${locale === "en" ? "Trend" : "走势"} · ${
            spec ? (locale === "en" ? spec.en : spec.zh) : range
          }`}
        </Copy>
      </View>
      <View style={{ width: 100, alignItems: "flex-end" }}>
        <Copy size={12} muted>
          价格 / 今日
        </Copy>
      </View>
      <View style={{ width: 44, alignItems: "center" }}>
        <Copy size={12} muted>
          自选
        </Copy>
      </View>
    </View>
  );
}

/** The Web's desktop star column: a round outline button that adds or removes the symbol. */
function StarButton({ symbol }: { symbol: string }) {
  const t = useTheme();
  const list = useWatchlist();
  const on = list.symbols.includes(symbol);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={on ? `移除 ${symbol} 自选` : `加入 ${symbol} 自选`}
      accessibilityState={{ selected: on }}
      onPress={() => list.toggle(symbol)}
      style={({ pressed }) => ({
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 1,
        borderColor: t.rim,
        backgroundColor: pressed ? t.wash : "transparent",
      })}
    >
      <SymbolView
        name={{
          ios: on ? "star.fill" : "star",
          android: "star",
          web: "star",
        }}
        size={16}
        tintColor={t.text}
      />
    </Pressable>
  );
}

/** The Web's ListLoadMore: a centred pill under the card naming how many more load. */
function LoadMore({
  remaining,
  onPress,
}: {
  remaining: number;
  onPress: () => void;
}) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "center" }}>
      <Button
        size="sm"
        onPress={onPress}
      >{`再看 ${Math.min(PAGE, remaining)} 只股票`}</Button>
    </View>
  );
}

/** The Web's observation row: logo, ticker and tag, name, trend, price and change. */
function WatchRow({
  symbol,
  name,
  tag,
  reason,
  price,
  changePercent,
  range,
  revision,
  first,
}: {
  symbol: string;
  name?: string;
  /** The short number a phone row shows beside the ticker. */
  tag?: string | null;
  /** Why the stock is listed, in full, beside the name on wide windows. */
  reason?: string;
  price?: number | null;
  changePercent?: number | null;
  range: RangeKey;
  revision: number;
  first: boolean;
}) {
  const t = useTheme();
  const { locale } = usePreferences();
  const q = useResource(`watch-quote:${symbol}:${revision}`, (signal) =>
    quote(symbol, signal),
  );
  useMarketPolling(q.refresh, 15_000);
  const latest = latestQuote(q.data);
  const value = latest?.price ?? price ?? null;
  const move = latest?.changePercent ?? changePercent ?? null;
  const desktop = useDesktop();
  const [hover, setHover] = useState(false);
  const held = useContext(HeldContext).includes(symbol);
  const note = desktop ? reason : tag;
  const chip = !!note && (
    <View
      style={{
        paddingHorizontal: phone(6),
        paddingVertical: 1,
        borderRadius: 999,
        backgroundColor: t.wash,
        flexShrink: 1,
        maxWidth: desktop ? "60%" : undefined,
      }}
    >
      {/* `reason` already comes in the reader's language. */}
      <Copy size={11} muted lines={1} localize={!desktop}>
        {note}
      </Copy>
    </View>
  );
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: desktop ? 12 : 0,
        // Wide windows: the Web's rows have no rules between them, only a wash under the pointer.
        borderTopWidth: first || desktop ? 0 : 1,
        borderColor: t.border,
        borderRadius: desktop ? 16 : 0,
        paddingRight: desktop ? 8 : 0,
        backgroundColor: desktop && hover ? t.field : "transparent",
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[symbol, name, held && heldLabel(locale)]
          .filter(Boolean)
          .join(" ")}
        onPress={() => router.push(`/stock/${encodeURIComponent(symbol)}`)}
        onHoverIn={() => setHover(true)}
        onHoverOut={() => setHover(false)}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: desktop ? 16 : 10,
          minHeight: desktop ? 80 : 56,
          paddingVertical: 8,
          paddingLeft: desktop ? 8 : 0,
          flex: 1,
          minWidth: 0,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <CompanyLogo symbol={symbol} size={phone(32)} />
        <View
          style={{
            flex: 1,
            minWidth: 0,
            gap: desktop ? 4 : 1,
            marginLeft: desktop ? -4 : 0,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <Copy size={desktop ? 16 : 14} bold localize={false}>
              {symbol}
            </Copy>
            {held && <HeldMark />}
            {!desktop && chip}
          </View>
          {/* Wide windows: the Web's sub-line, the name with its tag beside it. */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <View style={{ flexShrink: 1 }}>
              <Copy size={desktop ? 12 : 11} muted lines={1} localize={false}>
                {name ?? q.data?.name ?? ""}
              </Copy>
            </View>
            {desktop && chip}
          </View>
        </View>
        <View style={{ width: desktop ? 100 : phone(60) }}>
          <MiniTrend
            symbol={symbol}
            range={range}
            revision={revision}
            latest={latest}
          />
        </View>
        <View
          style={{
            width: desktop ? 100 : phone(100),
            alignItems: "flex-end",
            gap: desktop ? 4 : 1,
          }}
        >
          {/* The live quote only: the list's own price is first data, not a tick. */}
          <PriceFlash value={latest?.price} identity={symbol}>
            <Copy size={16} localize={false}>
              {money(value)}
            </Copy>
          </PriceFlash>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              justifyContent: "flex-end",
              alignItems: "center",
              gap: 4,
            }}
          >
            <PriceFlash value={latest?.price} identity={symbol}>
              <Copy
                size={12}
                bold
                localize={false}
                color={!move ? t.secondary : move < 0 ? t.negative : t.accent}
              >
                {move == null ? "—" : signedPercent(move)}
              </Copy>
            </PriceFlash>
            {/* The Web's session tag: a small neutral badge beside the extended-hours move. */}
            {latest && latest.session !== "regular" && (
              <View
                style={{
                  paddingHorizontal: 4,
                  paddingVertical: 1,
                  borderRadius: 4,
                  backgroundColor: t.tint,
                }}
              >
                <Copy size={10} color={t.secondaryOnTint}>
                  {quoteSessionLabel(latest)}
                </Copy>
              </View>
            )}
          </View>
        </View>
      </Pressable>
      {desktop && (
        <View style={{ width: 44, alignItems: "center" }}>
          <StarButton symbol={symbol} />
        </View>
      )}
    </View>
  );
}

/** The Web's 自选股 / 我的持仓 scopes: the account's own symbols, sorted by the live quote. */
function PersonalList({
  scope,
  held,
  sort,
  rows,
  range,
  revision,
  more,
}: {
  scope: Personal;
  held: ReturnType<typeof useHeldTickers>;
  sort: string;
  rows: number;
  range: RangeKey;
  revision: number;
  more: () => void;
}) {
  const saved = useWatchlist();
  const text = useText();
  const search = useContext(SearchContext);
  // Newest saves first, the same order as the Watchlist page.
  const symbols =
    scope === "watchlist" ? [...saved.symbols].reverse() : (held.data ?? []);
  const byQuote = sort !== "default";
  // These lists hold tickers only, so a search needs the quotes for the company names too.
  const needsQuotes = byQuote || !!searchTerm(search);
  const quotes = useResource(
    `watch-personal-quotes:${scope}:${symbols.join(",")}:${needsQuotes}`,
    async (signal) => {
      const moves = new Map<string, number>();
      const names = new Map<string, string>();
      if (!needsQuotes || !symbols.length) return { moves, names };
      const settled = await Promise.allSettled(
        symbols.map((symbol) => quote(symbol, signal)),
      );
      settled.forEach((result, index) => {
        if (result.status !== "fulfilled") return;
        if (result.value.name) names.set(symbols[index], result.value.name);
        const move = latestQuote(result.value)?.changePercent;
        if (move != null) moves.set(symbols[index], move);
      });
      return { moves, names };
    },
    20_000,
  );
  useRefreshOn(revision, quotes.refresh);
  // The Web re-ranks from fresh quotes in the background; the rows wait for 更新排名.
  useMarketPolling(quotes.refresh, 60_000, needsQuotes);
  const moves = quotes.data?.moves;
  // Stocks without a quote keep their list position after the ranked ones.
  const sorted =
    !byQuote || !moves
      ? symbols
      : [...symbols].sort((a, b) => {
          const x = moves.get(a);
          const y = moves.get(b);
          if (x == null || y == null)
            return x == null ? (y == null ? 0 : 1) : -1;
          return sort === "gainers"
            ? y - x
            : sort === "losers"
              ? x - y
              : Math.abs(y) - Math.abs(x);
        });
  const ranked = sorted.filter((symbol) =>
    matchesStock(
      search,
      symbol,
      CORE_STOCKS.find((stock) => stock.symbol === symbol)?.name,
      quotes.data?.names.get(symbol),
    ),
  );
  const loading =
    (scope === "watchlist"
      ? !saved.ready && !saved.error
      : held.loading && !held.data) ||
    // No match yet, while the names are still on their way.
    (!!symbols.length && !ranked.length && quotes.loading);
  const shown =
    useAppliedRanking(
      loading || quotes.loading || !quotes.data ? null : { symbols: ranked },
    )?.symbols ?? ranked;
  if (loading)
    return (
      <ListCard>
        <LoadingStatus label="正在加载股票">
          <CardsSkeleton
            count={3}
            lines={[
              { size: 16, width: "30%" },
              { size: 12, width: "60%" },
            ]}
          />
        </LoadingStatus>
      </ListCard>
    );
  if (scope === "holdings" && held.error && !held.data)
    return <Failure message="持仓暂时无法加载。" retry={held.refresh} />;
  if (scope === "watchlist" && saved.error && !saved.symbols.length)
    return <Failure message="自选股暂时无法加载。" retry={saved.refresh} />;
  if (symbols.length && !shown.length)
    return <Empty title="暂无内容" message={NO_MATCH} />;
  if (!shown.length)
    return (
      <View style={{ gap: 8 }}>
        <Empty title="暂无内容" message={EMPTY[scope]} />
        <View style={{ flexDirection: "row", justifyContent: "center" }}>
          <Button
            onPress={() =>
              router.push(scope === "watchlist" ? "/watchlist" : "/portfolio")
            }
          >
            {scope === "watchlist" ? "打开自选股" : "连接账户"}
          </Button>
        </View>
      </View>
    );
  return (
    <View style={{ gap: 8 }}>
      <ListCard
        more={
          shown.length > rows && (
            <LoadMore remaining={shown.length - rows} onPress={more} />
          )
        }
      >
        {shown.slice(0, rows).map((symbol, index) => (
          <WatchRow
            key={symbol}
            symbol={symbol}
            reason={text(
              scope === "watchlist" ? "来自自选股" : "来自已连接持仓",
            )}
            range={range}
            revision={revision}
            first={index === 0}
          />
        ))}
      </ListCard>
    </View>
  );
}

function BuzzList({
  source,
  sort,
  rows,
  range,
  revision,
  more,
}: {
  source: BuzzSource;
  sort: "heat" | "latest";
  rows: number;
  range: RangeKey;
  revision: number;
  more: () => void;
}) {
  const { locale } = usePreferences();
  const search = useContext(SearchContext);
  const now = useNow();
  const resource = useResource("creator-buzz", loadBuzz, 45_000);
  useRefreshOn(revision, resource.refresh);
  const data = resource.data;
  const latest = data
    ? buzzSymbols(data, source, sort, now).filter((symbol) =>
        matchesStock(
          search,
          symbol,
          CORE_STOCKS.find((stock) => stock.symbol === symbol)?.name,
          data.youtube?.find((row) => row.ticker === symbol)?.company_name,
          data.reddit?.find((row) => row.ticker === symbol)?.name,
        ),
      )
    : [];
  const list =
    useAppliedRanking(data && !resource.loading ? { symbols: latest } : null)
      ?.symbols ?? latest;
  if (resource.loading && !data)
    return (
      <ListCard>
        <LoadingStatus label="正在加载股票">
          <CardsSkeleton
            count={4}
            lines={[
              { size: 16, width: "30%" },
              { size: 12, width: "60%" },
            ]}
          />
        </LoadingStatus>
      </ListCard>
    );
  if (!data)
    return <Failure message="博主线索暂不可用。" retry={resource.refresh} />;
  const missing =
    (source === "all" || source === "youtube") && !data.youtube
      ? true
      : (source === "all" || source === "reddit") && !data.reddit
        ? true
        : (source === "all" || source === "x") && !data.x;
  return (
    <View style={{ gap: 8 }}>
      {missing && (
        <Glass style={{ padding: 12, gap: 8 }}>
          <Copy size={12} muted>
            部分来源暂时不可用，当前只显示已取得的讨论。
          </Copy>
          <Button onPress={resource.refresh} disabled={resource.loading}>
            重试
          </Button>
        </Glass>
      )}
      {!list.length ? (
        <Empty
          title="暂无内容"
          message={
            searchTerm(search)
              ? NO_MATCH
              : sort === "latest"
                ? "暂时没有带原文日期的博主观点。"
                : source === "reddit"
                  ? "最新 Reddit 榜单暂时没有股票提及。"
                  : source === "x"
                    ? "近 7 天收录的 X 帖子中暂时没有股票代码。"
                    : "近 7 天暂时没有博主观点更新。"
          }
        />
      ) : (
        <ListCard
          more={
            list.length > rows && (
              <LoadMore remaining={list.length - rows} onPress={more} />
            )
          }
        >
          {list.slice(0, rows).map((symbol, index) => (
            <WatchRow
              key={symbol}
              symbol={symbol}
              name={buzzName(data, symbol)}
              tag={buzzTag(data, symbol, source)}
              reason={
                buzzReason(data, symbol, source, now)[locale === "en" ? 0 : 1]
              }
              range={range}
              revision={revision}
              first={index === 0}
            />
          ))}
        </ListCard>
      )}
    </View>
  );
}

function CoreList({
  sector,
  rows,
  range,
  revision,
  more,
}: {
  sector: string;
  rows: number;
  range: RangeKey;
  revision: number;
  more: () => void;
}) {
  const { locale } = usePreferences();
  const search = useContext(SearchContext);
  const list = CORE_STOCKS.filter(
    (stock) =>
      (sector === "all" || stock.sector === sector) &&
      matchesStock(search, stock.symbol, stock.name),
  );
  if (!list.length) return <Empty title="暂无内容" message={NO_MATCH} />;
  return (
    <View style={{ gap: 8 }}>
      <ListCard
        more={
          list.length > rows && (
            <LoadMore remaining={list.length - rows} onPress={more} />
          )
        }
      >
        {list.slice(0, rows).map((stock, index) => (
          <WatchRow
            key={stock.symbol}
            symbol={stock.symbol}
            name={stock.name}
            tag={STOCK_SECTORS.find((item) => item.key === stock.sector)?.zh}
            reason={coreReason(stock.sector, locale === "en")}
            range={range}
            revision={revision}
            first={index === 0}
          />
        ))}
      </ListCard>
    </View>
  );
}

function DiscoveryList({
  scope,
  sort,
  rows,
  range,
  revision,
  more,
}: {
  scope: "movers" | "active";
  sort: string;
  rows: number;
  range: RangeKey;
  revision: number;
  more: () => void;
}) {
  const { locale } = usePreferences();
  const search = useContext(SearchContext);
  const resource = useResource(
    "market-discovery",
    fetchMarketDiscovery,
    30_000,
  );
  useRefreshOn(revision, resource.refresh);
  // The Web's discovery board refreshes every minute while the page is visible.
  useMarketPolling(resource.refresh, 60_000);
  const data = currentMarketDiscovery(resource.data, useNow());
  const board = data?.[scope];
  const items = (board?.items ?? [])
    .filter((item) =>
      matchesStock(
        search,
        item.symbol,
        item.name,
        CORE_STOCKS.find((stock) => stock.symbol === item.symbol)?.name,
      ),
    )
    .sort((a, b) =>
      sort === "volume"
        ? (b.volumeMultiple ?? 0) - (a.volumeMultiple ?? 0) ||
          a.symbol.localeCompare(b.symbol)
        : sort === "gainers"
          ? b.changePercent - a.changePercent
          : sort === "losers"
            ? a.changePercent - b.changePercent
            : Math.abs(b.changePercent) - Math.abs(a.changePercent),
    );
  // An expired board is rebuilt on every render; like the Web, it never proposes an order.
  const applied = useAppliedRanking(
    board && !board.unavailable && !resource.loading
      ? { symbols: items.map((item) => item.symbol), board }
      : null,
  );
  const shownBoard = applied?.board ?? board;
  const bySymbol = new Map(
    (shownBoard?.items ?? []).map((item) => [item.symbol, item]),
  );
  const shown = applied
    ? applied.symbols.flatMap((symbol) => bySymbol.get(symbol) ?? [])
    : items;
  if (resource.loading && !resource.data)
    return (
      <ListCard>
        <LoadingStatus label="正在加载股票">
          <CardsSkeleton
            count={4}
            lines={[
              { size: 16, width: "30%" },
              { size: 12, width: "60%" },
            ]}
          />
        </LoadingStatus>
      </ListCard>
    );
  if (!board || (resource.error && !resource.data))
    return <Failure message="股票榜单暂时不可用。" retry={resource.refresh} />;
  return (
    <View style={{ gap: 8 }}>
      {(board.stale || board.partial) && (
        <Glass style={{ padding: 12, gap: 8 }}>
          <Copy size={12} muted>
            {board.stale
              ? "更新暂不可用，显示最多15分钟内的榜单快照。"
              : "部分来源榜单暂不可用，当前仅显示已取得的候选。"}
          </Copy>
          <Button onPress={resource.refresh} disabled={resource.loading}>
            重试榜单
          </Button>
        </Glass>
      )}
      {!shown.length ? (
        <Empty
          title="暂无内容"
          message={searchTerm(search) ? NO_MATCH : EMPTY[scope]}
        />
      ) : (
        <ListCard
          more={
            shown.length > rows && (
              <LoadMore remaining={shown.length - rows} onPress={more} />
            )
          }
        >
          {shown.slice(0, rows).map((item, index) => (
            <WatchRow
              key={item.symbol}
              symbol={item.symbol}
              name={item.name}
              price={item.price}
              changePercent={item.changePercent}
              tag={
                scope === "active" && item.volumeMultiple != null
                  ? `${item.volumeMultiple.toFixed(2)}倍量`
                  : null
              }
              reason={discoveryReason(scope, item, locale === "en")}
              range={range}
              revision={revision}
              first={index === 0}
            />
          ))}
        </ListCard>
      )}
      {!!shownBoard?.fetchedAt && <FetchedAt value={shownBoard.fetchedAt} />}
    </View>
  );
}

function FetchedAt({ value }: { value: string }) {
  const { locale } = usePreferences();
  const time = new Intl.DateTimeFormat(locale === "en" ? "en-US" : "zh-CN", {
    timeZone: "America/New_York",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(value));
  return (
    <View style={{ flexDirection: "row", gap: 4 }}>
      <Copy size={12} muted>
        榜单获取时间
      </Copy>
      <Copy size={12} muted localize={false}>
        {`· ${time}`}
      </Copy>
      <Copy size={12} muted>
        纽约时间
      </Copy>
    </View>
  );
}

function buzzName(data: BuzzData, symbol: string) {
  return (
    data.youtube?.find((row) => row.ticker === symbol)?.company_name ??
    data.reddit?.find((row) => row.ticker === symbol)?.name
  );
}

/** The Web's stockEntryReason for the two ranked boards. */
function discoveryReason(
  scope: "movers" | "active",
  item: DiscoveryStock,
  en: boolean,
) {
  if (scope === "movers")
    return `${item.sessionDate} · ${en ? "Move" : "涨跌"} ${signedPercent(item.changePercent)}`;
  if (item.volumeMultiple == null) return undefined;
  const multiple = item.volumeMultiple.toFixed(2);
  return en
    ? `${item.sessionDate} · Volume / 3M daily avg ${multiple}×`
    : `${item.sessionDate} · 成交量 / 3个月日均 ${multiple}倍`;
}

function coreReason(key: string, en: boolean) {
  const sector = STOCK_SECTORS.find((item) => item.key === key);
  const curated = en ? "Curated stock" : "精选观察股";
  return sector ? `${en ? sector.en : sector.zh} · ${curated}` : curated;
}

/** The Web's stockEntryTag for creator scope: the chosen source's count comes first. */
function buzzTag(data: BuzzData, symbol: string, source: BuzzSource) {
  const youtube = data.youtube?.find((row) => row.ticker === symbol)
    ?.discussion_heat?.recent;
  const reddit = data.reddit?.find((row) => row.ticker === symbol)?.mentions;
  const x = data.x?.find((row) => row.ticker === symbol)?.posts;
  const tags = {
    youtube: youtube ? `${youtube}条观点` : null,
    reddit: reddit ? `Reddit ${reddit.toLocaleString("en-US")}` : null,
    x: x ? `X ${x}帖` : null,
  };
  const keys = ["youtube", "reddit", "x"] as const;
  const order =
    source === "all" ? keys : [source, ...keys.filter((key) => key !== source)];
  return order.map((key) => tags[key]).find(Boolean) ?? null;
}
