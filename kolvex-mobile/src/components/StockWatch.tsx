import { latestQuote, quoteSessionLabel } from "../lib/chartQuote";
import { useMarketPolling } from "../lib/useMarketPolling";
// The Web's "Stock watch" panel (components/decision/StockObservationList.tsx) for the
// market-wide lists: today's movers, volume surges and the curated core list.
import { createContext, useContext, useState } from "react";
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
} from "../lib/marketDiscovery";
import { quote } from "../lib/api";
import { holdings } from "../lib/contentApi";
import { money } from "../lib/paperTrading";
import { portfolioEnabled } from "../lib/productFeatures";
import {
  BUZZ_SOURCES,
  buzzSymbols,
  loadBuzz,
  type BuzzData,
  type BuzzSource,
} from "../lib/creatorBuzz";
import { useTheme } from "../lib/theme";
import { useResource } from "../lib/useResource";
import { useAuth } from "../state/Auth";
import { usePreferences } from "../state/Preferences";
import { useWatchlist } from "../state/Watchlist";
import { Filters } from "./Content";
import { CompanyLogo } from "./CompanyLogo";
import { OptionGroup, OptionSheet } from "./OptionSheet";
import { MiniTrend, type RangeKey } from "./MarketCards";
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
  const changeScope = (next: string) => {
    setScope(next as Scope);
    setSort(SORTS[next as Scope][0][0]);
    setSector("all");
    setSource("all");
    setRows(PAGE);
  };
  // The list itself is chosen in the tab track; the badge marks only sheet changes.
  const filtered =
    sort !== SORTS[scope][0][0] || sector !== "all" || source !== "all";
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
        <View style={[styles.row, desktop && { gap: 16 }]}>
          <Copy size={20} bold>
            股票观察
          </Copy>
          {/* Wide windows: the Web puts the list tabs in the heading row. */}
          {desktop && (
            <View style={{ flex: 1, alignItems: "center" }}>
              <Filters values={SCOPES} value={scope} onChange={changeScope} />
            </View>
          )}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <GlassIconButton
              icon="info.circle"
              label="名单说明"
              selected={showNotes}
              tint={t.secondary}
              onPress={() => setShowNotes((v) => !v)}
            />
            <GlassIconButton
              icon="magnifyingglass"
              label="打开搜索页"
              tint={t.secondary}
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
        {scope === "watchlist" || scope === "holdings" ? (
          <PersonalList
            key={scope}
            scope={scope}
            sort={sort}
            rows={rows}
            range={range}
            revision={revision}
            more={() => setRows((v) => v + PAGE)}
          />
        ) : scope === "creators" ? (
          <BuzzList
            source={source}
            sort={sort === "latest" && source !== "reddit" ? "latest" : "heat"}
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
        <OptionSheet
          title="筛选股票"
          visible={filtering}
          onClose={() => setFiltering(false)}
          onReset={filtered ? () => changeScope(scope) : undefined}
        >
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

/** The list surface: the Web's dark glass card (bg-card-glass, border-foreground/10). */
function ListCard({ children }: { children: React.ReactNode }) {
  const desktop = useDesktop();
  return (
    <Glass
      clear
      style={{
        paddingHorizontal: desktop ? 20 : 12,
        paddingVertical: desktop ? 8 : 4,
      }}
    >
      {desktop && <ColumnHeader />}
      {children}
    </Glass>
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
        height: 40,
        borderBottomWidth: 1,
        borderColor: t.border,
      }}
    >
      <View style={{ flex: 1 }}>
        <Copy size={11} muted>
          股票
        </Copy>
      </View>
      <View style={{ width: 100, alignItems: "center" }}>
        <Copy size={11} muted localize={false}>
          {`${locale === "en" ? "Trend" : "走势"} · ${
            spec ? (locale === "en" ? spec.en : spec.zh) : range
          }`}
        </Copy>
      </View>
      <View style={{ width: 100, alignItems: "flex-end" }}>
        <Copy size={11} muted>
          价格 / 今日
        </Copy>
      </View>
      <View style={{ width: 36, alignItems: "center" }}>
        <Copy size={11} muted>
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
        width: 32,
        height: 32,
        borderRadius: 16,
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
        size={13}
        tintColor={on ? t.warning : t.text}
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
  price,
  changePercent,
  range,
  revision,
  first,
}: {
  symbol: string;
  name?: string;
  tag?: string | null;
  price?: number | null;
  changePercent?: number | null;
  range: RangeKey;
  revision: number;
  first: boolean;
}) {
  const t = useTheme();
  const q = useResource(`watch-quote:${symbol}:${revision}`, (signal) =>
    quote(symbol, signal),
  );
  useMarketPolling(q.refresh, 15_000);
  const latest = latestQuote(q.data);
  const value = latest?.price ?? price ?? null;
  const move = latest?.changePercent ?? changePercent ?? null;
  const desktop = useDesktop();
  const chip = !!tag && (
    <View
      style={{
        paddingHorizontal: phone(6),
        paddingVertical: 1,
        borderRadius: 999,
        backgroundColor: t.wash,
        flexShrink: 1,
      }}
    >
      <Copy size={11} muted lines={1}>
        {tag}
      </Copy>
    </View>
  );
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: desktop ? 16 : 0,
        borderTopWidth: first ? 0 : 1,
        borderColor: t.border,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${symbol} ${name ?? ""}`}
        onPress={() => router.push(`/stock/${encodeURIComponent(symbol)}`)}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: desktop ? 16 : 10,
          minHeight: desktop ? 70 : 56,
          paddingVertical: 8,
          flex: 1,
          minWidth: 0,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <CompanyLogo symbol={symbol} size={phone(32)} />
        <View style={{ flex: 1, minWidth: 0, gap: desktop ? 3 : 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <Copy size={desktop ? 15 : 14} bold localize={false}>
              {symbol}
            </Copy>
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
            gap: 1,
          }}
        >
          <Copy size={16} localize={false}>
            {money(value)}
          </Copy>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              justifyContent: "flex-end",
              alignItems: "center",
              gap: 4,
            }}
          >
            <Copy
              size={12}
              bold
              localize={false}
              color={
                move == null ? t.secondary : move < 0 ? t.negative : t.accent
              }
            >
              {move == null ? "—" : signedPercent(move)}
            </Copy>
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
        <View style={{ width: 36, alignItems: "center" }}>
          <StarButton symbol={symbol} />
        </View>
      )}
    </View>
  );
}

/** The Web's 自选股 / 我的持仓 scopes: the account's own symbols, sorted by the live quote. */
function PersonalList({
  scope,
  sort,
  rows,
  range,
  revision,
  more,
}: {
  scope: Personal;
  sort: string;
  rows: number;
  range: RangeKey;
  revision: number;
  more: () => void;
}) {
  const saved = useWatchlist();
  const user = useAuth().session?.user.id;
  const held = useResource(
    `watch-holdings:${scope === "holdings" ? (user ?? "-") : "-"}:${revision}`,
    async (signal) => {
      if (scope !== "holdings" || !user) return [];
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
  // Newest saves first, the same order as the Watchlist page.
  const symbols =
    scope === "watchlist" ? [...saved.symbols].reverse() : (held.data ?? []);
  const byQuote = sort !== "default";
  const quotes = useResource(
    `watch-personal-quotes:${scope}:${symbols.join(",")}:${byQuote}:${revision}`,
    async (signal) => {
      if (!byQuote || !symbols.length) return new Map<string, number>();
      const settled = await Promise.allSettled(
        symbols.map((symbol) => quote(symbol, signal)),
      );
      const moves = new Map<string, number>();
      settled.forEach((result, index) => {
        if (result.status !== "fulfilled") return;
        const move = latestQuote(result.value)?.changePercent;
        if (move != null) moves.set(symbols[index], move);
      });
      return moves;
    },
    20_000,
  );
  const moves = quotes.data;
  // Stocks without a quote keep their list position after the ranked ones.
  const ranked =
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
  const loading =
    scope === "watchlist"
      ? !saved.ready && !saved.error
      : held.loading && !held.data;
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
  if (!ranked.length)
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
      <ListCard>
        {ranked.slice(0, rows).map((symbol, index) => (
          <WatchRow
            key={symbol}
            symbol={symbol}
            range={range}
            revision={revision}
            first={index === 0}
          />
        ))}
      </ListCard>
      {ranked.length > rows && (
        <LoadMore remaining={ranked.length - rows} onPress={more} />
      )}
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
  const resource = useResource(`creator-buzz:${revision}`, loadBuzz, 45_000);
  const data = resource.data;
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
  const list = buzzSymbols(data, source, sort);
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
            sort === "latest"
              ? "暂时没有带原文日期的博主观点。"
              : source === "reddit"
                ? "最新 Reddit 榜单暂时没有股票提及。"
                : source === "x"
                  ? "近 7 天收录的 X 帖子中暂时没有股票代码。"
                  : "近 7 天暂时没有博主观点更新。"
          }
        />
      ) : (
        <ListCard>
          {list.slice(0, rows).map((symbol, index) => (
            <WatchRow
              key={symbol}
              symbol={symbol}
              name={buzzName(data, symbol)}
              tag={buzzTag(data, symbol, source)}
              range={range}
              revision={revision}
              first={index === 0}
            />
          ))}
        </ListCard>
      )}
      {list.length > rows && (
        <LoadMore remaining={list.length - rows} onPress={more} />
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
  const list = CORE_STOCKS.filter(
    (stock) => sector === "all" || stock.sector === sector,
  );
  return (
    <View style={{ gap: 8 }}>
      <ListCard>
        {list.slice(0, rows).map((stock, index) => (
          <WatchRow
            key={stock.symbol}
            symbol={stock.symbol}
            name={stock.name}
            tag={STOCK_SECTORS.find((item) => item.key === stock.sector)?.zh}
            range={range}
            revision={revision}
            first={index === 0}
          />
        ))}
      </ListCard>
      {list.length > rows && (
        <LoadMore remaining={list.length - rows} onPress={more} />
      )}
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
  const resource = useResource(
    `market-discovery:${revision}`,
    fetchMarketDiscovery,
    30_000,
  );
  const data = currentMarketDiscovery(resource.data);
  const board = data?.[scope];
  const items = [...(board?.items ?? [])].sort((a, b) =>
    sort === "volume"
      ? (b.volumeMultiple ?? 0) - (a.volumeMultiple ?? 0) ||
        a.symbol.localeCompare(b.symbol)
      : sort === "gainers"
        ? b.changePercent - a.changePercent
        : sort === "losers"
          ? a.changePercent - b.changePercent
          : Math.abs(b.changePercent) - Math.abs(a.changePercent),
  );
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
      {!items.length ? (
        <Empty title="暂无内容" message={EMPTY[scope]} />
      ) : (
        <ListCard>
          {items.slice(0, rows).map((item, index) => (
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
              range={range}
              revision={revision}
              first={index === 0}
            />
          ))}
        </ListCard>
      )}
      {items.length > rows && (
        <LoadMore remaining={items.length - rows} onPress={more} />
      )}
      {!!board.fetchedAt && <FetchedAt value={board.fetchedAt} />}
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
