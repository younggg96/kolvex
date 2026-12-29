"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown } from "lucide-react";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/info-tip";
import { ListCard, ListEmptyState } from "@/components/ui/list-card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import CreatorAvatar from "@/components/youtube/CreatorAvatar";
import { useCachedResource } from "@/hooks/useCachedResource";
import { getEconomicIndicators, indicatorPeriod, indicatorValue } from "@/lib/economicIndicators";
import { getFedWatch } from "@/lib/fedwatch";
import { useTranslation } from "@/lib/i18n";
import { formatOpinionDate } from "@/lib/opinionDates";
import { marketStockHref } from "@/lib/stockLinks";
import {
  impactSegments,
  readTopicWindow,
  topicChange,
  topicLabel,
  topicWindowSearch,
  TOPIC_WINDOWS,
  youtubeVideoHref,
  type MarketImpact,
  type TopicWindow,
  type TrendingTopic,
} from "@/lib/topicTrending";
import {
  fedWatchFact,
  indicatorFacts,
  EXPECTATIONS_TAB_HREF,
  MACRO_TAB_HREF,
  TOPIC_MARKET_DATA,
} from "@/lib/topicMarketData";
import { cn } from "@/lib/utils";
import { getTopicViews, getTrendingTopics } from "@/lib/youtubeOpinionsApi";

const EXPLORER = "/dashboard/youtube-opinions";
const TOPICS_KEY = "youtubeOpinions.topics";

type T = (key: string, params?: Record<string, string>) => string;

const IMPACT_FILL: Record<MarketImpact, string> = {
  positive: "bg-positive",
  negative: "bg-negative",
  neutral: "bg-muted-foreground/35",
  mixed: "bg-warning",
};

/** Chinese source text shown in the English interface is marked as such, not translated. */
function SourceText({ text, className }: { text: string; className?: string }) {
  const { t, locale } = useTranslation();
  return (
    <span className={className}>
      <span lang="zh">{text}</span>
      {!locale.startsWith("zh") && (
        <span className="ml-1.5 text-xs text-muted-foreground">
          ({t(`${TOPICS_KEY}.chineseOriginal`)})
        </span>
      )}
    </span>
  );
}

function Change({ topic, t }: { topic: TrendingTopic; t: T }) {
  const change = topicChange(topic.creators, topic.previous_creators);
  const text =
    change.kind === "new"
      ? t(`${TOPICS_KEY}.changeNew`)
      : change.kind === "flat"
        ? t(`${TOPICS_KEY}.changeFlat`)
        : t(`${TOPICS_KEY}.${change.kind === "up" ? "changeUp" : "changeDown"}`, {
            count: String(change.count),
          });
  return (
    <span className="text-sm tabular-nums text-muted-foreground">
      <span className="sr-only">{t(`${TOPICS_KEY}.changeLabel`)} </span>
      {text}
    </span>
  );
}

function ImpactSplit({ topic, t }: { topic: TrendingTopic; t: T }) {
  const segments = impactSegments(topic.impact);
  return (
    <div className="mt-2">
      <div
        className="flex h-1.5 w-full max-w-md gap-px overflow-hidden rounded-full"
        aria-hidden="true"
      >
        {segments.map((segment) => (
          <span
            key={segment.key}
            className={IMPACT_FILL[segment.key]}
            style={{ width: `${segment.share}%` }}
          />
        ))}
      </div>
      <p className="mt-1.5 text-xs tabular-nums text-muted-foreground">
        <span className="sr-only">{t(`${TOPICS_KEY}.impactLabel`)}: </span>
        {segments
          .map((segment) =>
            t(`${TOPICS_KEY}.impact.${segment.key}`, { count: String(segment.count) }),
          )
          .join(" · ")}
      </p>
    </div>
  );
}

const MARKET_KEY = `${TOPICS_KEY}.market`;

