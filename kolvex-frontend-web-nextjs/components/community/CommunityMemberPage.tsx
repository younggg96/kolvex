"use client";

import Link from "next/link";
import { ChevronLeft, Loader2 } from "lucide-react";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { useCopy } from "@/components/decision/shared";
import { Button } from "@/components/ui/button";
import { ContentLoading } from "@/components/ui/content-loading";
import {
  ListCard,
  ListColumnHeader,
  ListEmptyState,
  ListRow,
  ListRows,
} from "@/components/ui/list-card";
import StockBadge from "@/components/ui/stock-badge";
import { useCachedResource } from "@/hooks/useCachedResource";
import { useTranslation } from "@/lib/i18n";
import { signedPercent, withSign } from "@/lib/format";
import {
  COMMUNITY_CACHE_PREFIX,
  type CommunityHolding,
  type CommunityMember,
  getCommunityMember,
  holdingTicker,
  memberName,
  optionDetail,
} from "@/lib/portfolioCommunity";
import { CommunityDisclaimer, MemberAvatar, ReturnValue, useSyncedLabel } from "./shared";

const usd = (value: number) =>
  `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function CommunityMemberPage({ userId }: { userId: string }) {
  const c = useCopy();
  const member = useCachedResource(`${COMMUNITY_CACHE_PREFIX}/members/${userId}`, (signal) =>
    getCommunityMember(userId, signal),
  );
  const notFound = (member.error as { status?: number } | null)?.status === 404;

  return (
    <DashboardLayout title={c("Community", "社区")}>
      <div className="min-h-0 flex-1 overflow-y-auto bg-background dark:bg-transparent">
        <div className="mx-auto max-w-5xl px-[16px] pb-10 pt-4 md:px-8 md:py-8">
          <Link
            href="/dashboard/community"
            className="mb-4 inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            {c("Community", "社区")}
          </Link>

          {member.data ? (
            <MemberDetail member={member.data} />
          ) : member.loading ? (
            <ContentLoading label={c("Loading holdings", "正在加载持仓")}>
              <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                {c("Loading holdings…", "正在加载持仓…")}
              </p>
            </ContentLoading>
          ) : (
            <ListCard>
              <ListEmptyState
                alert={!notFound}
                title={
                  notFound
                    ? c(
                        "This member isn't sharing holdings in the community.",
                        "该用户没有在社区分享持仓。",
                      )
                    : c("Couldn't load these holdings.", "持仓加载失败。")
                }
                action={
                  notFound ? (
                    <Button asChild variant="outline" size="sm">
                      <Link href="/dashboard/community">{c("Back to community", "返回社区")}</Link>
                    </Button>
                  ) : (
                    <Button variant="outline" size="sm" onClick={member.refresh}>
                      {c("Retry", "重试")}
                    </Button>
                  )
                }
              />
            </ListCard>
          )}

          <CommunityDisclaimer />
        </div>
      </div>
    </DashboardLayout>
  );
}

function MemberDetail({ member }: { member: CommunityMember }) {
  const c = useCopy();
  const { locale } = useTranslation();
  const synced = useSyncedLabel();
  const { visible } = member;
  const stats: { label: string; value: React.ReactNode }[] = [
    {
      label: c("Return", "收益率"),
      value: <ReturnValue value={member.return_percent} shared={visible.return_percent} />,
    },
  ];
  if (visible.positions_count && member.positions_count != null) {
    stats.push({ label: c("Holdings", "持仓数量"), value: member.positions_count });
  }
  if (visible.total_value && member.total_value != null) {
    stats.push({ label: c("Total value (USD)", "总市值（USD）"), value: usd(member.total_value) });
  }
  if (visible.total_pnl && member.total_pnl != null) {
    stats.push({
      label: c("Total P&L (USD)", "总盈亏（USD）"),
      value: withSign(member.total_pnl, usd),
    });
  }

  return (
    <>
      <header className="mb-6 flex items-center gap-4 md:mb-8">
        <MemberAvatar member={member} className="h-14 w-14" />
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-semibold tracking-tight md:text-[2rem]">
            {memberName(member, locale === "zh")}
          </h1>
          <p className="text-sm text-muted-foreground">{synced(member.last_synced_at)}</p>
        </div>
      </header>

      <dl className="mb-8 flex flex-wrap gap-x-10 gap-y-4">
        {stats.map((stat) => (
          <div key={stat.label}>
            <dt className="text-xs text-muted-foreground">{stat.label}</dt>
            <dd className="figure mt-1 text-xl font-semibold tabular-nums">{stat.value}</dd>
          </div>
        ))}
      </dl>

      <h2 className="mb-3 text-lg font-semibold">{c("Holdings", "持仓")}</h2>
      <ListCard>
        {member.holdings.length === 0 ? (
          <ListEmptyState title={c("No holdings shared.", "没有公开的持仓。")} />
        ) : (
          <>
            <ListColumnHeader className="py-2 pl-2">
              <span className="flex-1">{c("Holding", "持仓")}</span>
              {visible.weight && <span className="w-20 text-right">{c("Weight", "占比")}</span>}
              <span className="w-20 text-right">{c("Return", "收益率")}</span>
            </ListColumnHeader>
            <ListRows>
              {member.holdings.map((holding) => (
                <HoldingRow
                  key={`${holding.symbol}-${holding.position_type}`}
                  holding={holding}
                  member={member}
                />
              ))}
            </ListRows>
          </>
        )}
      </ListCard>
    </>
  );
}

function HoldingRow({ holding, member }: { holding: CommunityHolding; member: CommunityMember }) {
  const c = useCopy();
  const { locale } = useTranslation();
  const { visible } = member;
  const option = optionDetail(holding, locale === "zh");
  const extras: string[] = [];
  if (visible.shares && holding.units != null) {
    extras.push(
      holding.position_type === "option"
        ? c(`${holding.units} contracts`, `${holding.units} 张`)
        : c(`${holding.units} shares`, `${holding.units} 股`),
    );
  }
  if (visible.position_value && holding.market_value != null) {
    extras.push(c(`Value ${usd(holding.market_value)}`, `市值 ${usd(holding.market_value)}`));
  }
  if (visible.position_cost && holding.average_cost != null) {
    extras.push(c(`Avg cost ${usd(holding.average_cost)}`, `成本 ${usd(holding.average_cost)}`));
  }
  if (visible.position_pnl && holding.open_pnl != null) {
    const pnl = withSign(holding.open_pnl, usd);
    extras.push(c(`P&L ${pnl}`, `盈亏 ${pnl}`));
  }

  return (
    <ListRow className="min-h-16 py-2 pl-2 max-md:pl-0">
      <StockBadge symbol={holdingTicker(holding)} className="shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm text-foreground">
          {option ?? holding.security_name ?? holdingTicker(holding)}
        </p>
        {extras.length > 0 && (
          <p className="figure truncate text-xs text-muted-foreground">{extras.join(" · ")}</p>
        )}
      </div>
      {visible.weight && (
        <div className="w-20 text-right">
          <span className="sr-only">{c("Weight", "占比")}</span>
          <span className="figure text-sm font-semibold tabular-nums">
            {holding.weight_percent == null ? "—" : `${holding.weight_percent.toFixed(1)}%`}
          </span>
        </div>
      )}
      <div className="w-20 text-right text-sm">
        <span className="sr-only">{c("Return", "收益率")}</span>
        {visible.return_percent ? (
          <ReturnValue value={holding.return_percent} shared />
        ) : (
          <span className="text-muted-foreground">{signedPercent(null)}</span>
        )}
      </div>
    </ListRow>
  );
}
