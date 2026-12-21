"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import KolvexWordmark from "@/components/common/KolvexWordmark";
import { Button } from "@/components/ui/button";
import ThemeToggle from "@/components/theme/ThemeToggle";
import { useCopy } from "@/components/decision/shared";
import { SUPPORTED_LOCALES, useTranslation } from "@/lib/i18n";
import { isProductFeatureEnabled } from "@/lib/productFeatures";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useAuth } from "@/hooks/useAuth";
import { ENGLISH_READING_PATH } from "@/lib/publicRoutes";
import { SIGNUP_HREF } from "./SignupPrompt";

const readingLocales = [...SUPPORTED_LOCALES].reverse();

const links = [
  { href: "/research", en: "Stock research", zh: "股票研究" },
  { href: "/creators", en: "Creator opinions", zh: "博主观点" },
  { href: "/stocks", en: "Stock directory", zh: "股票目录" },
  { href: "/earnings", en: "Earnings", zh: "财报日历" },
  { href: "/compare", en: "Compare", zh: "股票对比" },
  { href: "/daily", en: "Daily digest", zh: "美股日报" },
  { href: "/valuation", en: "Valuation", zh: "估值计算" },
  { href: "/congress", en: "Congress trades", zh: "国会交易" },
  { href: "/social", en: "Social media", zh: "社交媒体" },
  ...(isProductFeatureEnabled("personUpdates")
    ? [{ href: "/tracker", en: "Updates", zh: "动态" }]
    : []),
];

