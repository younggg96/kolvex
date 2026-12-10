// The review page's two creator views: the Web's CreatorOpinionRanking (博主排行, directional
// hit rate over 5 / 20 sessions) and CreatorOpinionsReview (单个博主: a creator's stocks and
// the move since their latest call, or their settled 5 / 20 session calls). Like the Web's
// phone layout, creators are a scrolling chip strip; the Web's searchable creator list is
// desktop-only. Differences: ⓘ notes expand in place, filters are Liquid Glass segments.
import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Filters } from "./Content";
import { CompanyLogo } from "./CompanyLogo";
import {
  CreatorAvatar,
  Info,
  SentimentBadge,
  Text,
  VideoLink,
  useReview,
} from "./ReviewParts";
import {
  Button,
  Copy,
  Failure,
  Glass,
  LoadingStatus,
  Skeleton,
  phone,
} from "./UI";
import { formatOpinionDate } from "../lib/opinionDates";
import { outcomeTone, signedPercent } from "../lib/opinionOutcome";
import {
  callDirection,
  creatorStocks,
  horizonLabel,
  rankedCreators,
  rankingDirection,
  type CreatorOpinion,
  type CreatorStock,
  type CreatorStockFilter,
  type CreatorStockSort,
  type RankingHorizon,
  type ReviewCreator,
} from "../lib/opinionReview";
import {
  readReviewCreatorOpinions,
  readReviewCreators,
} from "../lib/opinionReviewApi";
import { useTheme } from "../lib/theme";
import { useResource } from "../lib/useResource";

const LIST_STEP = 20;

/** Both creator views read the same list; one cached resource, polled while it builds. */
function useReviewCreators() {
  const resource = useResource("review-creators", readReviewCreators, 70_000, {
    cache: true,
  });
  const building = !!resource.data && "building" in resource.data;
  const { refresh } = resource;
  useEffect(() => {
    if (!building) return;
    const timer = setTimeout(refresh, 5000);
    return () => clearTimeout(timer);
  }, [building, refresh, resource.data]);
  const data =
    resource.data && !("building" in resource.data) ? resource.data : undefined;
  return { ...resource, data, building };
}

function toneColor(t: ReturnType<typeof useTheme>, value: number) {
  const tone = outcomeTone(value);
  return tone === "positive"
    ? t.accent
    : tone === "negative"
      ? t.negative
      : t.text;
}

