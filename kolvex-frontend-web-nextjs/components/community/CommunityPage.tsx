"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { useCopy } from "@/components/decision/shared";
import { Button } from "@/components/ui/button";
import { ContentLoading } from "@/components/ui/content-loading";
import {
  ListCard,
  ListEmptyState,
  ListRow,
  ListRows,
  ListToolbar,
  listRowTargetClass,
} from "@/components/ui/list-card";
import StockBadge from "@/components/ui/stock-badge";
import { useCachedResource } from "@/hooks/useCachedResource";
import { useTranslation } from "@/lib/i18n";
import {
  COMMUNITY_CACHE_PREFIX,
  type CommunityMemberSummary,
  getCommunityMembership,
  getCommunityOverview,
  holdingTicker,
  memberName,
} from "@/lib/portfolioCommunity";
import { cn } from "@/lib/utils";
import { JoinCommunityDialog } from "./JoinCommunityDialog";
import { CommunityDisclaimer, MemberAvatar, ReturnValue, useSyncedLabel } from "./shared";

export default function CommunityPage() {
  const c = useCopy();
  const overview = useCachedResource(COMMUNITY_CACHE_PREFIX, getCommunityOverview);
  const membership = useCachedResource(
    `${COMMUNITY_CACHE_PREFIX}/membership`,
    getCommunityMembership,
  );
  const [dialogOpen, setDialogOpen] = useState(false);
  const listed = Boolean(membership.data?.listed);

  const joinButton = (
    <Button
      variant={listed ? "outline" : "default"}
      size="md"
      onClick={() => setDialogOpen(true)}
      disabled={membership.loading && !membership.data}
    >
      {listed ? c("Sharing settings", "分享设置") : c("Share my holdings", "分享我的持仓")}
    </Button>
  );

  return (
    <DashboardLayout title={c("Community", "社区")}>
      <div className="min-h-0 flex-1 overflow-y-auto bg-background dark:bg-transparent">
        <div className="mx-auto max-w-[100rem] px-[16px] pb-10 pt-4 md:px-8 md:py-8">
          <header className="mb-6 flex flex-wrap items-center justify-between gap-3 md:mb-8">
            <h1 className="text-2xl font-semibold tracking-tight md:text-[2rem]">
              {c("Community holdings", "持仓社区")}
            </h1>
            {joinButton}
          </header>

          {overview.loading && !overview.data ? (
            <ContentLoading label={c("Loading community", "正在加载社区")}>
              <ListCard>
                <p className="flex items-center gap-2 px-2 py-6 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {c("Loading community…", "正在加载社区…")}
                </p>
              </ListCard>
            </ContentLoading>
          ) : !overview.data ? (
            <ListCard>
              <ListEmptyState
                alert
                title={c("Couldn't load the community.", "社区加载失败。")}
                action={
                  <Button variant="outline" size="sm" onClick={overview.refresh}>
                    {c("Retry", "重试")}
                  </Button>
                }
              />
            </ListCard>
          ) : overview.data.members.length === 0 ? (
            <ListCard>
              <ListEmptyState
                title={c("No one has shared their holdings yet.", "还没有人分享持仓。")}
                action={!listed ? joinButton : undefined}
              />
            </ListCard>
          ) : (
            <div className="space-y-10">
              {overview.data.popular_symbols.length > 0 && (
                <section aria-labelledby="community-popular">
                  <h2 id="community-popular" className="mb-3 text-lg font-semibold">
                    {c("Most held", "社区热门持仓")}
                  </h2>
                  <ul className="flex flex-wrap gap-2">
                    {overview.data.popular_symbols.map((item) => (
                      <li key={item.symbol} className="flex items-center gap-2">
                        <StockBadge symbol={item.symbol} />
                        <span className="text-xs text-muted-foreground">
                          {c(
                            `${item.holders} ${item.holders === 1 ? "member" : "members"}`,
                            `${item.holders} 人持有`,
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section aria-labelledby="community-members">
                <ListToolbar className="mb-3">
                  <h2 id="community-members" className="text-lg font-semibold">
                    {c("Shared portfolios", "分享的持仓")}
                  </h2>
                  <span className="text-sm text-muted-foreground">
                    {c(`${overview.data.members_count}`, `${overview.data.members_count} 位用户`)}
                  </span>
                </ListToolbar>
                <ListCard>
                  {overview.error != null && (
                    <p role="alert" className="px-2 pb-2 text-xs text-muted-foreground">
                      {c(
                        "Couldn't refresh; showing earlier data.",
                        "刷新失败，显示的是之前的数据。",
                      )}
                    </p>
                  )}
                  <ListRows>
                    {overview.data.members.map((member) => (
                      <MemberRow key={member.user_id} member={member} />
                    ))}
                  </ListRows>
                </ListCard>
              </section>
            </div>
          )}

          <CommunityDisclaimer />
        </div>
      </div>

      <JoinCommunityDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        membership={membership.data}
        onSaved={() => {
          membership.refresh();
          overview.refresh();
        }}
      />
    </DashboardLayout>
  );
}

function MemberRow({ member }: { member: CommunityMemberSummary }) {
  const c = useCopy();
  const { locale } = useTranslation();
  const synced = useSyncedLabel();
  const name = memberName(member, locale === "zh");
  return (
    <ListRow>
      <Link
        href={`/dashboard/community/${encodeURIComponent(member.user_id)}`}
        className={cn(
          listRowTargetClass,
          "grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3 gap-y-1",
        )}
      >
        <MemberAvatar member={member} className="row-span-2" />
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate font-semibold">{name}</span>
          {member.is_self && (
            <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-on-tint">
              {c("You", "我")}
            </span>
          )}
        </span>
        <span className="text-right text-sm">
          <ReturnValue value={member.return_percent} shared={member.visible.return_percent} />
        </span>
        <span className="col-span-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span className="flex min-w-0 flex-wrap gap-x-2">
            {member.top_holdings.map((holding) => (
              <span key={`${holding.symbol}-${holding.position_type}`} className="figure">
                <span className="font-medium text-foreground">{holdingTicker(holding)}</span>
                {holding.weight_percent != null && ` ${holding.weight_percent.toFixed(1)}%`}
              </span>
            ))}
          </span>
          <span>
            {member.positions_count != null &&
              c(`${member.positions_count} holdings · `, `${member.positions_count} 只持仓 · `)}
            {synced(member.last_synced_at)}
          </span>
        </span>
      </Link>
    </ListRow>
  );
}
