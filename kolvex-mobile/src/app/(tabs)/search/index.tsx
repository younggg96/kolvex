import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ResultRowsSkeleton, TextLine } from "../../../components/Skeletons";
import type { ComponentRef, ReactNode } from "react";
import {
  Linking,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { GlassView } from "expo-glass-effect";
import { SymbolView } from "expo-symbols";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CompanyLogo } from "../../../components/CompanyLogo";
import {
  Backdrop,
  Failure,
  Copy,
  LoadingStatus,
  PinnedHeader,
  phone,
} from "../../../components/UI";
import { Filters } from "../../../components/Content";
import {
  Pill,
  ResultColumns,
  ResultList,
  ResultRow,
  SearchGroup,
} from "../../../components/search/SearchSections";
import { useDockSearch } from "../../../components/Dock";
import { MarketHeatmap } from "../../../components/search/MarketHeatmap";
import TabScrollMarker from "../../../components/native/TabScrollMarker";
import {
  DiscoverCreators,
  LatestRows,
  TrendingStocks,
} from "../../../components/search/DiscoveryCards";
import { briefs, news, reports } from "../../../lib/contentApi";
import type { TradingAnalysis } from "../../../lib/contentTypes";
import { catalogue, xCreators } from "../../../lib/featureApi";
import { useText } from "../../../lib/i18n";
import { useDesktop, useRail } from "../../../lib/layout";
import { safeExternal } from "../../../lib/links";
import { searchMarket } from "../../../lib/marketSearch";
import { rankStockResults, type StockResult } from "../../../lib/searchStocks";
import { companyNames } from "../../../lib/models";
import { redditRanking } from "../../../lib/reddit";
import {
  useSearchHistory,
  type SearchHistoryItem,
} from "../../../lib/useSearchHistory";
import { useTheme } from "../../../lib/theme";
import { useResource } from "../../../lib/useResource";
import { useSearchFlows } from "../../../components/search/SearchFlows";
import { useAuth } from "../../../state/Auth";
import { useWatchlist } from "../../../state/Watchlist";

type Filter = "all" | "stocks" | "creators" | "research" | "flows" | "updates";

const PILL_COUNT = 8;
const TRENDING_STOCK_COUNT = 12;
const NEWS_COUNT = 6;
const REPORT_COUNT = 6;
const BRIEF_COUNT = 2;
const RESULT_LIMIT = 8;
const RESEARCH_LIMIT = 5;
const RESEARCH_DEBOUNCE_MS = 250;
/** Fallback until the dock reports how tall its recent-search strip rendered. */
const RECENT_FALLBACK_HEIGHT = 52;
const X_ICON = { ios: "xmark", android: "close", web: "close" } as const;
const FILTERS: [Filter, string][] = [
  ["all", "全部"],
  ["stocks", "股票"],
  ["creators", "创作者"],
  ["research", "AI 研究"],
  ["flows", "资金动向"],
  ["updates", "动态"],
];
const go = (href: string) => router.push(href as never);
const stockHref = (ticker: string) => `/stock/${encodeURIComponent(ticker)}`;
const reportItem = (report: TradingAnalysis) => ({
  href: `/report/${encodeURIComponent(report.id)}`,
  title: `${report.ticker} 研究报告`,
  detail: report.trade_date,
});

/** One company's AI reports as a single row that expands to each dated report. */
function ResearchFold({
  ticker,
  reports: items,
  onOpen,
}: {
  ticker: string;
  reports: TradingAnalysis[];
  onOpen: (item: { title: string; detail: string; href: string }) => void;
}) {
  const t = useTheme();
  const text = useText();
  const [open, setOpen] = useState(false);
  const latest = items[0];
  if (items.length === 1) {
    const item = reportItem(latest);
    return (
      <ResultRow
        title={text(item.title)}
        detail={item.detail}
        leading={<CompanyLogo symbol={ticker} size={32} />}
        onPress={() => onOpen(item)}
      />
    );
  }
  return (
    <View>
      <ResultRow
        title={text(`${ticker} 研究报告`)}
        detail={`${latest.trade_date} · ${text(`${items.length} 份`)}`}
        leading={<CompanyLogo symbol={ticker} size={32} />}
        onPress={() => setOpen((value) => !value)}
        trailing={
          <SymbolView
            name={{
              ios: open ? "chevron.up" : "chevron.down",
              android: open ? "expand_less" : "expand_more",
              web: open ? "expand_less" : "expand_more",
            }}
            size={14}
            tintColor={t.secondary}
          />
        }
      />
      {open &&
        items.map((report) => {
          const item = reportItem(report);
          return (
            <View key={report.id} style={{ paddingLeft: 44 }}>
              <ResultRow
                title={report.trade_date}
                detail={text("AI 研究报告")}
                onPress={() => onOpen(item)}
              />
            </View>
          );
        })}
    </View>
  );
}