/** 博主排行: creators by directional hit rate; tap one to open their settled calls. */
export function CreatorRanking({
  horizon,
  onHorizon,
  onCreator,
}: {
  horizon: RankingHorizon;
  onHorizon: (horizon: RankingHorizon) => void;
  onCreator: (channelId: string) => void;
}) {
  const t = useTheme();
  const { t: rt, intl } = useReview();
  const [showAll, setShowAll] = useState(false);
  const { data, loading, error, refresh, building } = useReviewCreators();
  const min = data?.min_ranking_sample;
  const rows = data && min !== undefined ? rankedCreators(data, horizon) : [];
  const percent = new Intl.NumberFormat(intl, {
    style: "percent",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return (
    <View style={{ gap: 12 }}>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 4,
          }}
        >
          <Text size={18} bold>
            {rt("youtubeOpinions.review.rankingRate")}
          </Text>
          {min !== undefined ? (
            <Info label={rt("youtubeOpinions.review.howLabel")}>
              {rt("youtubeOpinions.review.rankingHow", { min: String(min) })}
            </Info>
          ) : null}
        </View>
        <Filters
          size="sm"
          value={horizon}
          onChange={(value) => onHorizon(value as RankingHorizon)}
          values={[
            ["5", horizonLabel(5, rt)],
            ["20", horizonLabel(20, rt)],
          ]}
        />
      </View>
      <Glass style={{ paddingHorizontal: 12, paddingVertical: 4 }}>
        {(loading && !data) || building ? (
          <LoadingStatus>
            {[0, 1, 2].map((index) => (
              <View key={index} style={{ paddingVertical: 12 }}>
                <Skeleton height={40} />
              </View>
            ))}
          </LoadingStatus>
        ) : min === undefined ? (
          <View style={{ paddingVertical: 12 }}>
            <Failure
              message={rt("youtubeOpinions.review.rankingFailed")}
              retry={refresh}
            />
          </View>
        ) : rows.length === 0 ? (
          <View style={{ paddingVertical: 12 }}>
            <Text muted>{rt("youtubeOpinions.review.rankingEmpty")}</Text>
          </View>
        ) : (
          <>
            {!rows.some((row) => row.rate !== null) ? (
              <View style={{ paddingVertical: 8 }}>
                <Text muted>
                  {rt("youtubeOpinions.review.rankingNoEligible", {
                    min: String(min),
                  })}
                </Text>
              </View>
            ) : null}
            {(showAll ? rows : rows.slice(0, 10)).map(
              ({ creator, counts, total, rate }, index) => {
                const name = creator.channel_title || creator.channel_id;
                return (
                  <Pressable
                    key={creator.channel_id}
                    accessibilityRole="button"
                    onPress={() => onCreator(creator.channel_id)}
                    style={({ pressed }) => ({
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                      minHeight: 64,
                      paddingVertical: 10,
                      borderTopWidth: index ? 1 : 0,
                      borderTopColor: t.border,
                      opacity: pressed ? 0.6 : 1,
                    })}
                  >
                    <View style={{ width: 22, alignItems: "center" }}>
                      <Text size={12} muted>
                        {rate === null ? "—" : String(index + 1)}
                      </Text>
                    </View>
                    <CreatorAvatar
                      name={name}
                      url={creator.channel_avatar_url}
                      size={32}
                    />
                    <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                      <Text bold>{name}</Text>
                      <View
                        style={{
                          flexDirection: "row",
                          flexWrap: "wrap",
                          columnGap: 8,
                        }}
                      >
                        <Text size={12} color={t.accent}>
                          {rt("youtubeOpinions.review.rankingHits", {
                            count: String(counts.match),
                          })}
                        </Text>
                        <Text size={12} color={t.negative}>
                          {rt("youtubeOpinions.review.rankingMisses", {
                            count: String(counts.against),
                          })}
                        </Text>
                        <Text size={12} muted>
                          {rt("youtubeOpinions.review.rankingFlat", {
                            count: String(counts.flat),
                          })}
                        </Text>
                      </View>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text size={rate === null ? 12 : 18} bold>
                        {rate === null
                          ? rt("youtubeOpinions.review.tooFew")
                          : percent.format(rate)}
                      </Text>
                      <Text size={12} muted>
                        {rt("youtubeOpinions.review.rankingSample", {
                          count: String(total),
                        })}
                      </Text>
                    </View>
                    <SymbolView
                      name={{
                        ios: "chevron.right",
                        android: "chevron_right",
                        web: "chevron_right",
                      }}
                      size={12}
                      tintColor={t.secondary}
                    />
                  </Pressable>
                );
              },
            )}
            {!showAll && rows.length > 10 ? (
              <View style={{ paddingVertical: 10 }}>
                <Button onPress={() => setShowAll(true)}>
                  {rt("youtubeOpinions.review.rankingShowAll")}
                </Button>
              </View>
            ) : null}
          </>
        )}
      </Glass>
      {data ? (
        <Text size={12} muted>
          {[
            rt("youtubeOpinions.review.asOf", {
              date: formatOpinionDate(data.as_of, intl),
            }),
            data.refreshing ? rt("youtubeOpinions.review.refreshing") : "",
            error ? rt("youtubeOpinions.review.rankingFailed") : "",
          ]
            .filter(Boolean)
            .join(" ")}
        </Text>
      ) : null}
    </View>
  );
}

