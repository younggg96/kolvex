// The Web's components/briefs/BriefCreatorViews.tsx (docs/brief-creator-views.md): what
// YouTube creators said in the 24 hours before this issue, between the brief's sections and
// its disclaimer. Topics open 「话题热度」 for one day; stocks open the stock page, since the
// App's opinions tab has no per-stock view to land on (the Web opens its stocks tab).
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { isWeekendBriefDate } from "../lib/briefDates";
import {
  briefDigestUntil,
  topicsNotCollectedYet,
  type DigestStock,
} from "../lib/briefCreatorViews";
import { briefViewsT, loadOpinionDigest } from "../lib/briefCreatorViewsApi";
import type { DailyBrief } from "../lib/contentTypes";
import { formatOpinionDate } from "../lib/opinionDates";
import { useTheme } from "../lib/theme";
import {
  IMPACT_ORDER,
  topicLabel,
  type TrendingTopic,
} from "../lib/topicTrending";
import type { TopicT } from "../lib/topicTrendingApi";
import { useResource } from "../lib/useResource";
import { usePreferences } from "../state/Preferences";
import { Info, Text } from "./ReviewParts";
import { Copy, Failure, LoadingStatus, Skeleton, phone } from "./UI";

const KEY = "briefs.creatorViews";

function useViews() {
  const { locale } = usePreferences();
  return {
    t: briefViewsT(locale),
    locale,
    intl: locale === "en" ? "en-US" : "zh-CN",
  };
}

/** One item: a linked name, its creator count and the split, then the newest view. */
function Item({
  name,
  detail,
  onPress,
  creators,
  counts,
  latest,
  first,
}: {
  name: string;
  detail?: string | null;
  onPress: () => void;
  creators: number;
  counts: string;
  latest: {
    creator: string;
    publishedAt: string;
    text: string | null;
  };
  first: boolean;
}) {
  const { t, locale, intl } = useViews();
  const theme = useTheme();
  return (
    <View
      style={{
        paddingVertical: phone(12),
        gap: phone(4),
        borderTopWidth: first ? 0 : StyleSheet.hairlineWidth,
        borderTopColor: theme.border,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "baseline",
          columnGap: 12,
          rowGap: 2,
        }}
      >
        <Copy size={14} bold localize={false} role="link" onPress={onPress}>
          {name}
          {detail ? (
            <Copy size={14} muted localize={false}>
              {`  ${detail}`}
            </Copy>
          ) : null}
        </Copy>
        <Text size={14}>
          {t("youtubeOpinions.topics.creators", { count: String(creators) })}
        </Text>
        <Text size={12} muted>
          {counts}
        </Text>
      </View>
      {latest.text ? (
        // The Web's line-clamp-2: the label and the creator's words share one paragraph.
        <Copy size={14} lineHeight={24} muted localize={false} lines={2}>
          {`${t("youtubeOpinions.topics.latest", {
            creator: latest.creator,
            date: formatOpinionDate(latest.publishedAt, intl),
          })} `}
          <Copy size={14} lineHeight={24} localize={false}>
            {locale === "en"
              ? `${latest.text} (${t("youtubeOpinions.topics.chineseOriginal")})`
              : latest.text}
          </Copy>
        </Copy>
      ) : null}
    </View>
  );
}

function TopicItem({
  topic,
  first,
  t,
}: {
  topic: TrendingTopic;
  first: boolean;
  t: TopicT;
}) {
  const { locale } = useViews();
  const counts = IMPACT_ORDER.filter((key) => topic.impact[key] > 0)
    .map((key) =>
      t(`youtubeOpinions.topics.impact.${key}`, {
        count: String(topic.impact[key]),
      }),
    )
    .join(" · ");
  return (
    <Item
      first={first}
      name={topicLabel(topic.label, locale)}
      onPress={() => router.push("/opinion-topics?window=1d")}
      creators={topic.creators}
      counts={counts}
      latest={{
        creator: topic.latest.channel_title || topic.latest.channel_id,
        publishedAt: topic.latest.video_published_at,
        text: topic.latest.claim,
      }}
    />
  );
}

