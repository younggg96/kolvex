// The Web's trending topics (components/youtube/TopicTrending.tsx, docs/topic-trending.md):
// the topics most YouTube creators discussed in the last 1 / 7 / 30 days, the change against
// the period before, each creator's stance, and an expandable list of each creator's view.
// Opened from 「话题」 beside 按股票 / 按博主; ?window=1d|30d opens another period, as the
// Web's query string does. An expanded topic with matching macro data shows it on one line
// above the views (docs/topic-market-data.md), for signed-in readers only.
import { useState, type ReactNode } from "react";
import { Linking, Pressable, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { BackHeader } from "../components/BackHeader";
import { Filters } from "../components/Content";
import { CreatorAvatar, Info, Text } from "../components/ReviewParts";
import {
  Button,
  Copy,
  Failure,
  Glass,
  LoadingStatus,
  Page,
  Skeleton,
} from "../components/UI";
import { indicatorPeriod, indicatorValue } from "../lib/economicIndicators";
import { indicators } from "../lib/featureApi";
import { readFedWatch } from "../lib/fedwatch";
import { formatOpinionDate } from "../lib/opinionDates";
import { useTheme } from "../lib/theme";
import {
  TOPIC_MARKET_DATA,
  fedWatchFact,
  indicatorFacts,
} from "../lib/topicMarketData";
import {
  DEFAULT_TOPIC_WINDOW,
  TOPIC_WINDOWS,
  impactSegments,
  topicChange,
  topicLabel,
  youtubeVideoHref,
  type MarketImpact,
  type TopicWindow,
  type TrendingTopic,
} from "../lib/topicTrending";
import {
  loadTopicViews,
  loadTrendingTopics,
  topicT,
  type TopicT,
} from "../lib/topicTrendingApi";
import { useResource } from "../lib/useResource";
import { useAuth } from "../state/Auth";
import { usePreferences } from "../state/Preferences";

const KEY = "youtubeOpinions.topics";

function useTopics() {
  const { locale } = usePreferences();
  return {
    t: topicT(locale),
    locale,
    intl: locale === "en" ? "en-US" : "zh-CN",
  };
}

/** The Web's IMPACT_FILL: up / down colours, a muted neutral and the warning hue for mixed. */
function useImpactFill() {
  const t = useTheme();
  return (impact: MarketImpact) =>
    impact === "positive"
      ? t.accent
      : impact === "negative"
        ? t.negative
        : impact === "mixed"
          ? t.warning
          : t.secondary;
}

/** Chinese source text in the English interface is marked as such, not translated. */
function SourceText({ text, muted }: { text: string; muted?: boolean }) {
  const { t, locale } = useTopics();
  const theme = useTheme();
  return (
    <Text size={14} muted={muted} color={muted ? undefined : theme.text}>
      {locale === "en" ? `${text} (${t(`${KEY}.chineseOriginal`)})` : text}
    </Text>
  );
}

function changeText(topic: TrendingTopic, t: TopicT) {
  const change = topicChange(topic.creators, topic.previous_creators);
  return change.kind === "new"
    ? t(`${KEY}.changeNew`)
    : change.kind === "flat"
      ? t(`${KEY}.changeFlat`)
      : t(`${KEY}.${change.kind === "up" ? "changeUp" : "changeDown"}`, {
          count: String(change.count),
        });
}

function ImpactSplit({ topic, t }: { topic: TrendingTopic; t: TopicT }) {
  const fill = useImpactFill();
  const segments = impactSegments(topic.impact);
  const summary = segments
    .map((segment) =>
      t(`${KEY}.impact.${segment.key}`, { count: String(segment.count) }),
    )
    .join(" · ");
  return (
    <View
      accessible
      accessibilityLabel={`${t(`${KEY}.impactLabel`)}: ${summary}`}
      style={{ gap: 6 }}
    >
      <View
        style={{
          height: 6,
          flexDirection: "row",
          gap: 1,
          borderRadius: 3,
          overflow: "hidden",
        }}
      >
        {segments.map((segment) => (
          <View
            key={segment.key}
            style={{
              width: `${segment.share}%`,
              backgroundColor: fill(segment.key),
              // The Web's bg-muted-foreground/35 for neutral.
              opacity: segment.key === "neutral" ? 0.35 : 1,
            }}
          />
        ))}
      </View>
      <Text size={12} muted>
        {summary}
      </Text>
    </View>
  );
}

const MARKET_KEY = `${KEY}.market`;

/** One line of existing macro data under an expanded topic (the Web's MarketLine). */
function MarketLine({
  loading,
  failed,
  children,
}: {
  loading: boolean;
  failed: boolean;
  children: ReactNode;
}) {
  const { t } = useTopics();
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: 12,
        rowGap: 4,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        <Text size={12} bold>
          {t(`${MARKET_KEY}.label`)}
        </Text>
        <Info label={t(`${MARKET_KEY}.howLabel`)}>
          {t(`${MARKET_KEY}.how`)}
        </Info>
      </View>
      {loading ? (
        <LoadingStatus>
          <Skeleton width={192} height={16} />
        </LoadingStatus>
      ) : failed ? (
        <Text size={12} muted>
          {t(`${MARKET_KEY}.unavailable`)}
        </Text>
      ) : (
        <>
          {children}
          <Copy
            size={12}
            muted
            localize={false}
            role="link"
            onPress={() => router.push("/macro")}
          >
            {t(`${MARKET_KEY}.open`)}
          </Copy>
        </>
      )}
    </View>
  );
}