/** 与观点一致 / 相反 / 基本持平: the stock's own move against the call's direction. */
function TrendTag({ direction }: { direction: "match" | "against" | "flat" }) {
  const t = useTheme();
  const { t: rt } = useReview();
  const color =
    direction === "match"
      ? t.accent
      : direction === "against"
        ? t.negative
        : t.secondary;
  return (
    <View
      style={{
        paddingHorizontal: 6,
        paddingVertical: 1,
        borderRadius: 4,
        backgroundColor: direction === "flat" ? t.tint : `${color}1A`,
      }}
    >
      <Text size={11} bold color={color}>
        {rt(
          direction === "match"
            ? "youtubeOpinions.review.trendMatch"
            : direction === "against"
              ? "youtubeOpinions.review.trendAgainst"
              : "youtubeOpinions.review.trendFlat",
        )}
      </Text>
    </View>
  );
}

/** The stock's change since one call, with the session count and the benchmark beside it. */
function SinceFigure({
  call,
  benchmark,
}: {
  call: CreatorOpinion;
  benchmark: string;
}) {
  const t = useTheme();
  const { t: rt } = useReview();
  const since = call.latest;
  if (!since)
    return (
      <Text size={12} muted>
        {rt("youtubeOpinions.review.sinceMissing")}
      </Text>
    );
  return (
    <View style={{ alignItems: "flex-end" }}>
      <Text size={15} bold color={toneColor(t, since.return_pct)}>
        {rt("youtubeOpinions.review.actualMove", {
          value: signedPercent(since.return_pct),
        })}
      </Text>
      <Text size={11} muted>
        {rt("youtubeOpinions.review.sinceSessions", {
          days: String(since.sessions),
        })}
      </Text>
      {call.ticker !== benchmark && since.benchmark_return_pct != null ? (
        <Text size={11} muted>
          {rt("youtubeOpinions.review.sinceMarket", {
            benchmark,
            value: signedPercent(since.benchmark_return_pct),
          })}
        </Text>
      ) : null}
    </View>
  );
}

function openStock(ticker: string) {
  router.push({ pathname: "/stock/[symbol]", params: { symbol: ticker } });
}

