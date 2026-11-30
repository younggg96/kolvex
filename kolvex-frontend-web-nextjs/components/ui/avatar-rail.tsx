"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCopy } from "@/components/decision/shared";
import { listRevealClass } from "@/components/ui/list-card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

// Solid, raised and centred on the avatar row so the control reads clearly
// over photos; only pointer devices with hover get it (touch scrolls natively).
const scrollButtonClass =
  "absolute top-[21px] z-10 hidden size-10 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-md transition-colors hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary md:top-[28px] [@media(hover:hover)]:inline-flex";

export interface AvatarRailItem {
  id: string;
  label: string;
  avatar: ReactNode;
  href?: string;
  updateLabel?: string;
  /** Count shown on the avatar's corner; hidden when 0. Screen readers get it from updateLabel. */
  badge?: number;
}

export function AvatarRail({
  items,
  label,
  selected,
  onSelect,
}: {
  items: AvatarRailItem[];
  label: string;
  selected?: string;
  onSelect: (id: string) => void;
}) {
  const c = useCopy();
  const rail = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState(false);
  const [right, setRight] = useState(false);

  const updateEdges = useCallback(() => {
    const element = rail.current;
    if (!element) return;
    setLeft(element.scrollLeft > 1);
    setRight(element.scrollLeft + element.clientWidth < element.scrollWidth - 1);
  }, []);

  useEffect(() => {
    const element = rail.current;
    if (!element) return;
    updateEdges();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(updateEdges);
    observer.observe(element);
    return () => observer.disconnect();
  }, [items.length, updateEdges]);

  useEffect(() => {
    const element = rail.current;
    const active = element?.querySelector<HTMLElement>('[data-avatar-selected="true"]');
    if (!element || !active) return;
    const bounds = element.getBoundingClientRect();
    const buttonBounds = active.getBoundingClientRect();
    if (buttonBounds.left < bounds.left) element.scrollLeft += buttonBounds.left - bounds.left;
    else if (buttonBounds.right > bounds.right)
      element.scrollLeft += buttonBounds.right - bounds.right;
  }, [selected]);

  function scroll(direction: number) {
    const element = rail.current;
    if (!element) return;
    element.scrollBy({
      left: direction * element.clientWidth * 0.75,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }

  return (
    <div className="relative min-w-0">
      <div
        ref={rail}
        onScroll={updateEdges}
        className="scrollbar-hide overflow-x-auto overscroll-x-contain px-1"
      >
        <ul className="flex w-max min-w-full items-start gap-2 md:gap-3" aria-label={label}>
          {items.map((item) => {
            const isSelected = selected === item.id;
            const itemProps = {
              "data-avatar-selected": isSelected,
              "aria-label": item.updateLabel ? `${item.label} · ${item.updateLabel}` : item.label,
              title: item.updateLabel ? `${item.label} · ${item.updateLabel}` : item.label,
              className: cn(
                "group/avatar flex w-[82px] cursor-pointer flex-col items-center gap-1 rounded-xl px-1 pb-1 pt-1 text-center text-[12px] leading-5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary md:w-[96px] md:text-sm",
                isSelected
                  ? "font-semibold text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              ),
            };
            const content = (
              <>
                <span
                  aria-hidden="true"
                  data-recent={item.updateLabel ? "true" : undefined}
                  className={cn(
                    "relative flex size-[74px] items-center justify-center rounded-full border-2 p-[3px] motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out motion-safe:group-hover/avatar:-translate-y-0.5 motion-safe:group-active/avatar:scale-95 md:size-[88px]",
                    item.updateLabel ? "border-primary" : "border-transparent",
                  )}
                >
                  <span className="flex size-full items-center justify-center overflow-hidden rounded-full bg-muted [&>*]:size-full">
                    {item.avatar}
                  </span>
                  {item.badge ? (
                    <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold leading-none tabular-nums text-primary-foreground ring-2 ring-background md:h-6 md:min-w-6 md:text-xs">
                      {item.badge > 99 ? "99+" : item.badge}
                    </span>
                  ) : null}
                </span>
                <span className="w-full truncate">{item.label}</span>
                <span
                  aria-hidden="true"
                  className={cn("h-0.5 w-4 rounded-full", isSelected && "bg-foreground")}
                />
              </>
            );
            return (
              <li key={item.id} className={cn("shrink-0", listRevealClass)}>
                {item.href ? (
                  <a
                    {...itemProps}
                    href={item.href}
                    aria-current={isSelected ? "true" : undefined}
                    onClick={(event) => {
                      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                      event.preventDefault();
                      onSelect(item.id);
                    }}
                  >
                    {content}
                  </a>
                ) : (
                  <button
                    {...itemProps}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => onSelect(item.id)}
                  >
                    {content}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      {left && (
        <button
          type="button"
          className={cn(scrollButtonClass, "left-0")}
          aria-label={c("Scroll left", "向左浏览")}
          onClick={() => scroll(-1)}
        >
          <ChevronLeft aria-hidden="true" className="size-5" />
        </button>
      )}
      {right && (
        <button
          type="button"
          className={cn(scrollButtonClass, "right-0")}
          aria-label={c("Scroll right", "向右浏览")}
          onClick={() => scroll(1)}
        >
          <ChevronRight aria-hidden="true" className="size-5" />
        </button>
      )}
    </div>
  );
}

/** Placeholder with AvatarRail's exact item box (avatar, one label line, selection bar). Decorative. */
export function AvatarRailSkeleton({ count = 10 }: { count?: number }) {
  return (
    <div aria-hidden="true" className="min-w-0 overflow-hidden px-1">
      <div className="flex w-max gap-2 md:gap-3">
        {Array.from({ length: count }, (_, i) => (
          <div
            key={i}
            className="flex w-[82px] shrink-0 flex-col items-center gap-1 px-1 pb-1 pt-1 text-[12px] leading-5 md:w-[96px] md:text-sm"
          >
            <Skeleton className="size-[74px] rounded-full md:size-[88px]" />
            <span className="flex h-5 items-center">
              <Skeleton className="h-3.5 w-12 rounded-md" />
            </span>
            <span className="h-0.5" />
          </div>
        ))}
      </div>
    </div>
  );
}