/** One line of existing macro data under an expanded topic; same cache keys as the macro tab. */
function MarketLine({
  loading,
  failed,
  expectations = false,
  children,
  t,
}: {
  loading: boolean;
  failed: boolean;
  /** Links to the market expectations tab (FedWatch) instead of the macro tab. */
  expectations?: boolean;
  children: ReactNode;
  t: T;
}) {
  return (
    <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs tabular-nums text-muted-foreground">
      <span className="inline-flex items-center gap-0.5 font-medium text-foreground">
        {t(`${MARKET_KEY}.label`)}
        <InfoTip label={t(`${MARKET_KEY}.howLabel`)}>{t(`${MARKET_KEY}.how`)}</InfoTip>
      </span>
      {loading ? (
        <>
          <span className="sr-only">{t("common.loadingStatus")}</span>
          <Skeleton className="h-4 w-48 self-center" aria-hidden="true" />
        </>
      ) : failed ? (
        <span>{t(`${MARKET_KEY}.unavailable`)}</span>
      ) : (
        <>
          {children}
          <Link
            href={expectations ? EXPECTATIONS_TAB_HREF : MACRO_TAB_HREF}
            className="hover:text-foreground hover:underline"
          >
            {t(`${MARKET_KEY}.${expectations ? "openExpectations" : "open"}`)}
          </Link>
        </>
      )}
    </div>
  );
}