/** One call inside an expanded stock: date, direction, move since, and 5 / 20 day moves. */
function CallRow({
  call,
  horizons,
  benchmark,
  first,
}: {
  call: CreatorOpinion;
  horizons: number[];
  benchmark: string;
  first: boolean;
}) {
  const t = useTheme();
  const { t: rt, intl } = useReview();
  const reached = horizons.filter((days) => call.horizons[String(days)]);
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        paddingVertical: 10,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: t.border,
      }}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 6,
          }}
        >
          <Text size={12} muted>
            {formatOpinionDate(call.published_at ?? call.entry_date, intl)}
          </Text>
          <SentimentBadge sentiment={call.sentiment} />
          {call.latest ? (
            <TrendTag
              direction={callDirection(call.sentiment, call.latest.return_pct)}
            />
          ) : null}
        </View>
        {reached.length ? (
          <View
            style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 12 }}
          >
            {reached.map((days) => {
              const move = call.horizons[String(days)];
              return (
                <View key={days} style={{ flexDirection: "row", gap: 4 }}>
                  <Text size={11} muted>
                    {horizonLabel(days, rt)}
                  </Text>
                  <Text size={11} color={toneColor(t, move.return_pct)}>
                    {signedPercent(move.return_pct)}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : null}
      </View>
      <SinceFigure call={call} benchmark={benchmark} />
      <VideoLink url={call.video_url} />
    </View>
  );
}

function StockRow({
  stock,
  horizons,
  benchmark,
  first,
}: {
  stock: CreatorStock;
  horizons: number[];
  benchmark: string;
  first: boolean;
}) {
  const t = useTheme();
  const { t: rt, intl } = useReview();
  const [open, setOpen] = useState(false);
  const call = stock.latest;
  const split =
    stock.calls.length > 1 && stock.bullish > 0 && stock.bearish > 0
      ? ` (${rt("youtubeOpinions.review.mentionSplit", {
          bullish: String(stock.bullish),
          bearish: String(stock.bearish),
        })})`
      : "";
  return (
    <View style={{ borderTopWidth: first ? 0 : 1, borderTopColor: t.border }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((value) => !value)}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          paddingVertical: 12,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <CompanyLogo symbol={stock.ticker} size={phone(32)} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 6,
            }}
          >
            <Text bold>{stock.ticker}</Text>
            <SentimentBadge sentiment={call.sentiment} />
            {call.latest ? (
              <TrendTag
                direction={callDirection(
                  call.sentiment,
                  call.latest.return_pct,
                )}
              />
            ) : null}
          </View>
          <Text size={12} muted>
            {`${formatOpinionDate(call.published_at ?? call.entry_date, intl)} · ${rt(
              "youtubeOpinions.review.mentions",
              { count: String(stock.calls.length) },
            )}${split}`}
          </Text>
        </View>
        <SinceFigure call={call} benchmark={benchmark} />
        <SymbolView
          name={{
            ios: open ? "chevron.up" : "chevron.down",
            android: open ? "expand_less" : "expand_more",
            web: open ? "expand_less" : "expand_more",
          }}
          size={11}
          tintColor={t.secondary}
        />
      </Pressable>
      {open ? (
        <View
          style={{
            marginBottom: 8,
            marginLeft: 8,
            paddingHorizontal: 12,
            paddingVertical: 2,
            borderRadius: 12,
            backgroundColor: t.tint,
          }}
        >
          {stock.calls.map((item, index) => (
            <CallRow
              key={item.id}
              call={item}
              horizons={horizons}
              benchmark={benchmark}
              first={index === 0}
            />
          ))}
          <View style={{ paddingVertical: 8 }}>
            <Copy
              size={12}
              bold
              role="link"
              localize={false}
              onPress={() => openStock(stock.ticker)}
            >
              {rt("youtubeOpinions.review.stockPage", { ticker: stock.ticker })}
            </Copy>
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** A creator's settled 5 / 20 session calls, filterable by hit, miss and flat. */
function FixedHorizonCalls({
  opinions,
  horizon,
}: {
  opinions: CreatorOpinion[];
  horizon: RankingHorizon;
}) {
  const t = useTheme();
  const { t: rt, intl } = useReview();
  const [filter, setFilter] = useState<"all" | "match" | "against" | "flat">(
    "all",
  );
  const [shown, setShown] = useState(LIST_STEP);
  const calls = useMemo(
    () =>
      opinions.flatMap((call) => {
        const move = call.horizons[horizon];
        if (!move) return [];
        const result = rankingDirection(call.sentiment, move.return_pct);
        return filter === "all" || filter === result
          ? [{ call, move, result }]
          : [];
      }),
    [opinions, horizon, filter],
  );
  return (
    <View style={{ gap: 8 }}>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 8,
        }}
      >
        <Filters
          size="sm"
          value={filter}
          onChange={(value) => {
            setFilter(value as typeof filter);
            setShown(LIST_STEP);
          }}
          values={[
            ["all", rt("youtubeOpinions.review.viewAll")],
            ["match", rt("youtubeOpinions.review.rankingHit")],
            ["against", rt("youtubeOpinions.review.rankingMiss")],
            ["flat", rt("youtubeOpinions.review.trendFlat")],
          ]}
        />
        <Text size={12} muted>
          {rt("youtubeOpinions.review.sample", { count: String(calls.length) })}
        </Text>
      </View>
      {calls.length === 0 ? (
        <Text muted>{rt("youtubeOpinions.review.rankingNoCalls")}</Text>
      ) : (
        calls.slice(0, shown).map(({ call, move, result }, index) => (
          <View
            key={call.id}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              paddingVertical: 10,
              borderTopWidth: index ? 1 : 0,
              borderTopColor: t.border,
            }}
          >
            <CompanyLogo symbol={call.ticker} size={phone(32)} />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <View
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Copy
                  size={14}
                  bold
                  role="link"
                  localize={false}
                  onPress={() => openStock(call.ticker)}
                >
                  {call.ticker}
                </Copy>
                <SentimentBadge sentiment={call.sentiment} />
                <TrendTag direction={result} />
              </View>
              <Text size={12} muted>
                {formatOpinionDate(call.published_at ?? call.entry_date, intl)}
              </Text>
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <Text
                size={14}
                bold
                color={
                  result === "flat"
                    ? undefined
                    : move.return_pct > 0
                      ? t.accent
                      : t.negative
                }
              >
                {result === "flat"
                  ? rt("youtubeOpinions.review.actualFlat")
                  : rt(
                      move.return_pct > 0
                        ? "youtubeOpinions.review.actualUp"
                        : "youtubeOpinions.review.actualDown",
                      { value: `${Math.abs(move.return_pct).toFixed(1)}%` },
                    )}
              </Text>
              <Text size={11} muted>
                {horizonLabel(Number(horizon), rt)}
              </Text>
            </View>
            <VideoLink url={call.video_url} />
          </View>
        ))
      )}
      {shown < calls.length ? (
        <Button onPress={() => setShown(shown + LIST_STEP)}>
          {rt("youtubeOpinions.review.showMore")}
        </Button>
      ) : null}
    </View>
  );
}

