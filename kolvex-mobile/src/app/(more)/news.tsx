import { useFocusEffect } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useRef, useState } from "react";
import {
  AppState,
  FlatList,
  Linking,
  Pressable,
  StyleSheet,
  View,
  type ListRenderItemInfo,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Backdrop,
  Button,
  Copy,
  Glass,
  LoadingStatus,
  Skeleton,
  phone,
  usePageLead,
} from "../../components/UI";
import { SearchPill } from "../../components/SearchPill";
import { news } from "../../lib/contentApi";
import type { NewsFeed, NewsItem } from "../../lib/contentTypes";
import { useText } from "../../lib/i18n";
import { useDesktop } from "../../lib/layout";
import { safeExternal } from "../../lib/links";
import { useTheme } from "../../lib/theme";
import { useNewsTranslations } from "../../lib/useNewsTranslations";
import { usePreferences } from "../../state/Preferences";

const PAGE_SIZE = 40;
const FEED_LIMIT = 300;
const POLL_MS = 60_000;
const HEADLINE_TIME = phone(44);
const byline = { flexDirection: "row", gap: phone(12) } as const;
const itemKey = (item: NewsItem) => item.id ?? item.uuid ?? item.link;

type NewsState = {
  items: NewsItem[];
  pending: NewsItem[];
  meta?: Pick<NewsFeed, "fetched_at" | "stale">;
};

function mergeNews(...lists: NewsItem[][]) {
  const merged = new Map<string, NewsItem>();
  for (const row of lists.flat()) merged.set(itemKey(row), row);
  return [...merged.values()]
    .sort(
      (a, b) =>
        (b.publish_time ?? 0) - (a.publish_time ?? 0) ||
        itemKey(a).localeCompare(itemKey(b)),
    )
    .slice(0, FEED_LIMIT);
}

function receive(state: NewsState, next: NewsFeed): NewsState {
  const meta = { fetched_at: next.fetched_at, stale: next.stale };
  if (!state.meta)
    return { items: mergeNews(next.articles), pending: [], meta };
  const visible = new Set(state.items.map(itemKey));
  const updates = new Map(next.articles.map((item) => [itemKey(item), item]));
  return {
    meta,
    items: state.items.map((item) => updates.get(itemKey(item)) ?? item),
    pending: mergeNews(
      state.pending,
      next.articles.filter((item) => !visible.has(itemKey(item))),
    ),
  };
}

