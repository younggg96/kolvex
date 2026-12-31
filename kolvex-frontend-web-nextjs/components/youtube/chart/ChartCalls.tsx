"use client";

import { useRef } from "react";
import Link from "next/link";
import { ChevronRight, X } from "lucide-react";
import TranslatedText from "@/components/common/TranslatedText";
import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { formatOpinionDate } from "@/lib/opinionDates";
import { creatorOpinionHref } from "@/lib/opinionLinks";
import type { YouTubeOpinion } from "@/lib/youtubeOpinionsApi";
import { cn } from "@/lib/utils";
import CreatorAvatar from "../CreatorAvatar";
import { toneText, type StrengthTone } from "../strength";

type Translate = (key: string, params?: Record<string, string>) => string;

const sentimentTone = (sentiment: YouTubeOpinion["sentiment"]): StrengthTone =>
  sentiment === "bullish" ? "positive" : sentiment === "bearish" ? "negative" : "neutral";

/** Opinions the hover card lists; the pinned card lists them all. */
const SHOWN = 4;
/** Below this plot width the pinned card opens under the chart instead of beside the bar. */
const BESIDE_MIN_WIDTH = 640;

function CallHeading({ opinion, t }: { opinion: YouTubeOpinion; t: Translate }) {
  return (
    <span className="flex min-w-0 items-baseline gap-1.5">
      <span className="truncate font-semibold text-foreground">
        {opinion.channel_title || opinion.channel_id}
      </span>
      <span className={cn("shrink-0 font-semibold", toneText[sentimentTone(opinion.sentiment)])}>
        {t(`youtubeOpinions.${opinion.sentiment}`)}
      </span>
    </span>
  );
}

function CallAvatar({ opinion }: { opinion: YouTubeOpinion }) {
  return (
    <CreatorAvatar
      name={opinion.channel_title || opinion.channel_id}
      avatarUrl={opinion.channel_avatar_url}
      size="xs"
      className="mt-0.5"
    />
  );
}

/** The creator calls on the hovered bar; the caller positions it. */
export function CallsPreview({
  opinions,
  t,
  style,
}: {
  opinions: YouTubeOpinion[];
  t: Translate;
  style: React.CSSProperties;
}) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute top-6 z-10 w-64 max-w-[calc(100%-1rem)] rounded-3xl border border-border bg-background/95 p-2.5 text-xs shadow-lg backdrop-blur"
      style={style}
    >
      <ul className="space-y-2">
        {opinions.slice(0, SHOWN).map((opinion) => (
          <li key={opinion.id} className="flex min-w-0 gap-2">
            <CallAvatar opinion={opinion} />
            <span className="min-w-0">
              <CallHeading opinion={opinion} t={t} />
              {(opinion.summary || opinion.thesis) && (
                <span className="mt-0.5 line-clamp-2 leading-4 text-muted-foreground">
                  {opinion.summary || opinion.thesis}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
      {opinions.length > SHOWN && (
        <p className="mt-2 text-muted-foreground">
          {t("youtubeOpinions.moreCalls", { count: String(opinions.length - SHOWN) })}
        </p>
      )}
    </div>
  );
}

/**
 * The calls of a tapped marker, kept open until dismissed. Each one links to the creator's own
 * page at that opinion. It follows its bar while the chart pans or zooms; a tap on the plot is
 * left to the chart, which moves the card to another marker or closes it.
 */
export function PinnedCalls({
  opinions,
  plot,
  x,
  plotWidth,
  onClose,
  t,
}: {
  opinions: YouTubeOpinion[];
  plot: HTMLElement;
  /** Centre of the pinned bar, in px from the plot's left edge. */
  x: number;
  plotWidth: number;
  onClose: () => void;
  t: Translate;
}) {
  const below = plotWidth < BESIDE_MIN_WIDTH;
  const place = useRef({ plot, x: 0, below });
  place.current = { plot, x: Math.min(Math.max(x, 0), plotWidth), below };
  const anchor = useRef({
    getBoundingClientRect() {
      const at = place.current;
      const rect = at.plot.getBoundingClientRect();
      return at.below
        ? new DOMRect(rect.left + at.x, rect.top, 0, rect.height)
        : new DOMRect(rect.left + at.x, rect.top + 24, 0, 0);
    },
  });
  const inPlot = (target: EventTarget | null) => target instanceof Node && plot.contains(target);
  const closeToPlot = () => {
    onClose();
    plot.focus({ preventScroll: true });
  };

  return (
    <Popover open onOpenChange={(open) => !open && onClose()}>
      <PopoverAnchor virtualRef={anchor} />
      <PopoverContent
        aria-label={t("youtubeOpinions.pinnedCalls")}
        side={below ? "bottom" : x > plotWidth / 2 ? "left" : "right"}
        align={below ? "center" : "start"}
        sideOffset={below ? 4 : 12}
        collisionPadding={8}
        updatePositionStrategy="always"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.currentTarget as HTMLElement).focus({ preventScroll: true });
        }}
        onPointerDownOutside={(event) => {
          if (inPlot(event.target)) event.preventDefault();
        }}
        onFocusOutside={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => {
          event.preventDefault();
          closeToPlot();
        }}
        className="flex max-h-[min(24rem,var(--radix-popover-content-available-height))] !w-80 max-w-[calc(100vw-1rem)] flex-col p-2 text-xs"
      >
        <div className="flex shrink-0 items-center justify-between pl-2">
          <h3 className="font-semibold text-foreground">{t("youtubeOpinions.pinnedCalls")}</h3>
          <Button
            type="button"
            variant="toolbar"
            size="toolbar"
            aria-label={t("common.close")}
            onClick={closeToPlot}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
        {/* The full-screen chart's dialog blocks scrolling outside itself, and this card is portalled. */}
        <ul
          className="min-h-0 overflow-y-auto overscroll-contain"
          onWheel={(event) => event.stopPropagation()}
          onTouchMove={(event) => event.stopPropagation()}
        >
          {opinions.map((opinion) => (
            <li key={opinion.id}>
              <Link
                href={creatorOpinionHref(opinion)}
                className="flex min-w-0 gap-2 rounded-2xl p-2 transition-colors hover:bg-foreground/[0.06] focus-visible:bg-foreground/[0.06] focus-visible:outline-none"
              >
                <CallAvatar opinion={opinion} />
                <span className="min-w-0 flex-1">
                  <CallHeading opinion={opinion} t={t} />
                  <time
                    dateTime={opinion.opinion_date}
                    className="block tabular-nums text-muted-foreground"
                  >
                    {formatOpinionDate(opinion.opinion_date, t("common.intlLocale"))}
                  </time>
                  {(opinion.summary || opinion.thesis) && (
                    <TranslatedText
                      text={opinion.summary || opinion.thesis}
                      className="mt-1 block leading-5 text-foreground/80 [overflow-wrap:anywhere]"
                    />
                  )}
                  <span className="mt-1 inline-flex items-center gap-0.5 font-semibold text-foreground">
                    {t("youtubeOpinions.openCreatorOpinion")}
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
