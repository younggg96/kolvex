"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/info-tip";
import { Skeleton } from "@/components/ui/skeleton";
import { useCachedResource } from "@/hooks/useCachedResource";
import {
  briefDigestUntil,
  topicsNotCollectedYet,
  youtubeStockHref,
  type DigestStock,
} from "@/lib/briefCreatorViews";
import { isWeekendBriefDate, type DailyBrief } from "@/lib/dailyBriefs";
import { useTranslation } from "@/lib/i18n";
import { formatOpinionDate } from "@/lib/opinionDates";
import { isProductFeatureEnabled } from "@/lib/productFeatures";
import { IMPACT_ORDER, topicLabel, type TrendingTopic } from "@/lib/topicTrending";
import { getOpinionDigest } from "@/lib/youtubeOpinionsApi";

const KEY = "briefs.creatorViews";
const EXPLORER = "/dashboard/youtube-opinions";

type T = (key: string, params?: Record<string, string>) => string;

/** Creators' own words, marked as Chinese in the English interface rather than translated. */
function Quote({ text, locale, t }: { text: string; locale: string; t: T }) {
  return (
    <>
      <span lang="zh" className="text-foreground">
        {text}
      </span>
      {!locale.startsWith("zh") && (
        <span className="ml-1.5">({t("youtubeOpinions.topics.chineseOriginal")})</span>
      )}
    </>
  );
}

function Name({ href, children }: { href: string | null; children: ReactNode }) {
  return href ? (
    <Link href={href} className="font-medium hover:underline">
      {children}
    </Link>
  ) : (
    <span className="font-medium">{children}</span>
  );
}

function TopicItem({ topic, linked, t }: { topic: TrendingTopic; linked: boolean; t: T }) {
  const { locale } = useTranslation();
  const counts = IMPACT_ORDER.filter((key) => topic.impact[key] > 0)
    .map((key) => t(`youtubeOpinions.topics.impact.${key}`, { count: String(topic.impact[key]) }))
    .join(" · ");
  return (
    <li className="py-3">
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
        <Name href={linked ? `${EXPLORER}/topics?window=1d` : null}>
          {topicLabel(topic.label, locale)}
        </Name>
        <span className="tabular-nums">
          {t("youtubeOpinions.topics.creators", { count: String(topic.creators) })}
        </span>
        <span className="text-xs tabular-nums text-muted-foreground">{counts}</span>
      </p>
      <p className="mt-1 line-clamp-2 text-sm leading-6 text-muted-foreground">
        {t("youtubeOpinions.topics.latest", {
          creator: topic.latest.channel_title || topic.latest.channel_id,
          date: formatOpinionDate(topic.latest.video_published_at, locale),
        })}{" "}
        <Quote text={topic.latest.claim} locale={locale} t={t} />
      </p>
    </li>
  );
}

function StockItem({ stock, linked, t }: { stock: DigestStock; linked: boolean; t: T }) {
  const { locale } = useTranslation();
  const counts = (["bullish", "bearish", "neutral"] as const)
    .filter((key) => stock.distribution[key] > 0)
    .map((key) => t(`${KEY}.${key}`, { count: String(stock.distribution[key]) }))
    .join(" · ");
  return (
    <li className="py-3">
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
        <Name href={linked ? youtubeStockHref(stock.ticker) : null}>
          <span className="tabular-nums">{stock.ticker}</span>
          {stock.company_name && (
            <span className="ml-2 font-normal text-muted-foreground">{stock.company_name}</span>
          )}
        </Name>
        <span className="tabular-nums">
          {t("youtubeOpinions.topics.creators", { count: String(stock.creators) })}
        </span>
        <span className="text-xs tabular-nums text-muted-foreground">{counts}</span>
      </p>
      {stock.latest.summary && (
        <p className="mt-1 line-clamp-2 text-sm leading-6 text-muted-foreground">
          {t("youtubeOpinions.topics.latest", {
            creator: stock.latest.channel_title || stock.latest.channel_id,
            date: formatOpinionDate(stock.latest.video_published_at, locale),
          })}{" "}
          <Quote text={stock.latest.summary} locale={locale} t={t} />
        </p>
      )}
    </li>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </div>
  );
}

/** What creators said in the 24 hours before this issue; see docs/brief-creator-views.md. */
export default function BriefCreatorViews({ brief }: { brief: DailyBrief["brief"] }) {
  const { t, locale } = useTranslation();
  const linked = isProductFeatureEnabled("youtubeOpinions");
  // Weekend issues are evening records; older weekend morning/intraday ones use the same time.
  const until = briefDigestUntil({
    type: isWeekendBriefDate(brief.date) ? "evening" : brief.type,
    date: brief.date,
  });
  const resource = useCachedResource(
    `/api/youtube-opinions/digest?until=${until}`,
    (signal) => getOpinionDigest(until ?? "", signal),
    { ttl: 60_000, enabled: until !== null },
  );
  if (!until) return null;
  const data = resource.data;
  const time = (value: string) =>
    new Intl.DateTimeFormat(locale, {
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: "America/New_York",
    }).format(new Date(value));
  const empty = <p className="py-3 text-sm text-muted-foreground">{t(`${KEY}.notEnough`)}</p>;

  return (
    <section className="space-y-5 border-t border-border pt-6" aria-busy={resource.loading}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="inline-flex items-center gap-1 text-xl font-semibold">
          {t(`${KEY}.title`)}
          <InfoTip label={t(`${KEY}.howLabel`)}>{t(`${KEY}.how`)}</InfoTip>
        </h2>
        {data && (
          <p className="text-xs tabular-nums text-muted-foreground">
            {t(`${KEY}.range`, { from: time(data.range.from), to: time(data.range.to) })}
          </p>
        )}
      </div>
      {data ? (
        <>
          {data.topics !== null && (
            <Group title={t(`${KEY}.topics`)}>
              {data.topics.length ? (
                <ul className="divide-y divide-border">
                  {data.topics.map((topic) => (
                    <TopicItem key={topic.topic_key} topic={topic} linked={linked} t={t} />
                  ))}
                </ul>
              ) : topicsNotCollectedYet(data) ? (
                <p className="py-3 text-sm text-muted-foreground">{t(`${KEY}.noTopicData`)}</p>
              ) : (
                empty
              )}
            </Group>
          )}
          <Group title={t(`${KEY}.stocks`)}>
            {data.stocks.length ? (
              <ul className="divide-y divide-border">
                {data.stocks.map((stock) => (
                  <StockItem key={stock.ticker} stock={stock} linked={linked} t={t} />
                ))}
              </ul>
            ) : (
              empty
            )}
          </Group>
          <p className="flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums text-muted-foreground">
            <span>
              {t(`${KEY}.coverage`, {
                creators: String(data.coverage.creators),
                videos: String(data.coverage.videos),
              })}
            </span>
            {linked && (
              <Link href={EXPLORER} className="hover:text-foreground hover:underline">
                {t(`${KEY}.viewAll`)}
              </Link>
            )}
          </p>
        </>
      ) : resource.loading ? (
        <div className="space-y-3">
          <span className="sr-only">{t("common.loadingStatus")}</span>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-12 w-full rounded-lg" aria-hidden="true" />
          ))}
        </div>
      ) : (
        <p role="alert" className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          {t(`${KEY}.failed`)}
          <Button size="sm" variant="outline" onClick={resource.refresh}>
            {t("common.retry")}
          </Button>
        </p>
      )}
    </section>
  );
}