function StockItem({
  stock,
  first,
  t,
}: {
  stock: DigestStock;
  first: boolean;
  t: TopicT;
}) {
  const counts = (["bullish", "bearish", "neutral"] as const)
    .filter((key) => stock.distribution[key] > 0)
    .map((key) =>
      t(`${KEY}.${key}`, { count: String(stock.distribution[key]) }),
    )
    .join(" · ");
  return (
    <Item
      first={first}
      name={stock.ticker}
      detail={stock.company_name}
      onPress={() => router.push(`/stock/${encodeURIComponent(stock.ticker)}`)}
      creators={stock.creators}
      counts={counts}
      latest={{
        creator: stock.latest.channel_title || stock.latest.channel_id,
        publishedAt: stock.latest.video_published_at,
        text: stock.latest.summary,
      }}
    />
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View>
      <Text size={14} bold>
        {title}
      </Text>
      {children}
    </View>
  );
}

/** What creators said in the 24 hours before this issue; see docs/brief-creator-views.md. */
export function BriefCreatorViews({ brief }: { brief: DailyBrief["brief"] }) {
  const { t, intl } = useViews();
  const theme = useTheme();
  // Weekend issues are evening records; older weekend morning/intraday ones use the same time.
  const until = briefDigestUntil({
    type: isWeekendBriefDate(brief.date) ? "evening" : brief.type,
    date: brief.date,
  });
  const resource = useResource(`brief-digest:${until}`, (signal) =>
    loadOpinionDigest(until ?? "", signal),
  );
  if (!until) return null;
  const data = resource.data;
  const time = (value: string) =>
    new Intl.DateTimeFormat(intl, {
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: "America/New_York",
    }).format(new Date(value));
  const note = (key: string) => (
    <View style={{ paddingVertical: phone(12) }}>
      <Text size={14} muted>
        {t(key)}
      </Text>
    </View>
  );

  let body: ReactNode;
  if (data) {
    body = (
      <>
        {data.topics !== null && (
          <Group title={t(`${KEY}.topics`)}>
            {data.topics.length
              ? data.topics.map((topic, index) => (
                  <TopicItem
                    key={topic.topic_key}
                    topic={topic}
                    first={index === 0}
                    t={t}
                  />
                ))
              : note(
                  topicsNotCollectedYet(data)
                    ? `${KEY}.noTopicData`
                    : `${KEY}.notEnough`,
                )}
          </Group>
        )}
        <Group title={t(`${KEY}.stocks`)}>
          {data.stocks.length
            ? data.stocks.map((stock, index) => (
                <StockItem
                  key={stock.ticker}
                  stock={stock}
                  first={index === 0}
                  t={t}
                />
              ))
            : note(`${KEY}.notEnough`)}
        </Group>
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: phone(12),
          }}
        >
          <Text size={12} muted>
            {t(`${KEY}.coverage`, {
              creators: String(data.coverage.creators),
              videos: String(data.coverage.videos),
            })}
          </Text>
          <Copy
            size={12}
            muted
            localize={false}
            role="link"
            onPress={() => router.push("/opinions")}
          >
            {t(`${KEY}.viewAll`)}
          </Copy>
        </View>
      </>
    );
  } else if (resource.loading) {
    body = (
      <LoadingStatus>
        <View style={{ gap: phone(12) }}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} height={48} />
          ))}
        </View>
      </LoadingStatus>
    );
  } else {
    body = <Failure message={t(`${KEY}.failed`)} retry={resource.refresh} />;
  }

  return (
    <View
      style={{
        borderTopWidth: StyleSheet.hairlineWidth,
        borderColor: theme.border,
        paddingTop: phone(24),
        gap: phone(20),
      }}
    >
      <View style={{ gap: phone(4) }}>
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 6,
          }}
        >
          <Text size={20} bold>
            {t(`${KEY}.title`)}
          </Text>
          <Info label={t(`${KEY}.howLabel`)}>{t(`${KEY}.how`)}</Info>
        </View>
        {data ? (
          <Text size={12} muted>
            {t(`${KEY}.range`, {
              from: time(data.range.from),
              to: time(data.range.to),
            })}
          </Text>
        ) : null}
      </View>
      {body}
    </View>
  );
}
