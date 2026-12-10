// The Web's CreatorReviewCard (components/youtube/CreatorReviewCard.tsx) on a creator's own
// page: their bullish and bearish calls versus SPY over 5 / 20 sessions, with the earlier and
// later halves side by side. Never compared with other creators. Below the sample and time-span
// gates only the history size shows, with a link to the review page. A 503 (not built yet)
// keeps the card out of the way, as on the Web. Difference: the ⓘ note expands in place.
import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { formatOpinionDate } from "../lib/opinionDates";
import type {
  CreatorHalf,
  CreatorReview,
  CreatorReviewGroup,
} from "../lib/opinionReview";
import { ApiError, apiRequest } from "../lib/http";
import { useTheme } from "../lib/theme";
import { useResource } from "../lib/useResource";
import { Filters } from "./Content";
import { Figure, Info, Text, useReview } from "./ReviewParts";
import { Button, Glass, LoadingStatus, Skeleton } from "./UI";

/** The creator's card, or null when the server has not built it yet (503). */
async function readCreatorReview(channelId: string, signal: AbortSignal) {
  try {
    return await apiRequest<CreatorReview>(
      `/youtube-opinions/creators/${encodeURIComponent(channelId)}/review`,
      { signal, timeout: 60_000 },
    );
  } catch (error) {
    if (error instanceof ApiError && error.status === 503) return null;
    throw error;
  }
}

function Half({
  label,
  half,
  minHalf,
}: {
  label: string;
  half: CreatorHalf;
  minHalf: number;
}) {
  const { t: rt } = useReview();
  return (
    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
      <Text size={12} muted>
        {label}
      </Text>
      {half.enough && half.mean_excess_pct !== undefined ? (
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
          <Figure value={half.mean_excess_pct} />
          <Text size={12} muted>
            {rt("youtubeOpinions.review.sample", { count: String(half.n) })}
          </Text>
        </View>
      ) : (
        <Text size={12} muted>
          {rt("youtubeOpinions.review.halfTooFew", { min: String(minHalf) })}
        </Text>
      )}
    </View>
  );
}

function SentimentBlock({
  title,
  group,
  benchmark,
  minGroup,
  minHalf,
  split,
  first,
}: {
  title: string;
  group: CreatorReviewGroup;
  benchmark: string;
  minGroup: number;
  minHalf: number;
  split: string;
  first: boolean;
}) {
  const t = useTheme();
  const { t: rt } = useReview();
  return (
    <View
      style={{
        gap: 4,
        paddingTop: first ? 0 : 14,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: t.border,
      }}
    >
      <Text bold>{title}</Text>
      <Text size={12} muted>
        {rt("youtubeOpinions.review.sample", { count: String(group.n) })}
      </Text>
      {group.enough && group.mean_excess_pct !== undefined ? (
        <>
          <Text size={12} muted>
            {rt("youtubeOpinions.review.meanVs", { benchmark })}
          </Text>
          <Figure value={group.mean_excess_pct} size={24} />
          <Text size={12} muted>
            {`${rt("youtubeOpinions.review.beatShare", { benchmark })} ${group.beat_share_pct}%`}
          </Text>
          <View style={{ marginTop: 8, gap: 4 }}>
            <Text size={12} muted>
              {rt("youtubeOpinions.review.halvesLabel", { date: split })}
            </Text>
            <View style={{ flexDirection: "row", gap: 12 }}>
              <Half
                label={rt("youtubeOpinions.review.early")}
                half={group.early}
                minHalf={minHalf}
              />
              <Half
                label={rt("youtubeOpinions.review.late")}
                half={group.late}
                minHalf={minHalf}
              />
            </View>
          </View>
        </>
      ) : (
        <Text muted>
          {rt("youtubeOpinions.review.notEnough", { min: String(minGroup) })}
        </Text>
      )}
    </View>
  );
}

export function CreatorReviewCard({
  channelId,
  revision,
}: {
  channelId: string;
  revision: number;
}) {
  const { t: rt, intl } = useReview();
  const [days, setDays] = useState("20");
  const resource = useResource(
    `creator-review:${channelId}:${revision}`,
    (signal) => readCreatorReview(channelId, signal),
    70_000,
    { cache: true },
  );
  const card = resource.data;
  const benchmark = card?.benchmark ?? "SPY";
  const heading = (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 4,
      }}
    >
      <Text size={16} bold>
        {rt("youtubeOpinions.review.creatorTitle")}
      </Text>
      <Info label={rt("youtubeOpinions.review.creatorHowLabel")}>
        {rt("youtubeOpinions.review.creatorHow", {
          benchmark,
          min: String(card?.min_group ?? 30),
          minDays: String(card?.min_span_days ?? 90),
        })}
      </Info>
    </View>
  );

  // Not built yet (null) or failed: no fake figure, and no card at all while it builds.
  if (!card) {
    if (card === null) return null;
    if (resource.loading)
      return (
        <View style={{ gap: 10 }}>
          {heading}
          <LoadingStatus>
            <Glass style={{ padding: 16, gap: 10 }}>
              <Skeleton width={160} height={32} radius={999} />
              {[0, 1].map((block) => (
                <View key={block} style={{ gap: 6 }}>
                  <Skeleton width={112} height={16} />
                  <Skeleton width={64} height={12} />
                  <Skeleton width={80} height={28} />
                  <Skeleton width={144} height={12} />
                </View>
              ))}
            </Glass>
          </LoadingStatus>
        </View>
      );
    return (
      <View style={{ gap: 10 }}>
        {heading}
        <Glass style={{ padding: 16, gap: 12, alignItems: "flex-start" }}>
          <Text muted>{rt("youtubeOpinions.review.creatorFailed")}</Text>
          <Button onPress={resource.refresh}>重新加载</Button>
        </Glass>
      </View>
    );
  }

  const horizon = card.groups?.[days];
  const split = card.split_dates?.[days];
  return (
    <View style={{ gap: 10 }}>
      {heading}
      <Glass style={{ padding: 16, gap: 14 }}>
        {!card.enough || !horizon || !split ? (
          <>
            <Text muted>
              {rt("youtubeOpinions.review.creatorNotEnough", {
                count: String(card.counted),
                days: String(card.span_days),
                min: String(card.min_group),
                minDays: String(card.min_span_days),
              })}
            </Text>
            <View style={{ alignItems: "flex-start" }}>
              <Button onPress={() => router.push("/opinion-review")}>
                {rt("youtubeOpinions.review.seeAll")}
              </Button>
            </View>
          </>
        ) : (
          <>
            <Filters
              size="sm"
              value={days}
              onChange={setDays}
              values={card.horizons.map(
                (value) =>
                  [
                    String(value),
                    rt("youtubeOpinions.review.horizon", {
                      days: String(value),
                    }),
                  ] as const,
              )}
            />
            {(["bullish", "bearish"] as const).map((sentiment, index) => (
              <SentimentBlock
                key={sentiment}
                title={rt(`youtubeOpinions.review.${sentiment}Title`, { days })}
                group={horizon[sentiment]}
                benchmark={benchmark}
                minGroup={card.min_group}
                minHalf={card.min_half}
                split={formatOpinionDate(split, intl)}
                first={index === 0}
              />
            ))}
          </>
        )}
      </Glass>
    </View>
  );
}