function WatchToggle({ ticker }: { ticker: string }) {
  const t = useTheme();
  const text = useText();
  const { symbols, pending, toggle } = useWatchlist();
  const watched = symbols.includes(ticker);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: watched, disabled: pending }}
      accessibilityLabel={text(
        watched ? `从自选移除 ${ticker}` : `将 ${ticker} 加入自选`,
      )}
      disabled={pending}
      onPress={() => toggle(ticker)}
      style={{
        width: 44,
        height: 44,
        marginRight: -8,
        alignItems: "center",
        justifyContent: "center",
        opacity: pending ? 0.4 : 1,
      }}
    >
      <SymbolView
        name={
          watched
            ? { ios: "star.fill", android: "star", web: "star" }
            : { ios: "star", android: "star", web: "star" }
        }
        size={22}
        tintColor={watched ? t.accent : t.secondary}
      />
    </Pressable>
  );
}

/** Recent searches sit directly above the dock field; the screen leaves them room. */
function RecentSearches({
  history,
  onClear,
  onMeasure,
}: {
  history: SearchHistoryItem[];
  onClear: () => void;
  onMeasure: (height: number) => void;
}) {
  const t = useTheme();
  const text = useText();
  if (history.length === 0) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      onLayout={(event) => onMeasure(event.nativeEvent.layout.height)}
      style={{ marginHorizontal: -16, flexGrow: 0 }}
      contentContainerStyle={{
        gap: 8,
        paddingHorizontal: 16,
        paddingBottom: 8,
        alignItems: "center",
      }}
    >
      <Copy size={14} muted>
        最近搜索
      </Copy>
      {history.map((item) => (
        <Pressable
          key={item.href}
          accessibilityRole="button"
          onPress={() => {
            go(item.href);
          }}
          style={({ pressed }) => ({
            height: 36,
            maxWidth: 220,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingLeft: 12,
            paddingRight: 4,
            borderRadius: 18,
            borderWidth: 1,
            borderColor: t.border,
            backgroundColor: pressed ? t.border : t.tint,
          })}
        >
          <Copy size={14} localize={false} lines={1}>
            {item.title}
          </Copy>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={text(`从最近搜索中移除 ${item.title}`)}
            onPress={() => onClear()}
            hitSlop={8}
            style={{
              width: 28,
              height: 28,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <SymbolView name={X_ICON} size={12} tintColor={t.secondary} />
          </Pressable>
        </Pressable>
      ))}
      <Pressable
        accessibilityRole="button"
        onPress={onClear}
        style={{
          minHeight: 44,
          justifyContent: "center",
          paddingHorizontal: 4,
        }}
      >
        <Copy size={14} muted>
          清除
        </Copy>
      </Pressable>
    </ScrollView>
  );
}

export default function Search() {
  const t = useTheme();
  const text = useText();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const user = session?.user.id;
  const desktop = useDesktop();
  const wide = useRail();
  const params = useLocalSearchParams<{ q?: string }>();
  const requestedQuery =
    typeof params.q === "string" ? params.q.slice(0, 50) : "";
  const [draft, setDraft] = useState({
    source: requestedQuery,
    value: requestedQuery,
  });
  const value = draft.source === requestedQuery ? draft.value : requestedQuery;
  const [filter, setFilter] = useState<Filter>("all");
  const [submitFailed, setSubmitFailed] = useState(false);
  const [recentHeight, setRecentHeight] = useState(RECENT_FALLBACK_HEIGHT);
  const [filterHeight, setFilterHeight] = useState(phone(48));
  const [headerHeight, setHeaderHeight] = useState(phone(44));
  const [research, setResearch] = useState<{
    ticker: string;
    items: TradingAnalysis[];
  } | null>(null);
  const { history, replace: setHistory, remember } = useSearchHistory(user);

  const opinions = useResource("search-opinions", (signal) =>
    catalogue(signal),
  );
  const reddit = useResource("search-reddit", (signal) =>
    redditRanking("all-stocks", signal),
  );
  const creators = useResource("search-x-creators", xCreators);
  const latestReports = useResource(`search-reports:${user}`, (signal) =>
    user
      ? reports(signal, user, 0, "", REPORT_COUNT)
      : Promise.resolve({ items: [] as TradingAnalysis[] }),
  );
  const latestNews = useResource("search-news", (signal) => news(signal));
  const latestBriefs = useResource(`search-briefs:${user}`, (signal) =>
    user ? briefs(signal, user, 1, "all") : Promise.resolve(null),
  );

  function open(item: { title: string; detail: string; href: string }) {
    remember(item);
    go(item.href);
  }
  const openStock = ({ ticker, name }: StockResult) =>
    open({ title: name, detail: ticker, href: stockHref(ticker) });
  function openExternal(link: string) {
    const safe = safeExternal(link);
    if (safe) void Linking.openURL(safe).catch(() => undefined);
  }

  const query = value.trim().toLowerCase();
  const stockCatalogue = useMemo(() => {
    const stocks = new Map<string, StockResult>();
    for (const stock of opinions.data?.stocks ?? [])
      stocks.set(stock.ticker, {
        ticker: stock.ticker,
        name: stock.company_name || companyNames[stock.ticker] || stock.ticker,
      });
    for (const stock of reddit.data?.results ?? [])
      if (!stocks.has(stock.ticker))
        stocks.set(stock.ticker, { ticker: stock.ticker, name: stock.name });
    // Retain the native offline catalogue while the covered lists load or fail.
    if (!opinions.data || !reddit.data)
      for (const [ticker, name] of Object.entries(companyNames))
        if (!stocks.has(ticker)) stocks.set(ticker, { ticker, name });
    return [...stocks.values()];
  }, [opinions.data, reddit.data]);

  const market = useResource(`market-search:${query}`, (signal) =>
    searchMarket(query, signal),
  );
  const stockResults = useMemo(() => {
    const typed = query.toUpperCase();
    return rankStockResults({
      catalogue: stockCatalogue,
      market: market.data ?? [],
      query,
      typedTicker: /^[A-Z][A-Z0-9.-]{0,9}$/.test(typed) ? typed : null,
      marketSettled: !market.loading && !market.error,
      limit: RESULT_LIMIT,
    });
  }, [stockCatalogue, query, market.data, market.loading, market.error]);

  const creatorResults = useMemo(() => {
    if (!query) return [];
    const youtube = (opinions.data?.creators ?? [])
      .filter((creator) => creator.channel_title?.toLowerCase().includes(query))
      .map((creator) => ({
        key: `youtube:${creator.channel_id}`,
        title: creator.channel_title || creator.channel_id,
        detail: "YouTube",
        href: `/creator/youtube/${encodeURIComponent(creator.channel_id)}`,
      }));
    const x = (creators.data?.creators ?? [])
      .filter(
        (creator) =>
          creator.display_name?.toLowerCase().includes(query) ||
          creator.username.toLowerCase().includes(query),
      )
      .map((creator) => ({
        key: `x:${creator.username}`,
        title: creator.display_name || `@${creator.username}`,
        detail: `@${creator.username}`,
        href: `/creator/x/${encodeURIComponent(creator.username)}`,
      }));
    return [...youtube, ...x].slice(0, RESULT_LIMIT);
  }, [opinions.data, creators.data, query]);

  const youtubePicks = useMemo(
    () =>
      [...(opinions.data?.stocks ?? [])]
        .sort((a, b) => b.total_opinions - a.total_opinions)
        .slice(0, TRENDING_STOCK_COUNT),
    [opinions.data],
  );
  const youtubeCreatorPicks = useMemo(
    () =>
      [...(opinions.data?.creators ?? [])]
        .sort((a, b) => b.total_opinions - a.total_opinions)
        .slice(0, PILL_COUNT),
    [opinions.data],
  );
  const redditPicks = (reddit.data?.results ?? []).slice(
    0,
    TRENDING_STOCK_COUNT,
  );
  const xPicks = (creators.data?.creators ?? []).slice(0, PILL_COUNT);
  const reportPicks = latestReports.data?.items ?? [];
  const newsPicks = (latestNews.data?.articles ?? [])
    .filter((article) => safeExternal(article.link))
    .sort((a, b) => (b.publish_time ?? 0) - (a.publish_time ?? 0))
    .slice(0, NEWS_COUNT);
  const briefPicks = (latestBriefs.data?.items ?? []).slice(0, BRIEF_COUNT);
  const flows = useSearchFlows(
    query,
    stockResults,
    filter,
    session?.access_token ? user : undefined,
    open,
    go,
  );
  const topTicker = stockResults[0]?.ticker;
  useEffect(() => {
    if (!topTicker || !user) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      reports(controller.signal, user, 0, topTicker, RESEARCH_LIMIT)
        .then((response) =>
          setResearch({ ticker: topTicker, items: response.items }),
        )
        .catch(() => {
          if (!controller.signal.aborted)
            setResearch({ ticker: topTicker, items: [] });
        });
    }, RESEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [topTicker, user]);
  const researchResults =
    research && research.ticker === topTicker ? research.items : [];

  const catalogueLoading =
    opinions.loading ||
    reddit.loading ||
    creators.loading ||
    market.loading ||
    flows.pending;
  const catalogueFailed = Boolean(
    opinions.error || reddit.error || creators.error,
  );
  const showStocks =
    (filter === "all" || filter === "stocks") && stockResults.length > 0;
  const showCreators =
    (filter === "all" || filter === "creators") && creatorResults.length > 0;
  const showResearch =
    (filter === "all" || filter === "research") && researchResults.length > 0;
  const hasResults =
    showStocks || showCreators || showResearch || flows.matched;
  const stockPick = (stock: StockResult) =>
    openStock({ ticker: stock.ticker, name: stock.name });

  // Bottom-up: results above the dock, then recent searches, then the discovery
  // blocks (most specific first) so the primary content sits closest to the hand.
  let lists: ReactNode[];
  if (query) {
    let groups: ReactNode[] = [];
    if (showStocks)
      groups.push(
        <SearchGroup title="股票" key="stocks">
          <ResultList>
            {stockResults.map((stock) => (
              <ResultRow
                key={stock.ticker}
                title={stock.name}
                detail={
                  stock.name === stock.ticker
                    ? text("打开股票页")
                    : stock.ticker
                }
                onPress={() => openStock(stock)}
                leading={<CompanyLogo symbol={stock.ticker} size={32} />}
                trailing={<WatchToggle ticker={stock.ticker} />}
              />
            ))}
          </ResultList>
        </SearchGroup>,
      );
    if (showCreators)
      groups.push(
        <SearchGroup title="创作者" key="creators">
          <ResultList>
            {creatorResults.map(({ key, ...creator }) => (
              <ResultRow
                key={key}
                title={creator.title}
                detail={creator.detail}
                onPress={() => open(creator)}
              />
            ))}
          </ResultList>
        </SearchGroup>,
      );
    if (showResearch)
      groups.push(
        <SearchGroup title="AI 研究" key="research">
          <ResultList>
            <ResearchFold
              ticker={topTicker!}
              reports={researchResults}
              onOpen={open}
            />
          </ResultList>
        </SearchGroup>,
      );
    if (desktop)
      groups = [
        <ResultColumns
          key="results"
          main={[...groups, ...flows.updateSections]}
          flows={flows.sections}
          wide={wide}
        />,
      ];
    else groups.push(...flows.sections, ...flows.updateSections);
    if (catalogueLoading && !hasResults)
      groups.push(
        <LoadingStatus key="loading">
          <View style={{ gap: 12 }}>
            <TextLine size={16} width={48} />
            <ResultList>
              <ResultRowsSkeleton count={5} trailing />
            </ResultList>
          </View>
        </LoadingStatus>,
      );
    if (
      !catalogueLoading &&
      !hasResults &&
      !market.error &&
      !catalogueFailed &&
      !flows.failed
    )
      groups.push(
        <Copy size={14} muted key="empty">
          {filter === "all"
            ? `没有找到“${value.trim()}”。试试股票代码或公司名称。`
            : "这个分类下没有结果，切换到“全部”看看其他内容。"}
        </Copy>,
      );
    if (catalogueFailed || market.error)
      groups.push(
        <Failure
          key="partial"
          message="部分来源暂时不可用，结果可能不完整。"
          retry={() => {
            for (const source of [opinions, reddit, creators, market])
              if (source.error) source.refresh();
          }}
        />,
      );
    // Results read top-down, stocks first.
    lists = groups;
  } else {
    const blocks: ReactNode[] = [];
    // The Web's discovery cards, in its order: trending stocks, creators, then the latest.
    blocks.push(
      ...(!desktop ? [<MarketHeatmap key="heatmap" />] : []),
      <TrendingStocks
        key="trending"
        youtube={youtubePicks.map((stock) => ({
          ticker: stock.ticker,
          name: stock.company_name || stock.ticker,
        }))}
        reddit={redditPicks.map((stock) => ({
          ticker: stock.ticker,
          name: stock.name,
        }))}
        sources={{ youtube: opinions, reddit }}
        fill={wide}
        onOpen={stockPick}
        onViewAll={(source) => go(`/opinions?source=${source}`)}
      />,
      <DiscoverCreators
        key="creators"
        youtube={youtubeCreatorPicks.map((creator) => {
          const name = creator.channel_title || creator.channel_id;
          return {
            key: creator.channel_id,
            title: name,
            detail: creator.channel_handle || "YouTube",
            avatar: creator.channel_avatar_url,
            onPress: () =>
              open({
                title: name,
                detail: "YouTube",
                href: `/creator/youtube/${encodeURIComponent(creator.channel_id)}`,
              }),
          };
        })}
        x={xPicks.map((creator) => {
          const title = creator.display_name || `@${creator.username}`;
          return {
            key: creator.username,
            title,
            detail: `@${creator.username}`,
            avatar: creator.avatar_url,
            onPress: () =>
              open({
                title,
                detail: `@${creator.username}`,
                href: `/creator/x/${encodeURIComponent(creator.username)}`,
              }),
          };
        })}
        sources={{ youtube: opinions, x: creators }}
        fill={wide}
        onViewAll={(source) => go(`/creators?tab=${source}`)}
      />,
    );
    blocks.push(...flows.sections, ...flows.updateSections);
    if (reportPicks.length > 0)
      blocks.push(
        <LatestRows
          key="reports"
          title="最新研究"
          logo
          onViewAll={() => go("/research")}
          rows={reportPicks.slice(0, REPORT_COUNT).map((report) => {
            const item = reportItem(report);
            return {
              key: report.id,
              ticker: report.ticker,
              title: report.ticker,
              detail: text("AI 研究报告"),
              trailing: report.trade_date,
              onPress: () => open(item),
            };
          })}
        />,
      );
    if (newsPicks.length > 0)
      blocks.push(
        <LatestRows
          key="news"
          title="最新新闻"
          multiline
          onViewAll={() => go("/news")}
          rows={newsPicks.map((article) => ({
            key: article.id ?? article.uuid ?? article.link,
            title: article.title_zh || article.title,
            detail: article.publisher ?? text("新闻来源"),
            onPress: () => openExternal(article.link),
          }))}
        />,
      );
    if (briefPicks.length > 0)
      blocks.push(
        <LatestRows
          key="briefs"
          title="最新日报"
          multiline
          onViewAll={() => go("/briefs")}
          rows={briefPicks.map((brief) => {
            const item = {
              href: `/brief/${encodeURIComponent(brief.id)}`,
              title: brief.headline || brief.title,
              detail: brief.brief_date,
            };
            return {
              key: brief.id,
              title: item.title,
              detail: item.detail,
              onPress: () => open(item),
            };
          })}
        />,
      );
    // The stock and creator cards show their own placeholders.
    if (latestReports.loading || latestNews.loading || latestBriefs.loading)
      blocks.push(
        <LoadingStatus key="loading">
          <View style={{ gap: 12 }}>
            <TextLine size={16} width={120} />
            <ResultRowsSkeleton count={5} />
          </View>
        </LoadingStatus>,
      );
    // Top-down: discovery first, recent searches last.
    if (desktop) {
      const [trending, creatorPicks, ...sections] = blocks;
      lists = [
        <View
          key="discovery"
          style={{ flexDirection: wide ? "row" : "column", gap: 32 }}
        >
          <View style={{ flex: wide ? 1.8 : undefined, minWidth: 0 }}>
            {trending}
          </View>
          <View style={{ flex: wide ? 1 : undefined, minWidth: 0 }}>
            {creatorPicks}
          </View>
        </View>,
        ...Array.from({ length: Math.ceil(sections.length / 2) }, (_, row) => (
          <View
            key={`discover-row:${row}`}
            style={{ flexDirection: "row", gap: 24 }}
          >
            <View style={{ flex: 1, minWidth: 0 }}>{sections[row * 2]}</View>
            <View style={{ flex: 1, minWidth: 0 }}>
              {sections[row * 2 + 1]}
            </View>
          </View>
        )),
      ];
    } else {
      lists = blocks;
    }
    const recent = [
      ...history.map((item) => ({
        key: `history:${item.href}`,
        title: item.title,
        detail: item.detail,
        onPress: () => open(item),
      })),
      ...stockResults.slice(0, PILL_COUNT).map((stock) => ({
        key: `stock:${stock.ticker}`,
        title: stock.name,
        detail: stock.ticker,
        onPress: () => stockPick(stock),
      })),
      ...creatorResults.slice(0, PILL_COUNT).map((creator) => ({
        key: `creator:${creator.key}`,
        title: creator.title,
        detail: creator.detail,
        onPress: () => open(creator),
      })),
    ].slice(0, PILL_COUNT);
    // A compact strip keeps the workspace bottom-first: long lists push the
    // newest block off-screen, while chips stay a single row.
    if (recent.length > 0) {
      const recentList = (
        <SearchGroup
          key="recent"
          title="最近搜索"
          action="清除"
          onAction={() => setHistory([])}
        >
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            style={{ marginHorizontal: -16 }}
            contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}
          >
            {recent.map((item) => (
              <Pill key={item.key} label={item.title} onPress={item.onPress} />
            ))}
          </ScrollView>
        </SearchGroup>
      );
      if (desktop) lists.unshift(recentList);
      else lists.push(recentList);
    }
  }

  function changeValue(next: string) {
    setDraft({ source: requestedQuery, value: next });
    setSubmitFailed(false);
  }
  function submit() {
    const top = stockResults[0];
    if (!top) {
      if (query) setSubmitFailed(true);
      return;
    }
    changeValue("");
    openStock(top);
  }
  // iOS pins a glass field at the top, clear of the glass tab bar; Android and web keep
  // the field in the Dock.
  const pinnedSearch = !desktop && Platform.OS === "ios";
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const fieldContents = (
    <>
      <SymbolView
        name={{ ios: "magnifyingglass", android: "search", web: "search" }}
        size={18}
        tintColor={t.text}
      />
      <TextInput
        ref={field}
        value={value}
        onChangeText={changeValue}
        onSubmitEditing={submit}
        accessibilityLabel={text("搜索股票、创作者、投资者和动态")}
        placeholder={text("搜索股票、创作者、投资者、议员")}
        placeholderTextColor={t.secondaryOnTint}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        returnKeyType="search"
        maxLength={50}
        style={{
          flex: 1,
          height: "100%",
          paddingHorizontal: 12,
          fontSize: phone(16),
          color: t.text,
        }}
      />
      {!!value && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={text("清空搜索")}
          onPress={() => {
            changeValue("");
            field.current?.focus();
          }}
          style={{
            width: 44,
            height: 44,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <SymbolView
            name={{ ios: "xmark", android: "close", web: "close" }}
            size={14}
            tintColor={t.secondary}
          />
        </Pressable>
      )}
    </>
  );
  const { hold, release } = useDockSearch("search", {
    field: (
      <View
        style={{
          flex: 1,
          height: 46,
          flexDirection: "row",
          alignItems: "center",
          borderRadius: 23,
          borderWidth: 1,
          borderColor: t.border,
          backgroundColor: t.tint,
          paddingLeft: 14,
        }}
      >
        {fieldContents}
      </View>
    ),
    recent: (
      <RecentSearches
        history={history}
        onClear={() => setHistory([])}
        onMeasure={setRecentHeight}
      />
    ),
  });

  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  // The pinned header grows when the filter tabs appear (or shrinks when they go):
  // start the results from the top, so the first heading isn't left under the header.
  const searching = !!query;
  useEffect(() => {
    if (!pinnedSearch) return;
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [pinnedSearch, searching, headerHeight]);
  useFocusEffect(
    useCallback(() => {
      if (pinnedSearch || desktop) return;
      hold();
      return release;
    }, [desktop, hold, pinnedSearch, release]),
  );

  return (
    // The backdrop runs edge to edge, behind the status bar, as on every other screen.
    <View style={{ flex: 1, backgroundColor: t.background }}>
      <Backdrop />
      <TabScrollMarker>
        <ScrollView
          ref={scroll}
          style={{ flex: 1 }}
          // The page leaves room for the status bar itself, so the top offset stays 0
          // when the results shrink and the pinned header grows.
          contentInsetAdjustmentBehavior={pinnedSearch ? "never" : "automatic"}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets={Platform.OS === "ios"}
          contentContainerStyle={{
            paddingHorizontal: desktop ? 32 : 16,
            paddingTop: desktop
              ? insets.top + 28
              : pinnedSearch
                ? insets.top + phone(8) + headerHeight + phone(20)
                : (Platform.OS === "web" ? 16 : insets.top + 16) +
                  (query ? phone(8) + filterHeight : 0),
            paddingBottom: desktop
              ? 64
              : pinnedSearch
                ? insets.bottom + 100
                : insets.bottom + 100 + (history.length ? recentHeight : 0),
            flexGrow: 1,
            justifyContent: "flex-start",
            gap: 24,
          }}
        >
          {desktop && (
            // The Web's desktop header: a 30pt title, then a 56pt field across the page.
            <View style={{ gap: 20 }}>
              <Copy size={30} bold>
                探索
              </Copy>
              <View
                style={{
                  height: 56,
                  borderRadius: 24,
                  borderWidth: 1,
                  borderColor: t.rim,
                  backgroundColor: t.field,
                  paddingLeft: 20,
                  flexDirection: "row",
                  alignItems: "center",
                }}
              >
                {fieldContents}
              </View>
              {!!query && (
                <View style={{ maxWidth: 896 }}>
                  <Filters
                    size="sm"
                    values={FILTERS}
                    value={filter}
                    onChange={(key) => setFilter(key as Filter)}
                  />
                </View>
              )}
            </View>
          )}
          {submitFailed &&
            !catalogueLoading &&
            !market.error &&
            !stockResults.length && (
              <View accessibilityRole="alert" style={{ paddingLeft: 16 }}>
                <Copy size={14} color={t.negative}>
                  没有匹配的股票。试试股票代码，如 AAPL、BRK-B。
                </Copy>
              </View>
            )}
          {lists}
        </ScrollView>
      </TabScrollMarker>
      {pinnedSearch ? (
        <PinnedHeader height={headerHeight} onHeight={setHeaderHeight}>
          <View style={{ gap: phone(8) }}>
            <GlassView
              glassEffectStyle="regular"
              colorScheme={t.dark ? "dark" : "light"}
              style={{
                height: phone(44),
                borderRadius: phone(22),
                flexDirection: "row",
                alignItems: "center",
                paddingLeft: 14,
              }}
            >
              {fieldContents}
            </GlassView>
            {query ? (
              <Filters
                values={FILTERS}
                value={filter}
                onChange={(key) => setFilter(key as Filter)}
              />
            ) : null}
          </View>
        </PinnedHeader>
      ) : null}
      {query && !pinnedSearch && !desktop ? (
        // Pinned like every page's header tabs; results scroll underneath.
        <View
          pointerEvents="box-none"
          onLayout={(event) =>
            setFilterHeight(Math.round(event.nativeEvent.layout.height))
          }
          style={{
            position: "absolute",
            top: (Platform.OS === "web" ? 0 : insets.top) + phone(8),
            left: 16,
            right: 16,
            zIndex: 10,
          }}
        >
          <Filters
            values={FILTERS}
            value={filter}
            onChange={(key) => setFilter(key as Filter)}
          />
        </View>
      ) : null}
    </View>
  );
}
