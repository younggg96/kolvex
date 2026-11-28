"use client";

import { useEffect, useState } from "react";
import { ChevronRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ContentLoading } from "@/components/ui/content-loading";
import { InfoTip } from "@/components/ui/info-tip";
import { ListCard, ListEmptyState, ListRow, listRowTargetClass } from "@/components/ui/list-card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import CreatorAvatar from "@/components/youtube/CreatorAvatar";
import { useCachedResource } from "@/hooks/useCachedResource";
import { useTranslation } from "@/lib/i18n";
import { formatOpinionDate } from "@/lib/opinionDates";
import { horizonLabel, rankedCreators, type RankingHorizon } from "@/lib/opinionReview";
import { getYouTubeReviewCreators } from "@/lib/youtubeOpinionsApi";
import { cn } from "@/lib/utils";

export default function CreatorOpinionRanking({
  horizon,
  onHorizon,
  onCreator,
}: {
  horizon: RankingHorizon;
  onHorizon: (horizon: RankingHorizon) => void;
  onCreator: (channelId: string) => void;
}) {
  const { t, locale } = useTranslation();
  const [showAll, setShowAll] = useState(false);
  const { data, loading, refresh, error } = useCachedResource(
    "/api/youtube-opinions/review/creators",
    getYouTubeReviewCreators,
    { ttl: 10 * 60_000 },
  );
  const requestError = error as (Error & { status?: number }) | null;
  const building = !data && requestError?.status === 503 && requestError.message === "building";
  useEffect(() => {
    if (!building) return;
    const timer = window.setTimeout(refresh, 5000);
    return () => window.clearTimeout(timer);
  }, [building, error, refresh]);
  const min = data?.min_ranking_sample;
  const rows = data && min !== undefined ? rankedCreators(data, horizon) : [];
  const percent = new Intl.NumberFormat(locale, {
    style: "percent",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

  return (
    <section aria-labelledby="creator-ranking-title" className="min-w-0 max-w-4xl">
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <h3 id="creator-ranking-title" className="text-lg font-semibold">
            {t("youtubeOpinions.review.rankingRate")}
          </h3>
          {min !== undefined && (
            <InfoTip label={t("youtubeOpinions.review.howLabel")}>
              {t("youtubeOpinions.review.rankingHow", { min: String(min) })}
            </InfoTip>
          )}
        </div>
        <SegmentedControl
          label={t("youtubeOpinions.review.horizonLabel")}
          size="sm"
          value={horizon}
          onChange={onHorizon}
          options={
            [
              { value: "5", label: horizonLabel(5, t) },
              { value: "20", label: horizonLabel(20, t) },
            ] as const
          }
        />
      </header>
      <ListCard>
        {(loading && !data) || building ? (
          <ContentLoading>
            <div className="flex items-center gap-2 px-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 motion-safe:animate-spin" />
              {t("common.loadingStatus")}
            </div>
          </ContentLoading>
        ) : min === undefined ? (
          <ListEmptyState
            alert
            title={t("youtubeOpinions.review.rankingFailed")}
            action={
              <Button size="sm" variant="outline" onClick={refresh}>
                {t("common.retry")}
              </Button>
            }
          />
        ) : rows.length === 0 ? (
          <ListEmptyState title={t("youtubeOpinions.review.rankingEmpty")} />
        ) : (
          <>
            {!rows.some((row) => row.rate !== null) && (
              <p className="px-2 py-2 text-sm text-muted-foreground">
                {t("youtubeOpinions.review.rankingNoEligible", { min: String(min) })}
              </p>
            )}
            <ol>
              {(showAll ? rows : rows.slice(0, 10)).map(
                ({ creator, counts, total, rate }, index) => {
                  const name = creator.channel_title || creator.channel_id;
                  return (
                    <ListRow key={creator.channel_id}>
                      <button
                        type="button"
                        className={cn(
                          listRowTargetClass,
                          "flex min-h-[64px] gap-2 px-1 py-3 text-left max-md:min-h-[64px] sm:gap-3 sm:px-2",
                        )}
                        onClick={() => onCreator(creator.channel_id)}
                      >
                        <span className="w-6 shrink-0 text-center text-xs tabular-nums text-muted-foreground">
                          {rate === null ? "—" : index + 1}
                        </span>
                        <CreatorAvatar
                          name={name}
                          avatarUrl={creator.channel_avatar_url}
                          size="sm"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block break-words text-sm font-semibold">{name}</span>
                          <span className="mt-1 flex flex-wrap gap-x-2 text-xs tabular-nums">
                            <span className="text-positive">
                              {t("youtubeOpinions.review.rankingHits", {
                                count: String(counts.match),
                              })}
                            </span>
                            <span className="text-negative">
                              {t("youtubeOpinions.review.rankingMisses", {
                                count: String(counts.against),
                              })}
                            </span>
                            <span className="text-muted-foreground">
                              {t("youtubeOpinions.review.rankingFlat", {
                                count: String(counts.flat),
                              })}
                            </span>
                          </span>
                        </span>
                        <span className="shrink-0 text-right tabular-nums">
                          <span
                            className={cn(
                              "block font-semibold",
                              rate === null ? "text-xs" : "text-lg",
                            )}
                          >
                            {rate === null
                              ? t("youtubeOpinions.review.tooFew")
                              : percent.format(rate)}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {t("youtubeOpinions.review.rankingSample", { count: String(total) })}
                          </span>
                        </span>
                        <ChevronRight
                          aria-hidden="true"
                          className="h-4 w-4 shrink-0 text-muted-foreground"
                        />
                      </button>
                    </ListRow>
                  );
                },
              )}
            </ol>
            {!showAll && rows.length > 10 && (
              <Button size="sm" variant="outline" className="mt-3" onClick={() => setShowAll(true)}>
                {t("youtubeOpinions.review.rankingShowAll")}
              </Button>
            )}
          </>
        )}
      </ListCard>
      {data && (
        <footer className="mt-4 text-xs leading-5 text-muted-foreground">
          {t("youtubeOpinions.review.asOf", { date: formatOpinionDate(data.as_of, locale) })}{" "}
          {data.refreshing && t("youtubeOpinions.review.refreshing")}{" "}
          {error != null && t("youtubeOpinions.review.rankingFailed")}
        </footer>
      )}
    </section>
  );
}
