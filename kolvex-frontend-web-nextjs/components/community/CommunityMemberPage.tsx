"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, Loader2 } from "lucide-react";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { useCopy } from "@/components/decision/shared";
import { Button } from "@/components/ui/button";
import { ContentLoading } from "@/components/ui/content-loading";
import { ListCard, ListEmptyState } from "@/components/ui/list-card";
import { EquityPositionsTable } from "@/components/portfolio/EquityPositionsTable";
import { OptionPositionsTable } from "@/components/portfolio/OptionPositionsTable";
import { useEquitySort, useOptionSort } from "@/components/portfolio/hooks/usePortfolioSort";
import { useStockDataCache } from "@/components/portfolio/hooks/useStockDataCache";
import { useCachedResource } from "@/hooks/useCachedResource";
import { useTranslation } from "@/lib/i18n";
import { withSign } from "@/lib/format";
import {
  COMMUNITY_CACHE_PREFIX,
  type CommunityMember,
  communityColumns,
  communityPosition,
  getCommunityMember,
  holdingTicker,
  memberName,
} from "@/lib/portfolioCommunity";
import { CommunityComments } from "./CommunityComments";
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
        <div className="mx-auto w-full min-w-0 px-[16px] pb-16 pt-4 md:px-8 md:py-8">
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
          <p className="text-sm text-muted-foreground">{synced(member)}</p>
        </div>
      </header>

      <dl className="mb-8 flex flex-wrap gap-x-10 gap-y-4">
        {stats.map((stat) => (
          <div key={stat.label}>
            <dt className="text-xs text-muted-foreground">{stat.label}</dt>
            <dd className="figure mt-1 text-3xl font-semibold tabular-nums leading-none tracking-tight">
              {stat.value}
            </dd>
          </div>
        ))}
      </dl>

      <MemberHoldings member={member} />
      <CommunityComments ownerId={member.user_id} />
    </>
  );
}

const noop = () => {};

/** The member's holdings in the Portfolio page's tables, minus the columns they keep private. */
function MemberHoldings({ member }: { member: CommunityMember }) {
  const c = useCopy();
  const { fetchSparklines } = useStockDataCache();
  const [sparklines, setSparklines] = useState<Map<string, number[]>>(new Map());
  const equitySort = useEquitySort();
  const optionSort = useOptionSort();

  const { equities, options } = useMemo(() => {
    const positions = member.holdings.map((holding) => communityPosition(holding, member));
    return {
      equities: positions.filter((pos) => pos.position_type !== "option"),
      options: positions.filter((pos) => pos.position_type === "option"),
    };
  }, [member]);

  const symbolsKey = useMemo(
    () => Array.from(new Set(member.holdings.map((holding) => holdingTicker(holding)))).join(","),
    [member.holdings],
  );
  useEffect(() => {
    if (!symbolsKey) return;
    let cancelled = false;
    fetchSparklines(symbolsKey.split(","), false).then((data) => {
      if (!cancelled) setSparklines(data);
    });
    return () => {
      cancelled = true;
    };
  }, [symbolsKey, fetchSparklines]);

  if (member.holdings.length === 0) {
    return (
      <ListCard>
        <ListEmptyState title={c("No holdings shared.", "没有公开的持仓。")} />
      </ListCard>
    );
  }

  return (
    <ListCard className="overflow-hidden !p-0 sm:!p-0">
      <EquityPositionsTable
        positions={equitySort.sortPositions(equities)}
        columns={communityColumns(member.visible, "equity")}
        isOwner={false}
        isPublic
        sortKey={equitySort.sortKey}
        sortDir={equitySort.sortDir}
        onSort={equitySort.handleSort}
        sparklineDataMap={sparklines}
        onToggleVisibility={noop}
      />
      {options.length > 0 && (
        <OptionPositionsTable
          positions={optionSort.sortPositions(options)}
          columns={communityColumns(member.visible, "option")}
          isOwner={false}
          isPublic
          sortKey={optionSort.sortKey}
          sortDir={optionSort.sortDir}
          onSort={optionSort.handleSort}
          sparklineDataMap={sparklines}
          onToggleVisibility={noop}
        />
      )}
    </ListCard>
  );
}
