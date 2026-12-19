"use client";

import { useEffect, useRef, useState } from "react";
import { ShareButton } from "@/components/share/ShareButton";
import { ArrowUpRight, ChevronDown } from "lucide-react";
import { useCopy } from "@/components/decision/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ListCard, listFeedStaticRowClass } from "@/components/ui/list-card";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import StockBadge from "@/components/ui/stock-badge";
import {
  isFedOfficial,
  personAvatar,
  PERSON_UPDATE_ZONES,
  personUpdateTime,
  type PersonUpdate,
} from "@/lib/personUpdates";
import { normalizeStockSymbol } from "@/lib/stockLinks";
import { cn } from "@/lib/utils";
import { PersonUpdateAvatar } from "./PersonUpdateAvatar";

function UpdateImage({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  // The browser loads the HTTPS URL provided by the editor.
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className="max-h-64 w-auto max-w-full rounded-2xl object-contain sm:max-h-80"
      onError={() => setFailed(true)}
    />
  );
}

/** Opening lines of the summary; the toggle only appears when the text is actually cut off. */
function UpdateSummary({ text }: { text: string }) {
  const c = useCopy();
  const paragraph = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);

  useEffect(() => {
    const element = paragraph.current;
    if (!element || open) return;
    const observer = new ResizeObserver(() =>
      setCut(element.scrollHeight > element.clientHeight + 1),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [open, text]);

  return (
    <div>
      <p
        ref={paragraph}
        className={cn(
          "whitespace-pre-line text-sm leading-6 text-muted-foreground",
          !open && "line-clamp-4",
        )}
      >
        {text}
      </p>
      {(cut || open) && (
        <Button
          type="button"
          variant="ghost"
          size="xs"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="-mb-2 -ml-3 min-h-11"
        >
          {open ? c("Show less", "收起全文") : c("Read more", "展开全文")}
        </Button>
      )}
    </div>
  );
}

function sourceHost(href: string) {
  try {
    return new URL(href).hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
}

function UpdateTime({ person, publishedAt }: { person: string; publishedAt: string }) {
  const c = useCopy();
  const locale = c("en-US", "zh-CN");
  const label = c("Publication time zones", "发布时间与时区");
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="group min-h-[44px] min-w-0 cursor-pointer rounded-md text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
        >
          <span className="block truncate text-sm font-semibold leading-5">{person}</span>
          <span className="flex items-center gap-1 text-xs tabular-nums text-muted-foreground group-hover:text-foreground">
            <time dateTime={publishedAt}>
              {personUpdateTime(publishedAt, locale, PERSON_UPDATE_ZONES[0][0])} PT
            </time>
            <ChevronDown aria-hidden="true" className="size-3 shrink-0" />
          </span>
          <span className="sr-only">{label}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={label}
        className="max-w-[calc(100vw-2rem)] rounded-xl px-3 py-2 motion-reduce:animate-none"
      >
        <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-1.5 text-xs leading-5">
          {PERSON_UPDATE_ZONES.map(([zone, en, zh]) => (
            <div key={zone} className="contents">
              <dt className="text-muted-foreground">{c(en, zh)}</dt>
              <dd className="text-right tabular-nums">
                <time dateTime={publishedAt}>{personUpdateTime(publishedAt, locale, zone)}</time>
              </dd>
            </div>
          ))}
        </dl>
      </PopoverContent>
    </Popover>
  );
}

export function PersonUpdateTimeline({ items }: { items: PersonUpdate[] }) {
  const c = useCopy();
  const impactLabels = {
    high: c("High impact", "高影响"),
    medium: c("Medium impact", "中等影响"),
    low: c("Low impact", "低影响"),
  };

  return (
    <ListCard>
      <ol>
        {items.map((item) => (
          <li
            key={item.id}
            className={cn(listFeedStaticRowClass, "py-5 first:pt-1 last:pb-1 sm:px-2")}
          >
            <article className="space-y-3">
              <header className="flex min-w-0 items-center gap-2.5">
                <PersonUpdateAvatar
                  label={item.person_cn}
                  src={personAvatar(item)}
                  fedOfficial={isFedOfficial(item)}
                  className="size-9"
                />
                <UpdateTime
                  person={c(item.person, item.person_cn)}
                  publishedAt={item.published_at}
                />
                <Badge
                  variant={item.impact === "high" ? "warning" : "outline"}
                  size="sm"
                  className="ml-auto shrink-0"
                >
                  {impactLabels[item.impact]}
                </Badge>
                <ShareButton
                  icon
                  target={{ kind: "person_update", sourceId: item.id }}
                  className="-mr-2"
                />
              </header>

              <div className="space-y-1.5">
                <h2 className="text-pretty text-base font-semibold leading-snug sm:text-lg">
                  {item.title}
                </h2>
                <UpdateSummary text={item.summary} />
              </div>
              {item.image_url && item.image_alt && (
                <UpdateImage key={item.image_url} src={item.image_url} alt={item.image_alt} />
              )}
              <footer className="space-y-1">
                {item.tickers.length > 0 && (
                  <ul
                    className="flex min-w-0 flex-wrap items-center gap-1.5"
                    aria-label={c("Stocks", "相关股票")}
                  >
                    {[...new Set(item.tickers.map(normalizeStockSymbol))].map((ticker) => (
                      <li key={ticker} className="min-w-0">
                        <StockBadge symbol={ticker} />
                      </li>
                    ))}
                  </ul>
                )}
                <div className="flex min-w-0 flex-col gap-x-6 sm:flex-row sm:items-center sm:justify-between">
                  {item.tags.length > 0 && (
                    <ul
                      className="flex min-w-0 flex-wrap items-center gap-1.5 pt-2 sm:py-2"
                      aria-label={c("Topics", "主题")}
                    >
                      {[...new Set(item.tags)].map((tag) => (
                        <li key={tag} className="min-w-0">
                          <span className="block max-w-full rounded-full bg-muted px-2 py-0.5 text-xs text-muted-on-tint">
                            {tag}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <a
                    href={item.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] min-w-0 max-w-full items-center gap-1.5 self-start rounded-sm text-xs font-medium underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary sm:ml-auto sm:max-w-[50%] sm:shrink-0 sm:self-center"
                  >
                    <span className="shrink-0">{c("Original source", "查看原文")}</span>
                    <span className="min-w-0 truncate font-normal text-muted-foreground">
                      {sourceHost(item.source_url)}
                    </span>
                    <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />
                  </a>
                </div>
              </footer>
            </article>
          </li>
        ))}
      </ol>
    </ListCard>
  );
}
