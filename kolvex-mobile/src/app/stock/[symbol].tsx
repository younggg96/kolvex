import {
  latestQuote,
  quoteSessionLabel,
  type ChartQuote,
} from "../../lib/chartQuote";
import { useMarketPolling } from "../../lib/useMarketPolling";
// The Web's stock workspace (components/decision/StockWorkspace.tsx) at phone size:
// a pinned back button and watch star, logo and name, "ticker · exchange · currency", the watch star, the price
// with its change and New York time, then the pill tabs over the price card and panels.
import { useState } from "react";
import { Pressable, View } from "react-native";
import { SymbolView } from "expo-symbols";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { CompanyLogo } from "../../components/CompanyLogo";
import { StockContent } from "../../components/StockContent";
import { StockPriceCard } from "../../components/StockPriceCard";
import { TextLine } from "../../components/Skeletons";
import {
  Button,
  Copy,
  Failure,
  GlassIconButton,
  LoadingStatus,
  Page,
  phone,
} from "../../components/UI";
import { apiRequest } from "../../lib/http";
import { BENCHMARKS } from "../../lib/marketBenchmarks";
import { isSymbol } from "../../lib/models";
import { useTheme } from "../../lib/theme";
import { useResource } from "../../lib/useResource";
import { usePreferences } from "../../state/Preferences";
import { useWatchlist } from "../../state/Watchlist";
import { withSign } from "../../lib/format";
import { useDesktop } from "../../lib/layout";
import { useText } from "../../lib/i18n";

type StockQuote = ChartQuote & {
  name?: string;
  exchange?: string | null;
  currency?: string | null;
  change?: number | null;
};

// Prices read "$7,520.93" in both languages, as on the Web.
const money = (value: number, currency: string, _locale?: string) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
  }).format(value);

/** "11/11 16:00 EST": New York market time, the same in both languages. */
const nyTime = (seconds: number, timeOnly = false) =>
  new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    timeZoneName: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    ...(timeOnly ? {} : { month: "2-digit", day: "2-digit" }),
  })
    .format(new Date(seconds * 1000))
    .replace(",", "");

const signed = (value: number, digits = 2) =>
  withSign(value, (magnitude) => magnitude.toFixed(digits), { digits });

function WatchButton({ symbol }: { symbol: string }) {
  const t = useTheme();
  const list = useWatchlist();
  const saved = list.symbols.includes(symbol);
  return (
    <GlassIconButton
      icon={{ ios: saved ? "star.fill" : "star", android: "star", web: "star" }}
      label={saved ? `将 ${symbol} 移出自选股` : `将 ${symbol} 加入自选股`}
      selected={saved}
      tint={saved ? t.text : t.secondary}
      disabled={!list.ready || list.pending}
      onPress={() => list.toggle(symbol)}
    />
  );
}

/** The Web's WatchlistButton with its label: an outline pill reading 加入自选 / 已加入自选. */
function WatchPill({ symbol }: { symbol: string }) {
  const t = useTheme();
  const list = useWatchlist();
  const saved = list.symbols.includes(symbol);
  return (
    <Button
      selected={saved}
      disabled={!list.ready || list.pending}
      label={saved ? `将 ${symbol} 移出自选股` : `将 ${symbol} 加入自选股`}
      onPress={() => list.toggle(symbol)}
      icon={
        <SymbolView
          name={{
            ios: saved ? "star.fill" : "star",
            android: "star",
            web: "star",
          }}
          size={14}
          tintColor={saved ? t.onThumb : t.text}
        />
      }
    >
      {saved ? "已加入自选" : "加入自选"}
    </Button>
  );
}

/** The Web's PageBreadcrumb: "行情 / FTNT", the first part going back. */
function Breadcrumb({ from, symbol }: { from?: string; symbol: string }) {
  const t = useTheme();
  const watchlist = from === "watchlist";
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Pressable
        accessibilityRole="link"
        hitSlop={6}
        onPress={() =>
          router.canGoBack()
            ? router.back()
            : router.navigate(watchlist ? "/watchlist" : "/")
        }
      >
        {({ pressed }) => (
          <Copy size={13} color={pressed ? t.text : t.secondary}>
            {watchlist ? "自选股" : "行情"}
          </Copy>
        )}
      </Pressable>
      <Copy size={13} muted localize={false}>
        /
      </Copy>
      <Copy size={13} localize={false}>
        {symbol}
      </Copy>
    </View>
  );
}