function FedWatchLine({ t }: { t: T }) {
  const { locale } = useTranslation();
  const resource = useCachedResource("/api/market/fedwatch", getFedWatch, {
    ttl: 60_000,
    timeout: 35_000,
  });
  const fact = fedWatchFact(resource.data);
  const percent = (value: number) =>
    new Intl.NumberFormat(locale, {
      style: "percent",
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(value / 100);
  return (
    <MarketLine expectations loading={!fact && resource.loading} failed={!fact} t={t}>
      {fact && (
        <>
          <span>
            {t(`${MARKET_KEY}.nextMeeting`, {
              date: new Intl.DateTimeFormat(locale, {
                month: "numeric",
                day: "numeric",
                timeZone: "UTC",
              }).format(new Date(`${fact.meeting_date}T00:00:00Z`)),
            })}
          </span>
          <span className="text-foreground">
            {t(`${MARKET_KEY}.cut`, { p: percent(fact.cut) })}
          </span>
          <span className="text-foreground">
            {t(`${MARKET_KEY}.unchanged`, { p: percent(fact.unchanged) })}
          </span>
          {fact.hike !== null && (
            <span className="text-foreground">
              {t(`${MARKET_KEY}.hike`, { p: percent(fact.hike) })}
            </span>
          )}
          <span>
            CME FedWatch
            {fact.as_of &&
              ` ${new Intl.DateTimeFormat(locale, {
                month: "numeric",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
                timeZone: "America/Chicago",
              }).format(new Date(fact.as_of))} CT`}
            {fact.stale && t(`${MARKET_KEY}.stale`)}
          </span>
        </>
      )}
    </MarketLine>
  );
}

function IndicatorLine({ ids, t }: { ids: string[]; t: T }) {
  const { locale } = useTranslation();
  const resource = useCachedResource("/api/market/indicators", getEconomicIndicators, {
    ttl: 5 * 60_000,
    timeout: 30_000,
  });
  const facts = indicatorFacts(resource.data, ids);
  const zh = locale.startsWith("zh");
  return (
    <MarketLine loading={!facts.length && resource.loading} failed={!facts.length} t={t}>
      {facts.map((fact) => (
        <span key={fact.id}>
          {zh ? fact.name_zh : fact.name_en}{" "}
          <span className="text-foreground">{indicatorValue(fact.value, fact.unit, locale)}</span>
          {fact.change !== null &&
            ` (${t(`${MARKET_KEY}.change`, {
              change: indicatorValue(fact.change, fact.change_unit, locale, true),
            })})`}{" "}
          · {indicatorPeriod(fact, fact.period, locale)}
          {fact.stale && t(`${MARKET_KEY}.stale`)}
        </span>
      ))}
    </MarketLine>
  );
}

function TopicMarketData({ topicKey, t }: { topicKey: string; t: T }) {
  const mapping = TOPIC_MARKET_DATA[topicKey];
  if (!mapping) return null;
  return mapping.source === "fedwatch" ? (
    <FedWatchLine t={t} />
  ) : (
    <IndicatorLine ids={mapping.ids} t={t} />
  );
}

function TopicViewsList({ topicKey, window, t }: { topicKey: string; window: TopicWindow; t: T }) {
  const { locale } = useTranslation();
  const resource = useCachedResource(
    `/api/youtube-opinions/topics/${topicKey}/views?window=${window}`,
    (signal) => getTopicViews(topicKey, window, signal),
    { ttl: 60_000 },
  );
  const views = resource.data?.views;
  if (!views) {
    return resource.loading ? (
      <div className="space-y-3 pt-3" aria-busy="true">
        <span className="sr-only">{t("common.loadingStatus")}</span>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-14 w-full rounded-lg" />
        ))}
      </div>
    ) : (
      <div
        className="flex flex-wrap items-center gap-3 pt-3 text-sm text-muted-foreground"
        role="alert"
      >
        {t(`${TOPICS_KEY}.viewsFailed`)}
        <Button size="sm" variant="outline" onClick={resource.refresh}>
          {t("common.retry")}
        </Button>
      </div>
    );
  }
  return (
    <ul className="mt-3 divide-y divide-border border-t border-border">
      {views.map((view) => (
        <li key={view.id} className="flex gap-3 py-3">
          <CreatorAvatar
            name={view.channel_title || view.channel_id}
            avatarUrl={view.channel_avatar_url}
            size="sm"
            className="mt-0.5 shrink-0"
          />
          <div className="min-w-0 flex-1 text-sm">
            <p className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">
                {view.channel_title || view.channel_id}
              </span>
              <span>{formatOpinionDate(view.video_published_at, locale)}</span>
              <span>
                · {t(`${TOPICS_KEY}.impactShort.${view.market_impact}`)} ·{" "}
                <span lang="zh">{view.stance}</span>
              </span>
            </p>
            <p className="mt-1 leading-6">
              <SourceText text={view.claim} />
            </p>
            {view.related_tickers.length > 0 && (
              <p className="mt-1 flex flex-wrap gap-2 text-xs">
                {view.related_tickers.map((ticker) => (
                  <Link
                    key={ticker}
                    href={marketStockHref(ticker)}
                    className="font-medium tabular-nums hover:underline"
                  >
                    {ticker}
                  </Link>
                ))}
              </p>
            )}
            <div className="mt-1 flex flex-wrap items-center gap-x-3 text-xs">
              <details className="group">
                <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
                  {t(`${TOPICS_KEY}.quote`)}
                </summary>
                <blockquote className="mt-1 border-l-2 border-border pl-3 text-muted-foreground">
                  {view.evidence_quote}
                </blockquote>
              </details>
              <a
                href={youtubeVideoHref(view.video_id)}
                target="_blank"
                rel="noreferrer"
                className="self-start text-muted-foreground hover:text-foreground hover:underline"
              >
                {t(`${TOPICS_KEY}.watchVideo`)}
              </a>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

function TopicRow({
  topic,
  rank,
  window,
  t,
}: {
  topic: TrendingTopic;
  rank: number;
  window: TopicWindow;
  t: T;
}) {
  const { locale } = useTranslation();
  const [open, setOpen] = useState(false);
  const label = topicLabel(topic.label, locale);
  const panelId = `topic-views-${topic.topic_key}`;
  return (
    <li className="border-b border-border px-4 py-4 last:border-b-0 md:px-5">
      <div className="flex items-start gap-3">
        <span className="w-5 shrink-0 pt-0.5 text-sm tabular-nums text-muted-foreground">
          {rank}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h3 className="font-semibold">{label}</h3>
            <span className="text-sm tabular-nums">
              {t(`${TOPICS_KEY}.creators`, { count: String(topic.creators) })}
            </span>
            <Change topic={topic} t={t} />
          </div>
          <ImpactSplit topic={topic} t={t} />
          <p className="mt-2 line-clamp-2 text-sm leading-6 text-muted-foreground">
            {t(`${TOPICS_KEY}.latest`, {
              creator: topic.latest.channel_title || topic.latest.channel_id,
              date: formatOpinionDate(topic.latest.video_published_at, locale),
            })}{" "}
            <SourceText text={topic.latest.claim} className="text-foreground" />
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="shrink-0"
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={t(`${TOPICS_KEY}.${open ? "hideViews" : "showViews"}`, { topic: label })}
          onClick={() => setOpen((value) => !value)}
        >
          <ChevronDown
            className={cn("h-4 w-4 transition-transform", open && "rotate-180")}
            aria-hidden="true"
          />
        </Button>
      </div>
      {open && (
        <div id={panelId} className="pl-8">
          <TopicMarketData topicKey={topic.topic_key} t={t} />
          <TopicViewsList topicKey={topic.topic_key} window={window} t={t} />
        </div>
      )}
    </li>
  );
}

export default function TopicTrending() {
  const { t, locale } = useTranslation();
  const router = useRouter();
  // ?window=1d|30d keeps the period on refresh and share; read once on mount.
  const [window, setWindow] = useState<TopicWindow | null>(null);
  useEffect(() => {
    setWindow(readTopicWindow(globalThis.location.search));
  }, []);
  const changeWindow = (next: TopicWindow) => {
    setWindow(next);
    globalThis.history.replaceState(
      null,
      "",
      `${globalThis.location.pathname}${topicWindowSearch(next)}`,
    );
  };

  const resource = useCachedResource(
    `/api/youtube-opinions/topics/trending?window=${window}`,
    (signal) => getTrendingTopics(window ?? "7d", signal),
    { ttl: 60_000, enabled: window !== null },
  );
  const data = resource.data;
  const error = resource.error as (Error & { status?: number }) | null;

  const switcher = (
    <SegmentedControl
      label={t("youtubeOpinions.browseBy")}
      semantics="nav"
      className="align-middle md:gap-1"
      size="sm"
      itemClassName="md:min-h-9 md:px-4 md:text-sm"
      value="topics"
      onChange={(tab) => {
        if (tab === "review") router.push(`${EXPLORER}/review`);
        else if (tab !== "topics") router.push(`${EXPLORER}?tab=${tab}`);
      }}
      options={[
        { value: "stocks", label: t("youtubeOpinions.byStock") },
        { value: "creators", label: t("youtubeOpinions.byCreator") },
        { value: "topics", label: t(`${TOPICS_KEY}.tab`) },
        { value: "review", label: t("youtubeOpinions.review.tab") },
      ]}
    />
  );

  return (
    <DashboardLayout title={t("youtubeOpinions.title")}>
      <div className="relative min-h-0 min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full min-w-0 max-w-[100rem] px-[16px] pb-10 pt-[12px] md:px-8 md:pt-7">
          <header className="mb-6 flex min-h-14 flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-1">
              <h2 className="text-xl font-semibold leading-tight tracking-[-0.02em] md:text-[1.75rem]">
                {t(`${TOPICS_KEY}.title`)}
              </h2>
              <InfoTip label={t(`${TOPICS_KEY}.howLabel`)}>{t(`${TOPICS_KEY}.how`)}</InfoTip>
            </div>
            {switcher}
          </header>

          <SegmentedControl
            label={t(`${TOPICS_KEY}.windowLabel`)}
            size="sm"
            className="mb-4"
            value={window ?? "7d"}
            onChange={(next) => changeWindow(next as TopicWindow)}
            options={TOPIC_WINDOWS.map((value) => ({
              value,
              label: t(`${TOPICS_KEY}.window.${value}`),
            }))}
          />

          {data ? (
            <>
              <ListCard>
                {data.topics.length ? (
                  <ol>
                    {data.topics.map((topic, index) => (
                      <TopicRow
                        key={`${data.window}:${topic.topic_key}`}
                        topic={topic}
                        rank={index + 1}
                        window={data.window}
                        t={t}
                      />
                    ))}
                  </ol>
                ) : (
                  <ListEmptyState
                    title={t(`${TOPICS_KEY}.empty`)}
                    action={
                      data.window !== "30d" ? (
                        <Button size="sm" variant="outline" onClick={() => changeWindow("30d")}>
                          {t(`${TOPICS_KEY}.show30d`)}
                        </Button>
                      ) : undefined
                    }
                  />
                )}
              </ListCard>
              <footer className="mt-6 flex flex-wrap gap-x-3 gap-y-1 text-xs leading-5 text-muted-foreground">
                <span className="tabular-nums">
                  {t(`${TOPICS_KEY}.coverage`, {
                    creators: String(data.coverage.creators),
                    videos: String(data.coverage.videos),
                  })}
                </span>
                {data.coverage.since && (
                  <span>
                    ·{" "}
                    {t(`${TOPICS_KEY}.since`, {
                      date: formatOpinionDate(data.coverage.since, locale),
                    })}
                  </span>
                )}
                <span className="tabular-nums">
                  ·{" "}
                  {t(`${TOPICS_KEY}.asOf`, {
                    time: new Intl.DateTimeFormat(locale, {
                      month: "numeric",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    }).format(new Date(data.range.to)),
                  })}
                </span>
              </footer>
            </>
          ) : resource.loading || window === null ? (
            <ListCard className="space-y-4 p-5" aria-busy="true">
              <span className="sr-only">{t("common.loadingStatus")}</span>
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-20 w-full rounded-lg" />
              ))}
            </ListCard>
          ) : (
            <ListCard>
              <ListEmptyState
                alert
                title={t(
                  error?.status === 503 ? `${TOPICS_KEY}.unavailable` : `${TOPICS_KEY}.failed`,
                )}
                action={
                  <Button size="sm" variant="outline" onClick={resource.refresh}>
                    {t("common.retry")}
                  </Button>
                }
              />
            </ListCard>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
