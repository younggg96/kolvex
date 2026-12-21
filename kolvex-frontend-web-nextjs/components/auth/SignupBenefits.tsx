"use client";

import { CandlestickChart, MessagesSquare, Newspaper, Sparkles, Star, Wallet } from "lucide-react";
import { useTranslation } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * What a free account opens up. Every item names a feature that is enabled for any
 * signed-in user today (see lib/productFeatures.ts); keep this list in step with it.
 */
const BENEFITS = [
  {
    icon: MessagesSquare,
    en: [
      "Every creator opinion",
      "Filter YouTube, X, Reddit and Xiaohongshu views by stock or creator, and see how prices moved after each call.",
    ],
    zh: [
      "完整博主观点",
      "按股票或博主筛选 YouTube、X、Reddit、小红书的观点，并回看观点发布后的股价走势。",
    ],
  },
  {
    icon: CandlestickChart,
    en: [
      "Stock workspace",
      "Quotes, technical charts, earnings, option chains and valuation on one page.",
    ],
    zh: ["个股工作台", "行情、技术图表、财报、期权链和估值放在同一页。"],
  },
  {
    icon: Star,
    en: [
      "Watchlist and updates",
      "A watchlist synced to your account, with the last 7 days of opinions and upcoming earnings for each stock.",
    ],
    zh: ["自选股与关注动态", "自选股随账户同步，集中查看每只股票近 7 日的观点和财报日程。"],
  },
  {
    icon: Sparkles,
    en: [
      "AI chat and research",
      "Ask about stocks with a free weekly allowance, or add your own API key.",
    ],
    zh: ["AI 聊天与研究", "每周有免费额度提问和研究股票，也可以填自己的 API Key。"],
  },
  {
    icon: Newspaper,
    en: [
      "Briefs, news and options flow",
      "Morning and evening briefs, the news terminal, and options activity open only to signed-in users.",
    ],
    zh: ["早晚报、新闻与期权异动", "早晚报、新闻终端，以及只对登录用户开放的期权异动。"],
  },
  {
    icon: Wallet,
    en: [
      "Portfolio and paper trading",
      "Import holdings to track your portfolio, or practise with paper trading.",
    ],
    zh: ["持仓与虚拟交易", "导入持仓查看组合表现，或用虚拟交易练手。"],
  },
] as const;

/** Titles only (`compact`) on the sign-up form; titles with one line each elsewhere. */
export function SignupBenefits({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  const { locale } = useTranslation();
  return (
    <ul
      className={cn(
        compact
          ? "grid grid-cols-2 gap-x-4 gap-y-3"
          : "grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-3",
        className,
      )}
    >
      {BENEFITS.map(({ icon: Icon, en, zh }) => {
        const [title, detail] = locale === "zh" ? zh : en;
        return (
          <li key={en[0]} className="flex min-w-0 items-start gap-3">
            <span
              aria-hidden="true"
              className={cn(
                "inline-flex shrink-0 items-center justify-center rounded-full bg-foreground/[0.06] text-foreground",
                compact ? "size-7" : "size-9",
              )}
            >
              <Icon className={compact ? "size-3.5" : "size-4"} />
            </span>
            <span className="min-w-0">
              <span
                className={cn(
                  "block font-medium text-foreground",
                  compact ? "pt-1 text-xs leading-5" : "pt-0.5 text-sm",
                )}
              >
                {title}
              </span>
              {!compact && (
                <span className="mt-1 block text-sm leading-6 text-muted-foreground">{detail}</span>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