export default function Stock() {
  const params = useLocalSearchParams<{
    symbol: string;
    tab?: string;
    from?: string;
  }>();
  const symbol = (
    typeof params.symbol === "string" ? params.symbol : ""
  ).toUpperCase();
  const valid = isSymbol(symbol);
  const t = useTheme();
  const { locale } = usePreferences();
  const text = useText();
  const list = useWatchlist();
  const [revision, setRevision] = useState(0);
  const benchmark = BENCHMARKS.find((item) => item.symbol === symbol);
  const q = useResource(`stock-quote:${symbol}:${revision}`, (signal) =>
    valid
      ? apiRequest<StockQuote>(`/market/quote/${encodeURIComponent(symbol)}`, {
          signal,
        })
      : Promise.reject(new Error("股票代码无效，请返回行情重新搜索。")),
  );
  useMarketPolling(q.refresh, 15_000, valid);
  const quote = q.data;
  const currency = quote?.currency || "USD";
  const name = benchmark
    ? locale === "en"
      ? benchmark.en
      : benchmark.zh
    : quote?.name || symbol;
  const up = (quote?.change ?? 0) >= 0;
  const latest = latestQuote(quote);
  const extended = latest?.session !== "regular" ? latest : null;
  const extendedChange = extended?.changePercent;
  const desktop = useDesktop();
  if (desktop)
    // The Web's StockWorkspace header at md and up: breadcrumb, logo and name with the labelled
    // watch button, then the price block with the extended-hours price beside it after a rule.
    return (
      <Page
        title={symbol || "股票详情"}
        hideTitle
        refreshing={q.loading && !!q.data}
        onRefresh={() => setRevision((v) => v + 1)}
      >
        <Stack.Screen options={{ headerShown: false }} />
        <View style={{ gap: 24 }}>
          <Breadcrumb from={params.from} symbol={symbol} />
          <View
            style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}
          >
            <CompanyLogo symbol={symbol} size={40} />
            <View style={{ flex: 1, minWidth: 0, gap: 8 }}>
              <Copy size={24} bold lines={2} localize={false}>
                {name}
              </Copy>
              <Copy size={14} muted localize={false}>
                {[symbol, quote?.exchange, currency]
                  .filter(Boolean)
                  .join(" · ")}
              </Copy>
            </View>
            {valid && <WatchPill symbol={symbol} />}
          </View>
        </View>
        {!!q.error && <Failure message={q.error} retry={q.refresh} />}
        {q.loading && !quote ? (
          <LoadingStatus>
            <View style={{ gap: 6 }}>
              <TextLine size={36} width="25%" />
              <TextLine size={14} width="18%" />
            </View>
          </LoadingStatus>
        ) : quote ? (
          <View
            style={{ flexDirection: "row", alignItems: "flex-start", gap: 32 }}
          >
            <View style={{ gap: 4 }}>
              <Copy size={36} bold localize={false}>
                {quote.current_price == null
                  ? "—"
                  : money(quote.current_price, currency, locale)}
              </Copy>
              {quote.change != null && quote.change_percent != null && (
                <Copy
                  size={14}
                  bold
                  localize={false}
                  color={up ? t.accent : t.negative}
                >
                  {`${signed(quote.change)} (${signed(quote.change_percent)}%)`}
                </Copy>
              )}
              <Copy size={12} muted localize={!quote.market_time}>
                {quote.market_time ? nyTime(quote.market_time) : "最新可用报价"}
              </Copy>
            </View>
            {extended && extended.session !== "regular" && extended.time && (
              <View
                style={{
                  gap: 8,
                  paddingLeft: 24,
                  borderLeftWidth: 1,
                  borderColor: t.border,
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "baseline",
                    gap: 8,
                  }}
                >
                  <Copy size={24} bold localize={false}>
                    {money(extended.price, currency, locale)}
                  </Copy>
                  {extendedChange != null && (
                    <Copy
                      size={13}
                      bold
                      localize={false}
                      color={extendedChange >= 0 ? t.accent : t.negative}
                    >
                      {`${signed(extendedChange)}%`}
                    </Copy>
                  )}
                </View>
                <Copy size={12} muted localize={false}>
                  {`${text(quoteSessionLabel(extended))} · ${nyTime(extended.time, true)}`}
                </Copy>
              </View>
            )}
          </View>
        ) : null}
        {!!list.error && <Failure message={list.error} />}
        {valid && (
          <StockContent
            key={`${symbol}:${revision}`}
            symbol={symbol}
            currency={currency}
            companyName={quote?.name}
            initialTab={typeof params.tab === "string" ? params.tab : undefined}
            chart={
              <StockPriceCard
                symbol={symbol}
                currency={currency}
                revision={revision}
                latest={latest}
              />
            }
          />
        )}
      </Page>
    );
  return (
    <Page
      title={symbol || "股票详情"}
      hideTitle
      refreshing={q.loading && !!q.data}
      onRefresh={() => setRevision((v) => v + 1)}
      // Back and the watch star stay pinned while the page scrolls, like a nav bar.
      floatingHeader={
        <View
          style={{
            minHeight: phone(48),
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <GlassIconButton
            icon={{
              ios: "chevron.left",
              android: "chevron_left",
              web: "chevron_left",
            }}
            label={params.from === "watchlist" ? "自选股" : "行情"}
            onPress={() =>
              router.canGoBack() ? router.back() : router.navigate("/")
            }
          />
          {valid && <WatchButton symbol={symbol} />}
        </View>
      }
    >
      <Stack.Screen options={{ headerShown: false }} />
      <View style={{ gap: 16 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <CompanyLogo symbol={symbol} size={phone(48)} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Copy size={20} bold lines={2} localize={false}>
              {name}
            </Copy>
            <Copy size={13} muted localize={false}>
              {[name === symbol ? null : symbol, quote?.exchange, currency]
                .filter(Boolean)
                .join(" · ")}
            </Copy>
          </View>
        </View>
        {!!q.error && <Failure message={q.error} retry={q.refresh} />}
        {q.loading && !quote ? (
          <LoadingStatus>
            <View style={{ gap: 6 }}>
              <TextLine size={34} width="45%" />
              <TextLine size={14} width="35%" />
            </View>
          </LoadingStatus>
        ) : quote ? (
          <View style={{ gap: 6 }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "baseline",
                flexWrap: "wrap",
                columnGap: 10,
              }}
            >
              <Copy size={34} bold localize={false}>
                {quote.current_price == null
                  ? "—"
                  : money(quote.current_price, currency, locale)}
              </Copy>
              {quote.change != null && quote.change_percent != null && (
                <Copy
                  size={16}
                  bold
                  localize={false}
                  color={up ? t.accent : t.negative}
                >
                  {`${signed(quote.change)} (${signed(quote.change_percent)}%)`}
                </Copy>
              )}
            </View>
            <Copy size={12} muted localize={!quote.market_time}>
              {quote.market_time ? nyTime(quote.market_time) : "最新可用报价"}
            </Copy>
            {extended && extended.session !== "regular" && extended.time && (
              <View
                style={{
                  alignSelf: "flex-start",
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  marginTop: 4,
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                  borderRadius: 999,
                  backgroundColor: t.wash,
                }}
              >
                <Copy size={12} muted>
                  {quoteSessionLabel(extended)}
                </Copy>
                <Copy size={13} bold localize={false}>
                  {money(extended.price, currency, locale)}
                </Copy>
                {extendedChange != null && (
                  <Copy
                    size={12}
                    bold
                    localize={false}
                    color={extendedChange >= 0 ? t.accent : t.negative}
                  >
                    {`${signed(extendedChange)}%`}
                  </Copy>
                )}
                <Copy size={12} muted localize={false}>
                  {nyTime(extended.time, true)}
                </Copy>
              </View>
            )}
          </View>
        ) : null}
        {!!list.error && <Failure message={list.error} />}
      </View>
      {valid && (
        <StockContent
          key={`${symbol}:${revision}`}
          symbol={symbol}
          currency={currency}
          companyName={quote?.name}
          initialTab={typeof params.tab === "string" ? params.tab : undefined}
          chart={
            <StockPriceCard
              symbol={symbol}
              currency={currency}
              revision={revision}
              latest={latest}
            />
          }
        />
      )}
    </Page>
  );
}