function useNewsFeed() {
  const [state, setState] = useState<NewsState>({ items: [], pending: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const operation = useRef<AbortController | null>(null);
  const refresh = useCallback(async () => {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setLoading(true);
    try {
      const next = await news(controller.signal);
      if (controller.signal.aborted) return;
      setState((state) => receive(state, next));
      setError(false);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (operation.current === controller) {
        operation.current = null;
        if (!controller.signal.aborted) setLoading(false);
      }
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      const poll = () => {
        if (!pausedRef.current && AppState.currentState === "active")
          void refresh();
      };
      const initial = setTimeout(() => {
        if (pausedRef.current) setLoading(false);
        else poll();
      }, 0);
      const timer = setInterval(poll, POLL_MS);
      const subscription = AppState.addEventListener("change", (next) => {
        if (next === "active") poll();
      });
      return () => {
        clearTimeout(initial);
        clearInterval(timer);
        subscription.remove();
        operation.current?.abort();
        operation.current = null;
      };
    }, [refresh]),
  );
  return {
    ...state,
    loading,
    error,
    paused,
    refresh,
    togglePause: () => {
      const next = !pausedRef.current;
      pausedRef.current = next;
      setPaused(next);
      if (!next) void refresh();
    },
    reveal: () =>
      setState((state) => ({
        ...state,
        items: mergeNews(state.items, state.pending),
        pending: [],
      })),
  };
}

export default function News() {
  const { locale } = usePreferences();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  // The glass Back: the menu's pages are pushed over the tabs.
  const lead = usePageLead();
  const text = useText();
  const region = locale === "zh" ? "zh-CN" : "en-US";
  const clock = new Intl.DateTimeFormat(region, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const day = new Intl.DateTimeFormat(region, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [linkError, setLinkError] = useState(false);
  const feed = useNewsFeed();
  const list = useRef<FlatList<NewsItem>>(null);
  const [atEnd, setAtEnd] = useState(false);
  const desktop = useDesktop();
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase().replace(/^\$/, "");
  // While searching, translate every loaded headline so Chinese keywords can match too.
  const translations = useNewsTranslations(
    (needle ? feed.items : feed.items.slice(0, limit))
      .filter((item) => !item.title_zh)
      .map((item) => item.title),
    locale,
  );
  const matches = needle
    ? feed.items.filter((item) =>
        [item.title, item.title_zh ?? "", translations.title(item.title) ?? ""]
          .join("\n")
          .toLowerCase()
          .includes(needle),
      )
    : feed.items;
  const visible = matches.slice(0, limit);
  const refreshError = feed.error || !!feed.meta?.stale;
  const currentTime = feed.meta?.fetched_at
    ? new Date(feed.meta.fetched_at)
    : null;
  const updated =
    currentTime && Number.isFinite(currentTime.getTime())
      ? clock.format(currentTime)
      : "—";
  const controlSize = phone(36);

  function render({ item, index }: ListRenderItemInfo<NewsItem>) {
    const time = item.publish_time ? new Date(item.publish_time * 1000) : null;
    const date = time ? day.format(time) : text("日期未知");
    const previous = visible[index - 1]?.publish_time;
    const previousDate = previous
      ? day.format(new Date(previous * 1000))
      : text("日期未知");
    const title =
      locale === "zh"
        ? item.title_zh || translations.title(item.title) || item.title
        : item.title;
    const url = safeExternal(item.link);
    return (
      <View
        style={[
          styles.row,
          { borderColor: t.border },
          desktop && { paddingHorizontal: 8 },
        ]}
      >
        {(index === 0 || date !== previousDate) && (
          <Copy size={12} muted localize={false}>
            {date}
          </Copy>
        )}
        <View style={byline}>
          <View style={{ width: HEADLINE_TIME, paddingTop: phone(2) }}>
            <Copy size={12} muted localize={false}>
              {time ? clock.format(time) : "—"}
            </Copy>
          </View>
          <Pressable
            accessibilityRole={url ? "link" : undefined}
            accessibilityLabel={
              url ? `${title} ${text("（原文，新标签页）")}` : title
            }
            disabled={!url}
            onPress={() => {
              if (url)
                void Linking.openURL(url)
                  .then(() => setLinkError(false))
                  .catch(() => setLinkError(true));
            }}
            style={({ pressed }) => ({
              flex: 1,
              minWidth: 0,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Copy size={14} lineHeight={23} localize={false}>
              {title}
            </Copy>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    // Full screen: the feed sits straight on the backdrop, no card or rounded edges.
    <View style={{ flex: 1, backgroundColor: t.background }}>
      <Backdrop />
      <View style={{ flex: 1, paddingTop: insets.top }}>
        <View
          style={{
            flex: 1,
            paddingHorizontal: desktop ? 32 : phone(16),
            paddingVertical: desktop ? 24 : 0,
            position: "relative",
          }}
        >
          {lead}
          {/* Desktop: the Web's list card holds the toolbar and the feed. */}
          <Shell desktop={desktop}>
            {desktop ? (
              <View style={[styles.deskToolbar, { borderColor: t.border }]}>
                <SearchPill
                  compact
                  width={384}
                  autoCapitalize="none"
                  value={query}
                  onChange={(value) => {
                    setQuery(value);
                    setLimit(PAGE_SIZE);
                  }}
                  placeholder="搜索快讯关键词或股票代码"
                />
                <View style={styles.deskActions}>
                  {feed.loading && !feed.meta ? (
                    <Skeleton height={12} width={112} />
                  ) : (
                    <Copy size={12} muted>
                      {`${feed.items.length} 条快讯 · ${updated}`}
                    </Copy>
                  )}
                  <Copy size={12} muted>
                    {translations.pending > 0
                      ? "正在切换为中文…"
                      : refreshError
                        ? "更新异常"
                        : feed.paused
                          ? "已暂停"
                          : "自动更新 · 60秒"}
                  </Copy>
                  <Button
                    size="sm"
                    onPress={feed.togglePause}
                    icon={
                      <SymbolView
                        name={
                          feed.paused
                            ? {
                                ios: "play.fill",
                                android: "play_arrow",
                                web: "play_arrow",
                              }
                            : {
                                ios: "pause.fill",
                                android: "pause",
                                web: "pause",
                              }
                        }
                        size={13}
                        tintColor={t.text}
                      />
                    }
                  >
                    {feed.paused ? "继续" : "暂停"}
                  </Button>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={text("刷新新闻")}
                    accessibilityState={{ disabled: feed.loading }}
                    disabled={feed.loading}
                    onPress={() => void feed.refresh()}
                    style={({ pressed }) => [
                      styles.center,
                      {
                        width: 36,
                        height: 36,
                        opacity: feed.loading ? 0.4 : pressed ? 0.6 : 1,
                      },
                    ]}
                  >
                    <SymbolView
                      name={{
                        ios: "arrow.clockwise",
                        android: "refresh",
                        web: "refresh",
                      }}
                      size={16}
                      tintColor={t.secondary}
                    />
                  </Pressable>
                </View>
              </View>
            ) : (
              <View style={[styles.toolbar, { borderColor: t.border }]}>
                <View style={[styles.toolbarText, byline]}>
                  {feed.loading && !feed.meta ? (
                    <Skeleton height={phone(12)} width={phone(100)} />
                  ) : (
                    <Copy size={12} muted>{`${feed.items.length} 条快讯`}</Copy>
                  )}
                  <Copy size={12} muted>
                    更新于 {updated}
                  </Copy>
                </View>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: phone(8),
                  }}
                >
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={text(feed.paused ? "继续" : "暂停")}
                    accessibilityState={{ selected: feed.paused }}
                    hitSlop={6}
                    onPress={feed.togglePause}
                    style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
                  >
                    <Glass
                      style={[
                        styles.center,
                        {
                          width: controlSize,
                          height: controlSize,
                          borderRadius: 999,
                        },
                      ]}
                    >
                      <SymbolView
                        name={
                          feed.paused
                            ? {
                                ios: "play.fill",
                                android: "play_arrow",
                                web: "play_arrow",
                              }
                            : {
                                ios: "pause.fill",
                                android: "pause",
                                web: "pause",
                              }
                        }
                        size={phone(14)}
                        tintColor={t.text}
                      />
                    </Glass>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={text("刷新新闻")}
                    accessibilityState={{ disabled: feed.loading }}
                    disabled={feed.loading}
                    hitSlop={6}
                    onPress={() => void feed.refresh()}
                    style={({ pressed }) => [
                      styles.center,
                      {
                        width: controlSize,
                        height: controlSize,
                        opacity: feed.loading ? 0.4 : pressed ? 0.6 : 1,
                      },
                    ]}
                  >
                    <SymbolView
                      name={{
                        ios: "arrow.clockwise",
                        android: "refresh",
                        web: "refresh",
                      }}
                      size={phone(16)}
                      tintColor={t.secondary}
                    />
                  </Pressable>
                </View>
              </View>
            )}
            {!!needle && (
              <View style={[styles.status, { borderColor: t.border }]}>
                <Copy size={12} muted>
                  {`${feed.items.length} 条中匹配 ${matches.length} 条`}
                </Copy>
              </View>
            )}
            {refreshError && (
              <View
                style={[styles.status, { borderColor: t.border }]}
                accessibilityLiveRegion="polite"
              >
                <Copy size={14}>更新失败，正在显示最近可用的快讯。</Copy>
              </View>
            )}
            {translations.failed > 0 && translations.pending === 0 && (
              <View
                style={[styles.status, { borderColor: t.border }]}
                accessibilityLiveRegion="polite"
              >
                <View style={{ flex: 1 }}>
                  <Copy size={12} muted>
                    部分快讯暂未翻译，已保留原文。
                  </Copy>
                </View>
                <Copy role="link" onPress={translations.retry} size={12} muted>
                  重试
                </Copy>
              </View>
            )}
            {linkError && (
              <View style={[styles.status, { borderColor: t.border }]}>
                <Copy size={12} muted>
                  无法打开来源链接，请稍后重试。
                </Copy>
              </View>
            )}
            <FlatList
              ref={list}
              data={visible}
              keyExtractor={itemKey}
              renderItem={render}
              style={{ flex: 1 }}
              contentContainerStyle={{ paddingBottom: desktop ? 16 : 90 + 64 }}
              // "Show more" appears only once the reader reaches the end of the list.
              scrollEventThrottle={100}
              onScroll={(event) => {
                const { contentOffset, contentSize, layoutMeasurement } =
                  event.nativeEvent;
                setAtEnd(
                  contentOffset.y + layoutMeasurement.height >=
                    contentSize.height - 120,
                );
              }}
              ListEmptyComponent={
                feed.loading && !feed.meta ? (
                  <LoadingStatus>
                    {Array.from({ length: 8 }, (_, index) => (
                      <View
                        key={index}
                        style={[styles.row, { borderColor: t.border }]}
                      >
                        <View style={byline}>
                          <Skeleton height={phone(14)} width={HEADLINE_TIME} />
                          <View style={{ flex: 1, gap: phone(8) }}>
                            <Skeleton height={phone(16)} />
                            {index % 3 !== 2 && (
                              <Skeleton height={phone(16)} width="65%" />
                            )}
                          </View>
                        </View>
                      </View>
                    ))}
                  </LoadingStatus>
                ) : needle && feed.items.length > 0 ? (
                  <View style={styles.empty}>
                    <Copy size={14} muted>
                      没有匹配的快讯。
                    </Copy>
                  </View>
                ) : (
                  <View style={styles.empty}>
                    <SymbolView
                      name={{
                        ios: "newspaper",
                        android: "newspaper",
                        web: "newspaper",
                      }}
                      size={phone(24)}
                      tintColor={t.secondary}
                    />
                    <Copy size={14} bold>
                      {feed.error ? "新闻暂不可用" : "暂无快讯"}
                    </Copy>
                    <Button size="sm" onPress={() => void feed.refresh()}>
                      重试
                    </Button>
                  </View>
                )
              }
            />
            {feed.pending.length > 0 && (
              // Floats centered under the toolbar, over the feed.
              <View
                pointerEvents="box-none"
                style={[
                  styles.floating,
                  { top: desktop ? 16 + 48 + 10 : phone(52) + phone(10) },
                ]}
              >
                <FloatingPill
                  icon={{
                    ios: "arrow.up",
                    android: "arrow_upward",
                    web: "arrow_upward",
                  }}
                  onPress={() => {
                    feed.reveal();
                    setLimit(PAGE_SIZE);
                    list.current?.scrollToOffset({ offset: 0 });
                  }}
                  label={`查看 ${feed.pending.length} 条新消息`}
                />
              </View>
            )}
            {atEnd && visible.length < matches.length && (
              // Floats centered above the tab bar.
              <View
                pointerEvents="box-none"
                style={[
                  styles.floating,
                  { bottom: desktop ? 24 : insets.bottom + phone(36) },
                ]}
              >
                <FloatingPill
                  icon={{
                    ios: "arrow.down",
                    android: "arrow_downward",
                    web: "arrow_downward",
                  }}
                  onPress={() => setLimit((limit) => limit + PAGE_SIZE)}
                  label="显示更多快讯"
                />
              </View>
            )}
          </Shell>
        </View>
      </View>
    </View>
  );
}

/** Desktop: the Web's ListCard around the toolbar and feed; on phones the feed stays full-bleed. */
function Shell({
  desktop,
  children,
}: {
  desktop: boolean;
  children: React.ReactNode;
}) {
  if (!desktop) return <View style={{ flex: 1 }}>{children}</View>;
  return (
    <Glass
      clear
      style={{ flex: 1, padding: 16, paddingBottom: 0, overflow: "hidden" }}
    >
      {children}
    </Glass>
  );
}

/** A centered glass pill that floats over the feed. */
function FloatingPill({
  icon,
  onPress,
  label,
}: {
  icon: { ios: string; android: string; web: string };
  onPress: () => void;
  label: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: phone(8),
          height: 36,
          paddingHorizontal: 16,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: t.rim,
          // Opaque enough that the headlines underneath don't show through the label.
          backgroundColor: t.dark ? "#1C1D1F" : "#FFFFFF",
          shadowColor: "#000",
          shadowOpacity: 0.3,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 4 },
        }}
      >
        <SymbolView name={icon as never} size={14} tintColor={t.text} />
        <Copy size={14} bold>
          {label}
        </Copy>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  floating: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 10,
  },
  center: { justifyContent: "center", alignItems: "center" },
  toolbar: {
    minHeight: phone(52),
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: phone(8),
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  deskToolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  deskActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flexShrink: 0,
  },
  toolbarText: {
    flex: 1,
    flexWrap: "wrap",
    alignItems: "center",
    rowGap: phone(4),
  },
  status: {
    paddingHorizontal: 16,
    paddingVertical: phone(8),
    flexDirection: "row",
    alignItems: "center",
    gap: phone(8),
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  row: {
    paddingHorizontal: 16,
    paddingVertical: phone(10),
    gap: phone(8),
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  empty: { alignItems: "center", paddingVertical: phone(64), gap: phone(12) },
});
