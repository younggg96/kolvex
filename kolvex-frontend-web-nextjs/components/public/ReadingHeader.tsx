"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import KolvexWordmark from "@/components/common/KolvexWordmark";
import { Button } from "@/components/ui/button";
import ThemeToggle from "@/components/theme/ThemeToggle";
import { useCopy } from "@/components/decision/shared";
import { SUPPORTED_LOCALES, useTranslation } from "@/lib/i18n";
import { isProductFeatureEnabled } from "@/lib/productFeatures";
import { SegmentedControl } from "@/components/ui/segmented-control";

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
  const paired = (url: string) => /^\/(stocks|daily|valuation)(\/|$)/.test(url);
  const activeHref = links.find(({ href }) =>
    pathname === href ||
    pathname.startsWith(`${href}/`) ||
    (href === "/creators" && pathname.startsWith("/share/creators/"))
  )?.href;
  const c = useCopy();
  const { locale, setLocale } = useTranslation();
  return (
    <header className="reading-header glass-header sticky top-0 z-40 border-b">
      <div className="mx-auto flex min-h-16 max-w-[70rem] items-center justify-between gap-2 px-[16px] py-2.5 md:px-8">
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
                className="min-h-11 px-2 text-xs aria-pressed:bg-foreground/[0.08] aria-pressed:text-foreground"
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
          <Button asChild variant="outline" size="sm">
            <Link href="/auth" aria-label={c("Open workspace", "打开工作台")}>
              <span className="sm:hidden">{c("Workspace", "工作台")}</span>
              <span className="hidden sm:inline">{c("Open workspace", "打开工作台")}</span>
            </Link>
          </Button>
        </div>
      </div>
      <div className="mx-auto flex max-w-[70rem] px-[16px] pb-3 md:px-8">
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
              <Link href={locale === "en" && paired(href) ? "/en" + href : href}>
                {c(en, zh)}
              </Link>
            ),
          }))}
        />
      </div>
    </header>
  );
}