function CreatorStocks({
  channelId,
  horizon,
  onHorizon,
}: {
  channelId: string;
  horizon: RankingHorizon | null;
  onHorizon: (horizon: RankingHorizon | null) => void;
}) {
  const { t: rt, intl } = useReview();
  const [sort, setSort] = useState<CreatorStockSort>("recent");
  const [filter, setFilter] = useState<CreatorStockFilter>("all");
  const [shown, setShown] = useState(LIST_STEP);
  const resource = useResource(
    `review-creator:${channelId}`,
    (signal) => readReviewCreatorOpinions(channelId, signal),
    70_000,
    { cache: true },
  );
  const data = resource.data;
  const stocks = useMemo(
    () => creatorStocks(data?.opinions ?? [], sort, filter),
    [data, sort, filter],
  );
  if (!data)
    return resource.loading ? (
      <LoadingStatus>
        <Skeleton height={96} radius={16} />
        <Skeleton height={240} radius={16} />
      </LoadingStatus>
    ) : (
      <Failure
        message={rt("youtubeOpinions.review.creatorListFailed")}
        retry={resource.refresh}
      />
    );
  const name = data.channel_title || channelId;
  return (
    <View style={{ gap: 12 }}>
      <Glass style={{ padding: 14, gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <CreatorAvatar name={name} url={data.channel_avatar_url} size={40} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                alignItems: "center",
                gap: 4,
              }}
            >
              <Text size={16} bold>
                {name}
              </Text>
              <Info label={rt("youtubeOpinions.review.howLabel")}>
                {horizon
                  ? rt("youtubeOpinions.review.rankingDetailHow")
                  : rt("youtubeOpinions.review.creatorListHow", {
                      benchmark: data.benchmark,
                    })}
              </Info>
            </View>
            <Text size={12} muted>
              {rt("youtubeOpinions.review.creatorListMeta", {
                count: String(data.total),
                stocks: String(data.stocks.length),
              })}
            </Text>
          </View>
          <Copy
            size={12}
            bold
            role="link"
            localize={false}
            onPress={() =>
              router.push({
                pathname: "/creator/[platform]/[id]",
                params: { platform: "youtube", id: channelId },
              })
            }
          >
            {rt("youtubeOpinions.review.creatorProfileLink")}
          </Copy>
        </View>
        <Filters
          size="sm"
          value={horizon ?? "since"}
          onChange={(value) =>
            onHorizon(value === "since" ? null : (value as RankingHorizon))
          }
          values={[
            ["since", rt("youtubeOpinions.review.sinceLabel")],
            ["5", horizonLabel(5, rt)],
            ["20", horizonLabel(20, rt)],
          ]}
        />
        {horizon ? (
          <FixedHorizonCalls
            key={horizon}
            opinions={data.opinions}
            horizon={horizon}
          />
        ) : data.total === 0 ? (
          <Text muted>{rt("youtubeOpinions.review.creatorEmpty")}</Text>
        ) : (
          <>
            <Filters
              size="sm"
              value={filter}
              onChange={(next) => {
                setFilter(next as CreatorStockFilter);
                setShown(LIST_STEP);
              }}
              values={[
                ["all", rt("youtubeOpinions.review.allStocks")],
                ["bullish", rt("youtubeOpinions.review.bullish")],
                ["bearish", rt("youtubeOpinions.review.bearish")],
              ]}
            />
            <Filters
              size="sm"
              value={sort}
              onChange={(next) => {
                setSort(next as CreatorStockSort);
                setShown(LIST_STEP);
              }}
              values={[
                ["recent", rt("youtubeOpinions.review.sortRecent")],
                ["mentions", rt("youtubeOpinions.review.sortMentions")],
                ["move", rt("youtubeOpinions.review.sortMove")],
              ]}
            />
            {stocks.length === 0 ? (
              <Text muted>{rt("youtubeOpinions.review.stocksEmpty")}</Text>
            ) : (
              <View>
                {stocks.slice(0, shown).map((stock, index) => (
                  <StockRow
                    key={stock.ticker}
                    stock={stock}
                    horizons={data.horizons}
                    benchmark={data.benchmark}
                    first={index === 0}
                  />
                ))}
              </View>
            )}
            {shown < stocks.length ? (
              <Button onPress={() => setShown((value) => value + LIST_STEP)}>
                {rt("youtubeOpinions.review.showMoreStocks")}
              </Button>
            ) : null}
          </>
        )}
      </Glass>
      <Text size={12} muted>
        {`${rt("youtubeOpinions.review.asOf", { date: formatOpinionDate(data.as_of, intl) })} ${rt("youtubeOpinions.review.disclaimer")}`}
      </Text>
    </View>
  );
}

