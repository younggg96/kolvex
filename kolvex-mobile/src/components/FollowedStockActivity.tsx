// The Web's 我的关注动态 (components/decision/FollowedStockActivity.tsx), at the top of the
// Watchlist page: per followed stock, this week's published earnings dates and the last seven
// days of YouTube opinions (with direction changes), for the watchlist or held stocks.
// Matching is done here, so the public opinion endpoint never sees the account's lists.
// The scope follows ?activity=holdings, as on the Web. Rows follow the Web's two layouts:
// phones put earnings under the ticker, wide windows use one line with three columns.
import { useMemo, useState } from "react";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { holdings } from "../lib/contentApi";
import { apiRequest } from "../lib/http";
import { useContentDimensions } from "../lib/layout";
import { safeExternal } from "../lib/links";
import { calendarDays, eventTime, type MarketEvent } from "../lib/marketEvents";
import {
  loadOpinionActivity,
  opinionVideoUrl,
  recentOpinionUpdates,
  type ActivityOpinion,
} from "../lib/opinionActivity";
import { formatOpinionDateShort, opinionDay } from "../lib/opinionDates";
import { portfolioEnabled } from "../lib/productFeatures";
import { useTheme } from "../lib/theme";
import { useResource } from "../lib/useResource";
import { usePreferences } from "../state/Preferences";
import { CompanyLogo } from "./CompanyLogo";
import { Filters } from "./Content";
import { Button, Copy, Glass, LoadingStatus, Skeleton, phone } from "./UI";

const PAGE_SIZE = 4;
/** The Web's `sm` breakpoint, where a row becomes one line. */
const WIDE_ROW = 640;
const LOGO = phone(32);

type Update = ReturnType<typeof recentOpinionUpdates>[number];

export function Direction({ value }: { value: ActivityOpinion["sentiment"] }) {
  const t = useTheme();
  const label =
    value === "bullish"
      ? "看多"
      : value === "bearish"
        ? "看空"
        : value === "neutral"
          ? "中性"
          : value === "mixed"
            ? "分歧"
            : "未评估";
  return (
    <Copy
      size={13}
      bold
      color={
        value === "bullish"
          ? t.accent
          : value === "bearish"
            ? t.negative
            : t.secondary
      }
    >
      {label}
    </Copy>
  );
}

function SourceLink({ url, label }: { url: string; label: string }) {
  const safe = safeExternal(url);
  if (!safe) return null;
  return (
    <Pressable
      accessibilityRole="link"
      hitSlop={8}
      onPress={() => void Linking.openURL(safe).catch(() => {})}
      style={{ minHeight: 32, justifyContent: "center" }}
    >
      <Copy size={12}>{label}</Copy>
    </Pressable>
  );
}