export function ReadingHeader() {
  const router = useRouter();
  const current = usePathname();
  const pathname = current.replace(/^\/en\//, "/");
  const paired = (url: string) => ENGLISH_READING_PATH.test(url);
  const activeHref = links.find(
    ({ href }) =>
      pathname === href ||
      pathname.startsWith(`${href}/`) ||
      (href === "/creators" && pathname.startsWith("/share/creators/")),
  )?.href;
  const c = useCopy();
  const { locale, setLocale } = useTranslation();
  const { isAuthenticated } = useAuth();
  const header = useRef<HTMLElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const indicator = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const root = header.current!;
    const tools = toolbar.current!;
    const thumb = indicator.current!;
    const tabs = root.querySelector<HTMLElement>('[data-slot="segmented-control"]')!;
    const updateIndicator = () => {
      const { scrollLeft, scrollWidth, clientWidth } = tabs;
      thumb.parentElement!.hidden = scrollWidth <= clientWidth + 1;
      if (!clientWidth) return;
      thumb.style.width = (100 * clientWidth) / scrollWidth + "%";
      thumb.style.transform = "translateX(" + (100 * scrollLeft) / clientWidth + "%)";
    };
    const resize = new ResizeObserver(() => {
      root.style.setProperty("--tools-height", tools.offsetHeight + "px");
      updateIndicator();
    });
    resize.observe(tools);
    resize.observe(tabs);
    tabs.addEventListener("scroll", updateIndicator, { passive: true });
    // Transform the sticky header without shrinking the page or moving the scroll anchor.
    const compactScreen = window.matchMedia("(max-width: 767px)");
    let anchor = Math.max(0, window.scrollY);
    delete root.dataset.compact;
    const onScroll = () => {
      if (!compactScreen.matches) return;
      const y = Math.max(0, window.scrollY);
      if (y > 0 && Math.abs(y - anchor) < 12) return;
      if (y > anchor && y > tools.offsetHeight && !tools.querySelector(":focus-visible"))
        root.dataset.compact = "true";
      else if (y < anchor || y === 0) delete root.dataset.compact;
      anchor = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      tabs.removeEventListener("scroll", updateIndicator);
      resize.disconnect();
    };
  }, [current, locale]);

  return (
    <header
      ref={header}
      className="reading-header glass-header sticky top-0 z-40 border-b motion-safe:transition-transform motion-safe:duration-200 max-md:data-[compact=true]:translate-y-[calc(6px-var(--tools-height))]"
    >
      <div
        ref={toolbar}
        onFocusCapture={() => {
          if (header.current) delete header.current.dataset.compact;
        }}
        className="mx-auto flex min-h-16 max-w-[70rem] items-center justify-between gap-2 max-[380px]:gap-1 px-[16px] py-2.5 md:px-8"
      >
        <Link
          href="/"
          className="inline-flex shrink-0 items-center gap-2 rounded-sm text-xl font-extrabold focus-visible:outline-none"
        >
          <KolvexWordmark height={19} />
        </Link>
        <div className="flex flex-wrap items-center justify-end gap-1 sm:gap-2">
          <div
            role="group"
            aria-label={c("Reading language", "阅读语言")}
            className="flex items-center gap-1"
          >
            {readingLocales.map(({ value, nativeLabel }) => (
              <Button
                key={value}
                type="button"
                variant="ghost"
                size="sm"
                lang={value === "zh" ? "zh-CN" : "en"}
                aria-pressed={locale === value}
                className="min-h-11 px-2 max-[380px]:!px-1.5 text-xs aria-pressed:bg-foreground/[0.08] aria-pressed:text-foreground"
                onClick={() => {
                  setLocale(value);
                  if (paired(pathname)) router.push((value === "en" ? "/en" : "") + pathname);
                }}
              >
                {nativeLabel}
              </Button>
            ))}
          </div>
          <ThemeToggle
            labels={{
              light: c("Switch to light mode", "切换到浅色模式"),
              dark: c("Switch to dark mode", "切换到深色模式"),
            }}
          />
          {isAuthenticated ? (
            <Button asChild variant="outline" size="sm" className="max-[380px]:!px-2">
              <Link href="/dashboard" aria-label={c("Open workspace", "打开工作台")}>
                <span className="sm:hidden">{c("Workspace", "工作台")}</span>
                <span className="hidden sm:inline">{c("Open workspace", "打开工作台")}</span>
              </Link>
            </Button>
          ) : (
            // Cached HTML and the first paint assume a signed-out reader, the common case.
            <Button asChild size="sm" className="max-[380px]:!px-2">
              <Link href={SIGNUP_HREF} aria-label={c("Sign up free", "免费注册")}>
                <span className="sm:hidden">{c("Sign up", "注册")}</span>
                <span className="hidden sm:inline">{c("Sign up free", "免费注册")}</span>
              </Link>
            </Button>
          )}
        </div>
      </div>
      <div className="relative mx-auto flex max-w-[70rem] px-[16px] pb-3 md:px-8">
        <SegmentedControl
          key={locale}
          asChild
          semantics="nav"
          label={c("Public reading", "公开阅读")}
          className="w-full !p-1 max-sm:snap-x sm:w-fit"
          // The shared gap is 0.125rem. Fit five Chinese labels or three longer ones.
          itemClassName={`!min-h-[40px] max-sm:snap-center max-sm:!px-1 ${
            locale === "zh"
              ? "max-sm:!text-[14px] max-sm:basis-[calc(20%-0.1rem)] max-[374px]:!basis-[calc((100%-0.25rem)/3)]"
              : "max-sm:!text-[13px] max-sm:basis-[calc((100%-0.25rem)/3)]"
          }`}
          value={activeHref}
          options={links.map(({ href, en, zh }) => ({
            value: href,
            label: (
              <Link href={locale === "en" && paired(href) ? "/en" + href : href}>{c(en, zh)}</Link>
            ),
          }))}
        />
        <span
          hidden
          aria-hidden="true"
          className="absolute bottom-1 left-1/2 h-[3px] w-14 -translate-x-1/2 overflow-hidden rounded-full bg-foreground/10"
        >
          <span ref={indicator} className="block h-full rounded-full bg-muted-foreground" />
        </span>
      </div>
    </header>
  );
}
