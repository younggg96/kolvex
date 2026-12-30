"use client";

import {
  useLayoutEffect,
  useEffect,
  useRef,
  type ComponentPropsWithoutRef,
  type CSSProperties,
} from "react";
import { cn } from "@/lib/utils";
import { Card } from "./card";

// The server has no layout; hydration sets the attribute before the next paint.
const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

let observer: IntersectionObserver | null = null;

/** One observer for the page: each element is told once that it has come into view. */
function sharedObserver() {
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        (entry.target as HTMLElement).dataset.motion = "in";
        observer?.unobserve(entry.target);
      }
    },
    { rootMargin: "0px 0px -16px 0px" },
  );
  return observer;
}

/**
 * Holds the `data-*` entrance animations inside an element (see "Data motion" in
 * app/globals.css) until it scrolls into view. They play once and never on a refresh.
 */
export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useBrowserLayoutEffect(() => {
    const element = ref.current;
    if (!element || !("IntersectionObserver" in window)) return;
    if (element.dataset.motion !== "in") {
      element.dataset.motion = "wait";
      sharedObserver().observe(element);
    }
    return () => observer?.unobserve(element);
  }, []);
  return ref;
}

/** Place in a row or group: each step starts 40ms after the one before. */
export const revealOrder = (index: number) => ({ "--reveal-order": index }) as CSSProperties;

/** Place within one card: tiles, columns and digits follow each other by 20ms. */
export const revealStep = (index: number) => ({ "--reveal-step": index }) as CSSProperties;

type RevealProps = {
  order?: number;
  /** false only times what is inside; the element itself stays put. */
  rise?: boolean;
};

export function Reveal({
  order = 0,
  rise = true,
  className,
  style,
  ...props
}: ComponentPropsWithoutRef<"div"> & RevealProps) {
  const ref = useReveal<HTMLDivElement>();
  return (
    <div
      ref={ref}
      className={cn(rise && "data-rise", className)}
      style={{ ...revealOrder(order), ...style }}
      {...props}
    />
  );
}

export function RevealCard({
  order = 0,
  className,
  style,
  ...props
}: ComponentPropsWithoutRef<typeof Card> & { order?: number }) {
  const ref = useReveal<HTMLDivElement>();
  return (
    <Card
      ref={ref}
      className={cn("data-rise", className)}
      style={{ ...revealOrder(order), ...style }}
      {...props}
    />
  );
}