function StockActivity({
  ticker,
  events,
  opinions,
}: {
  ticker: string;
  events: MarketEvent[];
  opinions: Update[];
}) {
  const t = useTheme();
  const { locale } = usePreferences();
  const english = locale === "en";
  const intl = english ? "en-US" : "zh-CN";
  const wide = useContentDimensions().width >= WIDE_ROW;
  const [open, setOpen] = useState(false);
  const columnGap = phone(wide ? 12 : 8);
  const identityWidth = phone(128);

  const identity = (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        {
          minHeight: 44,
          flexDirection: "row",
          alignItems: "center",
          gap: columnGap,
        },
        wide ? { width: identityWidth } : { flex: 1, minWidth: 0 },
      ]}
    >
      <CompanyLogo symbol={ticker} size={LOGO} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Copy bold lines={1} localize={false}>
          {ticker}
        </Copy>
      </View>
    </View>
  );
  const schedule = (
    <View
      pointerEvents="box-none"
      style={[
        { gap: phone(4) },
        wide
          ? { flex: 1, minWidth: 0 }
          : { paddingLeft: LOGO + columnGap, paddingBottom: phone(6) },
      ]}
    >
      {events.map((event) => (
        <View
          key={event.id}
          pointerEvents="box-none"
          style={{ flexDirection: "row", gap: phone(8) }}
        >
          <View pointerEvents="none" style={{ paddingTop: phone(3) }}>
            <SymbolView
              name={{ ios: "calendar", android: "event", web: "event" }}
              size={phone(15)}
              tintColor={t.secondary}
            />
          </View>
          <View pointerEvents="box-none" style={{ flexShrink: 1 }}>
            <Copy
              size={14}
              role="link"
              localize={false}
              onPress={() => {
                const url = safeExternal(event.source_url ?? "");
                if (url) void Linking.openURL(url).catch(() => {});
              }}
            >
              {english ? event.title_en : event.title}
              {"  "}
              <Copy size={12} muted localize={false}>
                {`${formatOpinionDateShort(event.event_date, intl)} · ${eventTime(event, english)} ET`}
              </Copy>
            </Copy>
          </View>
        </View>
      ))}
    </View>
  );
  const toggle = opinions.length > 0 && (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      onPress={() => setOpen((value) => !value)}
      style={({ pressed }) => ({
        minHeight: 44,
        flexDirection: "row",
        alignItems: "center",
        gap: phone(8),
        opacity: pressed ? 0.6 : 1,
      })}
    >
      {opinions.some((item) => item.reversalFrom) && (
        <Copy size={12} bold color={t.warning}>
          有观点转向
        </Copy>
      )}
      <Copy size={14} muted>{`近 7 天 ${opinions.length} 条观点`}</Copy>
      <SymbolView
        name={{
          ios: open ? "chevron.up" : "chevron.down",
          android: open ? "expand_less" : "expand_more",
          web: open ? "expand_less" : "expand_more",
        }}
        size={phone(12)}
        tintColor={t.secondary}
      />
    </Pressable>
  );

  return (
    <View>
      <View>
        {/* The stock link fills the row behind its content, so the source and opinion
            controls stay separate targets for touch and VoiceOver. */}
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={ticker}
          onPress={() =>
            router.push({
              pathname: "/stock/[symbol]",
              params: {
                symbol: ticker,
                tab: events.length ? "earnings" : "creators",
                from: "watchlist",
              },
            })
          }
          style={({ pressed }) => [
            StyleSheet.absoluteFill,
            {
              borderRadius: phone(16),
              backgroundColor: pressed ? t.wash : undefined,
            },
          ]}
        />
        <View
          pointerEvents="box-none"
          style={{
            paddingVertical: phone(4),
            paddingHorizontal: wide ? phone(8) : 0,
          }}
        >
          <View
            pointerEvents="box-none"
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: phone(12),
            }}
          >
            {identity}
            {wide && schedule}
            {toggle}
          </View>
          {!wide && events.length > 0 && schedule}
        </View>
      </View>
      {open && (
        <View
          style={{
            paddingLeft: wide
              ? phone(8) + identityWidth + phone(12)
              : LOGO + columnGap,
            paddingRight: wide ? phone(8) : 0,
            paddingBottom: phone(8),
          }}
        >
          {opinions.map(({ opinion, reversalFrom }) => {
            const source = opinionVideoUrl(opinion);
            const previous = reversalFrom && opinionVideoUrl(reversalFrom);
            return (
              <View
                key={opinion.id}
                style={{
                  borderTopWidth: StyleSheet.hairlineWidth,
                  borderTopColor: t.border,
                  paddingVertical: phone(12),
                  gap: phone(4),
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    flexWrap: "wrap",
                    alignItems: "center",
                    columnGap: phone(8),
                  }}
                >
                  <Copy size={14} bold localize={false}>
                    {opinion.channel_title || opinion.channel_id}
                  </Copy>
                  {reversalFrom ? (
                    <>
                      <Direction value={reversalFrom.sentiment} />
                      <Copy size={13} muted localize={false}>
                        →
                      </Copy>
                    </>
                  ) : null}
                  <Direction value={opinion.sentiment} />
                  <Copy size={12} muted localize={false}>
                    {formatOpinionDateShort(opinion.opinion_date, intl)}
                  </Copy>
                </View>
                <View style={{ maxWidth: 600 }}>
                  <Copy size={14} lineHeight={24} muted localize={false}>
                    {opinion.thesis || opinion.summary || ""}
                  </Copy>
                </View>
                {source || previous ? (
                  <View style={{ flexDirection: "row", gap: phone(12) }}>
                    {source ? <SourceLink url={source} label="原视频" /> : null}
                    {previous ? (
                      <SourceLink url={previous} label="此前出处" />
                    ) : null}
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

export function FollowedStockActivity({
  user,
  watchlist,
  revision,
}: {
  user: string;
  watchlist: readonly string[];
  revision: number;
}) {
  const t = useTheme();
  const { activity } = useLocalSearchParams<{ activity?: string }>();
  const scope =
    portfolioEnabled && activity === "holdings" ? "holdings" : "watchlist";
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [attempt, setAttempt] = useState(0);
  const held = useResource(
    `followed-held:${user}:${scope}:${attempt}:${revision}`,
    async (signal) => {
      if (scope !== "holdings") return [];
      const data = await holdings(user, signal);
      // Options are contracts, not stocks to follow; the Web lists equity tickers only.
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
  const symbols = scope === "holdings" ? (held.data ?? []) : watchlist;
  const enabled = symbols.length > 0;
  const [today] = useState(() => opinionDay(new Date().toISOString()));
  const [contextStart] = calendarDays(today, -34, 1);
  const [weekStart] = calendarDays(today, -6, 1);
  const [weekEnd] = calendarDays(today, 7, 1);
  const opinions = useResource(
    `followed-opinions:${contextStart}:${today}:${enabled}:${attempt}:${revision}`,
    (signal) =>
      enabled
        ? loadOpinionActivity(contextStart, today, signal)
        : Promise.resolve([] as ActivityOpinion[]),
    20_000,
    { cache: true },
  );
  const calendar = useResource(
    `followed-events:${user}:${enabled}:${attempt}:${revision}`,
    (signal) =>
      enabled
        ? apiRequest<{ events: MarketEvent[] }>("/market/events", {
            signal,
            authenticated: true,
            expectedUser: user,
          })
        : Promise.resolve({ events: [] as MarketEvent[] }),
    20_000,
    { cache: true },
  );
  const updates = useMemo(
    () => recentOpinionUpdates(opinions.data ?? [], weekStart, today),
    [opinions.data, weekStart, today],
  );
  const scopeSymbols = new Set(symbols);
  const activities = new Map<
    string,
    { opinions: Update[]; events: MarketEvent[] }
  >();
  const group = (ticker: string) => {
    let entry = activities.get(ticker);
    if (!entry) {
      entry = { opinions: [], events: [] };
      activities.set(ticker, entry);
    }
    return entry;
  };
  for (const event of calendar.data?.events ?? []) {
    if (
      event.category !== "earnings" ||
      event.status !== "published" ||
      event.event_date < today ||
      event.event_date >= weekEnd ||
      !event.source_url ||
      !/^https?:\/\//i.test(event.source_url)
    )
      continue;
    for (const ticker of new Set(event.tickers))
      if (scopeSymbols.has(ticker)) group(ticker).events.push(event);
  }
  for (const update of updates)
    if (scopeSymbols.has(update.opinion.ticker))
      group(update.opinion.ticker).opinions.push(update);
  const loading =
    (scope === "holdings" && held.loading) ||
    (enabled && (opinions.loading || calendar.loading));
  const heldError = !!held.error && !held.data;
  const opinionsError = !!opinions.error && !opinions.data;
  const calendarError = !!calendar.error && !calendar.data;
  const error = heldError || opinionsError || calendarError;
  const entries = [...activities];

  return (
    <View style={{ gap: phone(12) }}>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <Copy size={18} bold>
          我的关注动态
        </Copy>
        {portfolioEnabled ? (
          <Filters
            size="sm"
            value={scope}
            onChange={(next) => {
              router.setParams({
                activity: next === "holdings" ? "holdings" : undefined,
              });
              setLimit(PAGE_SIZE);
            }}
            values={[
              ["watchlist", "自选股"],
              ["holdings", "我的持仓"],
            ]}
          />
        ) : null}
      </View>
      <Glass style={{ paddingHorizontal: 12, paddingVertical: 8 }}>
        {loading && !entries.length ? (
          <LoadingStatus label="正在加载关注动态">
            {[0, 1].map((index) => (
              <View key={index} style={{ gap: 6, paddingVertical: 8 }}>
                <Skeleton width={64} height={16} />
                <Skeleton width="70%" height={14} />
              </View>
            ))}
          </LoadingStatus>
        ) : null}
        {error ? (
          <View
            accessibilityRole="alert"
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 8,
              paddingVertical: 6,
            }}
          >
            {heldError ? (
              <Copy size={14} color={t.warning}>
                持仓暂不可用。
              </Copy>
            ) : null}
            {opinionsError ? (
              <Copy size={14} color={t.warning}>
                博主观点暂不可用。
              </Copy>
            ) : null}
            {calendarError ? (
              <Copy size={14} color={t.warning}>
                财报日历暂不可用。
              </Copy>
            ) : null}
            <Button onPress={() => setAttempt((value) => value + 1)}>
              重试
            </Button>
          </View>
        ) : null}
        {!loading && !error && !entries.length ? (
          <View style={{ paddingVertical: 8 }}>
            <Copy size={14} muted>
              {enabled
                ? "这段时间暂无已收录的观点或财报日程。"
                : scope === "holdings"
                  ? "暂无可跟踪的股票持仓。"
                  : "添加自选股后，这里会显示相关动态。"}
            </Copy>
          </View>
        ) : null}
        {entries.slice(0, limit).map(([ticker, entry]) => (
          <StockActivity
            key={ticker}
            ticker={ticker}
            events={entry.events}
            opinions={entry.opinions}
          />
        ))}
        {entries.length > limit ? (
          <View
            style={{
              flexDirection: "row",
              justifyContent: "center",
              paddingVertical: phone(8),
            }}
          >
            <Button onPress={() => setLimit((value) => value + PAGE_SIZE)}>
              查看更多股票
            </Button>
          </View>
        ) : null}
      </Glass>
    </View>
  );
}