/** A muted label with its figure in the text colour, as one wrapping run. */
function Fact({ children }: { children: ReactNode }) {
  return (
    <Copy size={12} muted localize={false}>
      {children}
    </Copy>
  );
}

function Strong({ children }: { children: string }) {
  const theme = useTheme();
  return (
    <Copy size={12} color={theme.text} localize={false}>
      {children}
    </Copy>
  );
}

function FedWatchLine({ user }: { user: string }) {
  const { t, intl } = useTopics();
  // The same key and cache as the macro page's FedWatch panel once opened.
  const resource = useResource(
    `fedwatch:${user}:true`,
    (signal) => readFedWatch(user, signal),
    35_000,
    { cache: true },
  );
  const fact = fedWatchFact(resource.data);
  const percent = (value: number) =>
    new Intl.NumberFormat(intl, {
      style: "percent",
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(value / 100);
  return (
    <MarketLine loading={!fact && resource.loading} failed={!fact}>
      {fact ? (
        <>
          <Fact>
            {t(`${MARKET_KEY}.nextMeeting`, {
              date: new Intl.DateTimeFormat(intl, {
                month: "numeric",
                day: "numeric",
                timeZone: "UTC",
              }).format(new Date(`${fact.meeting_date}T00:00:00Z`)),
            })}
          </Fact>
          <Strong>{t(`${MARKET_KEY}.cut`, { p: percent(fact.cut) })}</Strong>
          <Strong>
            {t(`${MARKET_KEY}.unchanged`, { p: percent(fact.unchanged) })}
          </Strong>
          {fact.hike !== null ? (
            <Strong>
              {t(`${MARKET_KEY}.hike`, { p: percent(fact.hike) })}
            </Strong>
          ) : null}
          <Fact>
            {`CME FedWatch${
              fact.as_of
                ? ` ${new Intl.DateTimeFormat(intl, {
                    month: "numeric",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone: "America/Chicago",
                  }).format(new Date(fact.as_of))} CT`
                : ""
            }${fact.stale ? t(`${MARKET_KEY}.stale`) : ""}`}
          </Fact>
        </>
      ) : null}
    </MarketLine>
  );
}

function IndicatorLine({ ids, user }: { ids: string[]; user: string }) {
  const { t, locale, intl } = useTopics();
  // The same key as the macro page; cached so a second topic does not refetch.
  const resource = useResource(
    `macro:${user}`,
    (signal) => indicators(user, signal),
    30_000,
    { cache: true },
  );
  const facts = indicatorFacts(resource.data, ids);
  return (
    <MarketLine
      loading={!facts.length && resource.loading}
      failed={!facts.length}
    >
      {facts.map((fact) => (
        <Fact key={fact.id}>
          {`${locale === "en" ? fact.name_en : fact.name_zh} `}
          <Strong>{indicatorValue(fact.value, fact.unit, intl)}</Strong>
          {`${
            fact.change !== null
              ? ` (${t(`${MARKET_KEY}.change`, {
                  change: indicatorValue(
                    fact.change,
                    fact.change_unit,
                    intl,
                    true,
                  ),
                })})`
              : ""
          } · ${indicatorPeriod(fact, fact.period, intl)}${
            fact.stale ? t(`${MARKET_KEY}.stale`) : ""
          }`}
        </Fact>
      ))}
    </MarketLine>
  );
}

/** Macro data for topics that have some; both endpoints need a signed-in reader. */
function TopicMarketData({ topicKey }: { topicKey: string }) {
  const user = useAuth().session?.user.id;
  const mapping = TOPIC_MARKET_DATA[topicKey];
  if (!mapping || !user) return null;
  return mapping.source === "fedwatch" ? (
    <FedWatchLine user={user} />
  ) : (
    <IndicatorLine ids={mapping.ids} user={user} />
  );
}

function TopicViewsList({
  topicKey,
  window,
}: {
  topicKey: string;
  window: TopicWindow;
}) {
  const { t, intl } = useTopics();
  const theme = useTheme();
  const resource = useResource(`topic-views:${topicKey}:${window}`, (signal) =>
    loadTopicViews(topicKey, window, signal),
  );
  const [quotes, setQuotes] = useState<Set<string>>(() => new Set());
  const views = resource.data?.views;
  if (!views)
    return resource.loading ? (
      <LoadingStatus>
        <View style={{ gap: 10 }}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} height={56} />
          ))}
        </View>
      </LoadingStatus>
    ) : (
      <Failure message={t(`${KEY}.viewsFailed`)} retry={resource.refresh} />
    );
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: theme.border }}>
      {views.map((view, index) => {
        const name = view.channel_title || view.channel_id;
        const quoteOpen = quotes.has(view.id);
        return (
          <View
            key={view.id}
            style={{
              flexDirection: "row",
              gap: 10,
              paddingVertical: 12,
              borderTopWidth: index ? 1 : 0,
              borderTopColor: theme.border,
            }}
          >
            <CreatorAvatar
              name={name}
              url={view.channel_avatar_url}
              size={28}
            />
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <View
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  columnGap: 8,
                }}
              >
                <Text size={12} bold>
                  {name}
                </Text>
                <Text size={12} muted>
                  {formatOpinionDate(view.video_published_at, intl)}
                </Text>
                <Text size={12} muted>
                  {`· ${t(`${KEY}.impactShort.${view.market_impact}`)} · ${view.stance}`}
                </Text>
              </View>
              <SourceText text={view.claim} />
              {view.related_tickers.length ? (
                <View
                  style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}
                >
                  {view.related_tickers.map((ticker) => (
                    <Pressable
                      key={ticker}
                      accessibilityRole="link"
                      hitSlop={8}
                      onPress={() => router.push(`/stock/${ticker}`)}
                    >
                      <Text size={12} bold>
                        {ticker}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              <View style={{ flexDirection: "row", gap: 16 }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: quoteOpen }}
                  hitSlop={8}
                  onPress={() =>
                    setQuotes((open) => {
                      const next = new Set(open);
                      if (next.has(view.id)) next.delete(view.id);
                      else next.add(view.id);
                      return next;
                    })
                  }
                >
                  <Text size={12} muted>
                    {`${t(`${KEY}.quote`)} ${quoteOpen ? "▴" : "▾"}`}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="link"
                  hitSlop={8}
                  onPress={() =>
                    void Linking.openURL(youtubeVideoHref(view.video_id)).catch(
                      () => {},
                    )
                  }
                >
                  <Text size={12} muted>
                    {t(`${KEY}.watchVideo`)}
                  </Text>
                </Pressable>
              </View>
              {quoteOpen ? (
                <View
                  style={{
                    borderLeftWidth: 2,
                    borderLeftColor: theme.border,
                    paddingLeft: 10,
                  }}
                >
                  <Text size={12} muted>
                    {view.evidence_quote}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

function TopicRow({
  topic,
  rank,
  window,
  first,
}: {
  topic: TrendingTopic;
  rank: number;
  window: TopicWindow;
  first: boolean;
}) {
  const { t, locale, intl } = useTopics();
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const label = topicLabel(topic.label, locale);
  return (
    <View
      style={{
        paddingVertical: 16,
        gap: 12,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: theme.border,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
        <View style={{ width: 20, paddingTop: 1 }}>
          <Text size={14} muted>
            {String(rank)}
          </Text>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 8 }}>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "baseline",
              columnGap: 12,
              rowGap: 2,
            }}
          >
            <Text size={16} bold>
              {label}
            </Text>
            <Text size={14}>
              {t(`${KEY}.creators`, { count: String(topic.creators) })}
            </Text>
            <View
              accessible
              accessibilityLabel={`${t(`${KEY}.changeLabel`)} ${changeText(topic, t)}`}
            >
              <Text size={14} muted>
                {changeText(topic, t)}
              </Text>
            </View>
          </View>
          <ImpactSplit topic={topic} t={t} />
          {/* The Web's line-clamp-2: the label and the claim share one paragraph. */}
          <Copy size={13} muted localize={false} lines={2}>
            {`${t(`${KEY}.latest`, {
              creator: topic.latest.channel_title || topic.latest.channel_id,
              date: formatOpinionDate(topic.latest.video_published_at, intl),
            })} `}
            <Copy size={13} localize={false}>
              {locale === "en"
                ? `${topic.latest.claim} (${t(`${KEY}.chineseOriginal`)})`
                : topic.latest.claim}
            </Copy>
          </Copy>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={t(`${KEY}.${open ? "hideViews" : "showViews"}`, {
            topic: label,
          })}
          hitSlop={12}
          onPress={() => setOpen((value) => !value)}
          style={{ paddingTop: 2 }}
        >
          <SymbolView
            name={{
              ios: open ? "chevron.up" : "chevron.down",
              android: open ? "expand_less" : "expand_more",
              web: open ? "expand_less" : "expand_more",
            }}
            size={16}
            tintColor={theme.secondary}
          />
        </Pressable>
      </View>
      {open ? (
        <View style={{ paddingLeft: 30, gap: 12 }}>
          <TopicMarketData topicKey={topic.topic_key} />
          <TopicViewsList topicKey={topic.topic_key} window={window} />
        </View>
      ) : null}
    </View>
  );
}

const isWindow = (value: unknown): value is TopicWindow =>
  TOPIC_WINDOWS.includes(value as TopicWindow);

export default function OpinionTopicsScreen() {
  const { t, intl } = useTopics();
  const params = useLocalSearchParams<{ window?: string }>();
  const window = isWindow(params.window) ? params.window : DEFAULT_TOPIC_WINDOW;
  // The Web's topicWindowSearch: the default period leaves the link clean.
  const changeWindow = (next: TopicWindow) =>
    router.setParams({
      window: next === DEFAULT_TOPIC_WINDOW ? undefined : next,
    });
  const resource = useResource(`topics-trending:${window}`, (signal) =>
    loadTrendingTopics(window, signal),
  );
  const result = resource.data;
  const data = result && !("unavailable" in result) ? result : undefined;

  let body;
  if (data) {
    body = (
      <>
        <Glass style={{ paddingHorizontal: 16 }}>
          {data.topics.length ? (
            data.topics.map((topic, index) => (
              <TopicRow
                key={`${data.window}:${topic.topic_key}`}
                topic={topic}
                rank={index + 1}
                window={data.window}
                first={index === 0}
              />
            ))
          ) : (
            <View
              style={{ paddingVertical: 24, gap: 12, alignItems: "center" }}
            >
              <Text size={14} muted>
                {t(`${KEY}.empty`)}
              </Text>
              {data.window !== "30d" ? (
                <View>
                  <Button size="sm" onPress={() => changeWindow("30d")}>
                    {t(`${KEY}.show30d`)}
                  </Button>
                </View>
              ) : null}
            </View>
          )}
        </Glass>
        <Text size={12} muted>
          {[
            t(`${KEY}.coverage`, {
              creators: String(data.coverage.creators),
              videos: String(data.coverage.videos),
            }),
            data.coverage.since
              ? t(`${KEY}.since`, {
                  date: formatOpinionDate(data.coverage.since, intl),
                })
              : null,
            t(`${KEY}.asOf`, {
              time: new Intl.DateTimeFormat(intl, {
                month: "numeric",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              }).format(new Date(data.range.to)),
            }),
          ]
            .filter(Boolean)
            .join(" · ")}
        </Text>
      </>
    );
  } else if (resource.loading) {
    body = (
      <LoadingStatus>
        <Glass style={{ padding: 16, gap: 16 }}>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} height={72} />
          ))}
        </Glass>
      </LoadingStatus>
    );
  } else {
    body = (
      <Failure
        message={t(result ? `${KEY}.unavailable` : `${KEY}.failed`)}
        retry={resource.refresh}
      />
    );
  }

  return (
    <Page
      floatingHeader={<BackHeader />}
      title={t(`${KEY}.title`)}
      onRefresh={resource.refresh}
      refreshing={resource.loading && !!data}
    >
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
          value={window}
          onChange={(next) => changeWindow(next as TopicWindow)}
          values={TOPIC_WINDOWS.map(
            (value) => [value, t(`${KEY}.window.${value}`)] as const,
          )}
        />
        <Info label={t(`${KEY}.howLabel`)}>{t(`${KEY}.how`)}</Info>
      </View>
      {body}
    </Page>
  );
}
