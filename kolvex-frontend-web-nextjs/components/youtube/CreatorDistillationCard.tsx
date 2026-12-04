"use client";

import { useEffect, useState } from "react";
import { ArrowRight, ExternalLink, Sparkles } from "lucide-react";
import { useCopy } from "@/components/decision/shared";
import { useUserProfileContext } from "@/components/user/UserProfileProvider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ContentLoading } from "@/components/ui/content-loading";
import Disclosure from "@/components/ui/disclosure";
import { InfoTip } from "@/components/ui/info-tip";
import { Skeleton } from "@/components/ui/skeleton";
import { useCachedResource } from "@/hooks/useCachedResource";
import {
  claimSources,
  distillState,
  horizonShares,
  pickText,
  type DistillClaim,
  type DistilledProfile,
  type DistillEvidence,
  type DistillHorizon,
} from "@/lib/creatorDistillation";
import { useTranslation } from "@/lib/i18n";
import { formatOpinionDate } from "@/lib/opinionDates";
import { cn } from "@/lib/utils";
import { getCreatorDistillation, startCreatorDistillation } from "@/lib/youtubeOpinionsApi";

const POLL_MS = 5_000;

const sentimentTone: Record<string, string> = {
  bullish: "text-positive",
  bearish: "text-negative",
};

function useSentimentLabel() {
  const c = useCopy();
  return (value: string | null | undefined) =>
    value === "bullish"
      ? c("Bullish", "看多")
      : value === "bearish"
        ? c("Bearish", "看空")
        : value === "mixed"
          ? c("Mixed", "分歧")
          : c("Neutral", "中性");
}