/** The Web's phone CreatorStrip: creators as one scrolling row of avatar chips. */
function CreatorStrip({
  creators,
  selected,
  onSelect,
}: {
  creators: ReviewCreator[];
  selected: string;
  onSelect: (channelId: string) => void;
}) {
  const t = useTheme();
  const { t: rt } = useReview();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityLabel={rt("youtubeOpinions.review.creatorsLabel")}
      contentContainerStyle={{ gap: 6 }}
    >
      {creators.map((creator) => {
        const name = creator.channel_title || creator.channel_id;
        const active = creator.channel_id === selected;
        return (
          <Pressable
            key={creator.channel_id}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(creator.channel_id)}
            style={({ pressed }) => ({
              maxWidth: 176,
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingVertical: 4,
              paddingLeft: 4,
              paddingRight: 12,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: active ? `${t.brand}66` : t.border,
              backgroundColor: active ? `${t.brand}1A` : "transparent",
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <CreatorAvatar
              name={name}
              url={creator.channel_avatar_url}
              size={24}
            />
            <Copy size={12} bold={active} lines={1} localize={false}>
              {name}
            </Copy>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** 单个博主: the creator strip, then the selected creator's stocks (the most active by default). */
export function CreatorOpinionsReview({
  channelId,
  onChannel,
  horizon,
  onHorizon,
}: {
  channelId: string | null;
  onChannel: (channelId: string) => void;
  horizon: RankingHorizon | null;
  onHorizon: (horizon: RankingHorizon | null) => void;
}) {
  const { t: rt } = useReview();
  const { data, loading, refresh, building } = useReviewCreators();
  const creators = data?.creators;
  if (!creators)
    return loading || building ? (
      <LoadingStatus>
        <Skeleton height={32} radius={999} />
        <Skeleton height={320} radius={16} />
      </LoadingStatus>
    ) : (
      <Failure
        message={rt("youtubeOpinions.review.creatorListFailed")}
        retry={refresh}
      />
    );
  // No creator chosen yet: show the most active one rather than an empty picker.
  const selected = channelId ?? creators[0]?.channel_id;
  if (!selected)
    return <Text muted>{rt("youtubeOpinions.review.creatorEmpty")}</Text>;
  return (
    <View style={{ gap: 12 }}>
      <CreatorStrip
        creators={creators}
        selected={selected}
        onSelect={onChannel}
      />
      <CreatorStocks
        key={selected}
        channelId={selected}
        horizon={horizon}
        onHorizon={onHorizon}
      />
    </View>
  );
}