function Sources({
  claim,
  evidence,
}: {
  claim: DistillClaim;
  evidence: Record<string, DistillEvidence>;
}) {
  const c = useCopy();
  const { locale } = useTranslation();
  const sentiment = useSentimentLabel();
  const sources = claimSources(claim, evidence);
  if (!sources.length) return null;
  return (
    <Disclosure
      className="mt-1"
      title={
        <span className="text-xs font-normal text-muted-foreground">
          {c(`${sources.length} sources`, `${sources.length} 个出处`)}
        </span>
      }
    >
      <ul className="space-y-1.5 pb-1">
        {sources.map((source) => (
          <li key={source.id} className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-xs">
            <span className="tabular-nums text-muted-foreground">
              {formatOpinionDate(source.opinion_date, locale)}
            </span>
            <span className="font-medium">{source.ticker}</span>
            <span className={cn(sentimentTone[source.sentiment || ""] || "text-muted-foreground")}>
              {sentiment(source.sentiment)}
            </span>
            {source.video_url ? (
              <a
                href={source.video_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-w-0 max-w-full items-center gap-1 text-foreground/80 underline-offset-2 hover:underline"
              >
                <span className="truncate">{source.video_title || c("Video", "视频")}</span>
                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
              </a>
            ) : (
              <span className="truncate text-foreground/80">{source.video_title}</span>
            )}
          </li>
        ))}
      </ul>
    </Disclosure>
  );
}

function Claim({
  claim,
  evidence,
  title,
}: {
  claim: DistillClaim;
  evidence: Record<string, DistillEvidence>;
  title?: React.ReactNode;
}) {
  const { locale } = useTranslation();
  return (
    <li className="min-w-0">
      {title && <p className="text-sm font-medium">{title}</p>}
      <p className="text-sm leading-6 text-foreground/85">{pickText(claim.text, locale)}</p>
      <Sources claim={claim} evidence={evidence} />
    </li>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="min-w-0 border-t border-border pt-4">
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      <ul className="space-y-3">{children}</ul>
    </section>
  );
}

function HorizonBar({ horizon }: { horizon: Record<DistillHorizon, number> }) {
  const c = useCopy();
  const labels: Record<DistillHorizon, string> = {
    short: c("Short (≤1 mo)", "短线（≤1 个月）"),
    medium: c("Medium (≤12 mo)", "中线（≤12 个月）"),
    long: c("Long (>12 mo)", "长线（>12 个月）"),
    unspecified: c("Not stated", "未说明"),
  };
  const shades: Record<DistillHorizon, string> = {
    short: "bg-foreground/85",
    medium: "bg-foreground/55",
    long: "bg-foreground/30",
    unspecified: "bg-muted",
  };
  const shares = horizonShares(horizon);
  if (!shares.length) return null;
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{c("Stated horizon", "观点周期")}</p>
      <div className="mt-2 flex h-2 overflow-hidden rounded-full" aria-hidden="true">
        {shares.map((item) => (
          <span key={item.key} className={shades[item.key]} style={{ width: `${item.share}%` }} />
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {shares.map((item) => (
          <li key={item.key} className="inline-flex items-center gap-1.5">
            <span className={cn("h-2 w-2 rounded-full", shades[item.key])} aria-hidden="true" />
            <span className="text-foreground/80">{labels[item.key]}</span>
            <span className="tabular-nums text-muted-foreground">{item.share}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ProfileBody({ data }: { data: DistilledProfile }) {
  const c = useCopy();
  const { locale } = useTranslation();
  const sentiment = useSentimentLabel();
  const { profile, stats, evidence } = data;
  const shiftFacts = new Map(stats.shifts.map((shift) => [shift.ticker, shift]));
  const traits = [
    profile.style && { key: "style", title: c("Style", "风格"), claim: profile.style },
    profile.horizon && {
      key: "horizon",
      title: c("Holding period", "持有周期"),
      claim: profile.horizon,
    },
  ].filter(Boolean) as { key: string; title: string; claim: DistillClaim }[];

  return (
    <div className="space-y-4">
      {profile.one_liner && (
        <div>
          <p className="text-lg font-semibold leading-7 tracking-[-0.01em]">
            {pickText(profile.one_liner.text, locale)}
          </p>
          <Sources claim={profile.one_liner} evidence={evidence} />
        </div>
      )}

      <dl className="flex flex-wrap gap-x-8 gap-y-3 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">{c("Period", "时间跨度")}</dt>
          <dd className="mt-0.5 tabular-nums">
            {formatOpinionDate(stats.first_date, locale)} –{" "}
            {formatOpinionDate(stats.last_date, locale)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">{c("Videos", "视频")}</dt>
          <dd className="mt-0.5 tabular-nums">{stats.video_count}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">{c("Stocks", "股票")}</dt>
          <dd className="mt-0.5 tabular-nums">{stats.ticker_count}</dd>
        </div>
      </dl>
      <HorizonBar horizon={stats.horizon} />

      {traits.length > 0 && (
        <Group title={c("How they invest", "投资方式")}>
          {traits.map((item) => (
            <Claim key={item.key} claim={item.claim} evidence={evidence} title={item.title} />
          ))}
        </Group>
      )}
      {profile.lenses.length > 0 && (
        <Group title={c("What they look at", "判断依据")}>
          {profile.lenses.map((claim, index) => (
            <Claim
              key={index}
              claim={claim}
              evidence={evidence}
              title={claim.label && pickText(claim.label, locale)}
            />
          ))}
        </Group>
      )}
      {profile.themes.length > 0 && (
        <Group title={c("Recurring themes", "常聊主题")}>
          {profile.themes.map((claim, index) => (
            <Claim
              key={index}
              claim={claim}
              evidence={evidence}
              title={
                <span className="flex flex-wrap items-baseline gap-x-2">
                  {claim.label && pickText(claim.label, locale)}
                  {!!claim.tickers?.length && (
                    <span className="text-xs font-normal text-muted-foreground">
                      {claim.tickers.join(" · ")}
                    </span>
                  )}
                </span>
              }
            />
          ))}
        </Group>
      )}
      {profile.risks.length > 0 && (
        <Group title={c("Risks they raise", "常提风险")}>
          {profile.risks.map((claim, index) => (
            <Claim key={index} claim={claim} evidence={evidence} />
          ))}
        </Group>
      )}
      {profile.shifts.length > 0 && (
        <Group title={c("Changed views", "观点转向")}>
          {profile.shifts.map((claim, index) => {
            const fact = claim.ticker ? shiftFacts.get(claim.ticker) : undefined;
            return (
              <Claim
                key={index}
                claim={claim}
                evidence={evidence}
                title={
                  <span className="flex flex-wrap items-center gap-x-1.5">
                    {claim.ticker}
                    {fact && (
                      <span className="inline-flex items-center gap-1 text-xs font-normal">
                        <span className={sentimentTone[fact.from_sentiment]}>
                          {sentiment(fact.from_sentiment)}
                        </span>
                        <ArrowRight
                          className="h-3 w-3 text-muted-foreground"
                          aria-label={c("changed to", "转为")}
                        />
                        <span className={sentimentTone[fact.to_sentiment]}>
                          {sentiment(fact.to_sentiment)}
                        </span>
                        <span className="tabular-nums text-muted-foreground">
                          {formatOpinionDate(fact.to_date, locale)}
                        </span>
                      </span>
                    )}
                  </span>
                }
              />
            );
          })}
        </Group>
      )}
    </div>
  );
}

/** AI 归纳的博主画像；每条结论都能展开到出处视频。只有管理员能生成。 */
export default function CreatorDistillationCard({ channelId }: { channelId: string }) {
  const c = useCopy();
  const { locale } = useTranslation();
  const { profile: user } = useUserProfileContext();
  const isAdmin = Boolean(user?.is_admin);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const resource = useCachedResource(
    `/api/youtube-opinions/creators/${encodeURIComponent(channelId)}/distillation`,
    (signal) => getCreatorDistillation(channelId, signal),
    { ttl: 10 * 60_000 },
  );
  const view = resource.data;
  const state = view ? distillState(view) : null;
  const { refresh } = resource;

  useEffect(() => {
    if (state !== "running") return;
    const timer = window.setInterval(() => {
      if (!document.hidden) refresh();
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [state, refresh]);

  const start = async () => {
    setStarting(true);
    setStartError(null);
    try {
      await startCreatorDistillation(channelId);
      refresh();
    } catch (error) {
      setStartError(error instanceof Error ? error.message : c("Could not start", "无法开始生成"));
    } finally {
      setStarting(false);
    }
  };

  // Readers only see the card once there is something to read.
  if (!isAdmin && !view?.profile) return null;

  const heading = (
    <div className="mb-3 flex min-w-0 items-center gap-1">
      <h2 className="text-lg font-semibold">{c("Creator profile", "博主画像")}</h2>
      <InfoTip label={c("About the creator profile", "关于博主画像")}>
        {c(
          "AI summary of this creator's recorded opinions. Every point links to the videos it is based on. It does not judge whether they were right.",
          "由 AI 根据这位博主已记录的观点归纳，每条结论都能展开查看出处视频；不评价观点对错。",
        )}
      </InfoTip>
    </div>
  );

  const adminControls = isAdmin && view && state !== "running" && state !== "tooFew" && (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <Button
        size="sm"
        variant={view.profile ? "outline" : "default"}
        onClick={start}
        disabled={starting}
      >
        <Sparkles className="h-4 w-4" aria-hidden="true" />
        {view.profile ? c("Regenerate profile", "重新生成画像") : c("Generate profile", "生成画像")}
      </Button>
      <span className="text-xs text-muted-foreground">
        {c("Uses one paid DeepSeek call", "会调用一次 DeepSeek，产生费用")}
      </span>
    </div>
  );

  return (
    <section className="min-w-0" aria-label={c("Creator profile", "博主画像")}>
      {heading}
      <Card className="min-w-0 space-y-4 p-4 sm:p-5">
        {!view && resource.error ? (
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="text-muted-foreground">
              {c("Couldn't load the profile.", "画像加载失败。")}
            </span>
            <Button size="sm" variant="outline" onClick={refresh}>
              {c("Retry", "重试")}
            </Button>
          </div>
        ) : !view ? (
          <ContentLoading label={c("Loading", "加载中")} className="min-h-0">
            <Skeleton className="h-6 w-3/4 rounded-md" />
            <Skeleton className="mt-3 h-4 w-1/2 rounded-md" />
          </ContentLoading>
        ) : (
          <>
            {state === "running" && (
              <p className="text-sm text-muted-foreground" role="status">
                {c("Generating the profile…", "正在生成画像…")}
              </p>
            )}
            {state === "tooFew" && isAdmin && (
              <p className="text-sm text-muted-foreground">
                {c(
                  `Needs at least ${view.min_opinions} opinions (${view.opinion_count} so far).`,
                  `至少需要 ${view.min_opinions} 条观点（目前 ${view.opinion_count} 条）。`,
                )}
              </p>
            )}
            {state === "empty" && isAdmin && (
              <p className="text-sm text-muted-foreground">
                {c("No profile yet.", "还没有画像。")}
              </p>
            )}
            {isAdmin && view.job?.status === "failed" && (
              <p className="text-sm text-negative" role="alert">
                {c("Last run failed", "上次生成失败")}
                {view.job.error ? `${c(": ", "：")}${view.job.error}` : ""}
              </p>
            )}
            {startError && (
              <p className="text-sm text-negative" role="alert">
                {startError}
              </p>
            )}
            {adminControls}
            {view.profile && <ProfileBody data={view.profile} />}
            {view.profile && (
              <p className="border-t border-border pt-3 text-xs text-muted-foreground tabular-nums">
                {view.profile.sampled_count < view.profile.opinion_count
                  ? c(
                      `Based on ${view.profile.sampled_count} of ${view.profile.opinion_count} opinions`,
                      `基于 ${view.profile.opinion_count} 条观点中的 ${view.profile.sampled_count} 条`,
                    )
                  : c(
                      `Based on ${view.profile.opinion_count} opinions`,
                      `基于 ${view.profile.opinion_count} 条观点`,
                    )}
                {" · "}
                {c(
                  `generated ${formatOpinionDate(view.profile.generated_at, locale)}`,
                  `生成于 ${formatOpinionDate(view.profile.generated_at, locale)}`,
                )}
                {!!view.new_opinions_since &&
                  ` · ${c(
                    `${view.new_opinions_since} newer opinions not included`,
                    `之后新增 ${view.new_opinions_since} 条观点未纳入`,
                  )}`}
              </p>
            )}
          </>
        )}
      </Card>
    </section>
  );
}
