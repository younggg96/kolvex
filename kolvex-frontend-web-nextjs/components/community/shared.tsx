"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useCopy } from "@/components/decision/shared";
import { useTranslation } from "@/lib/i18n";
import { signedPercent } from "@/lib/format";
import { memberName } from "@/lib/portfolioCommunity";
import { cn } from "@/lib/utils";

export function MemberAvatar({
  member,
  className,
}: {
  member: { display_name: string | null; avatar_url: string | null; user_id: string };
  className?: string;
}) {
  const { locale } = useTranslation();
  const name = memberName(member, locale === "zh");
  return (
    <Avatar className={cn("h-10 w-10 shrink-0", className)}>
      {member.avatar_url && <AvatarImage src={member.avatar_url} alt="" />}
      <AvatarFallback className="bg-muted text-sm font-semibold text-muted-on-tint">
        {name.slice(0, 1).toUpperCase()}
      </AvatarFallback>
    </Avatar>
  );
}

/** Return with sign and direction colour; "Private" when the owner keeps it hidden. */
export function ReturnValue({
  value,
  shared,
  className,
}: {
  value: number | null | undefined;
  shared: boolean;
  className?: string;
}) {
  const c = useCopy();
  if (!shared)
    return <span className={cn("text-muted-foreground", className)}>{c("Private", "未公开")}</span>;
  const tone =
    value == null || Math.abs(value) < 0.005
      ? "text-foreground"
      : value > 0
        ? "text-positive"
        : "text-negative";
  return <span className={cn("figure tabular-nums", tone, className)}>{signedPercent(value)}</span>;
}

export function useSyncedLabel() {
  const c = useCopy();
  const { locale } = useTranslation();
  return (stamp: string | null) => {
    if (!stamp) return c("Not synced yet", "尚未同步");
    const date = new Date(stamp);
    if (Number.isNaN(date.getTime())) return c("Not synced yet", "尚未同步");
    const text = date.toLocaleDateString(locale === "zh" ? "zh-CN" : "en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    return c(`Synced ${text}`, `同步于 ${text}`);
  };
}

export function CommunityDisclaimer() {
  const c = useCopy();
  return (
    <p className="mt-10 text-xs leading-5 text-muted-foreground">
      {c(
        "Holdings are shared by members themselves as of their last sync, and weights use the price at that sync. Not investment advice.",
        "持仓由用户自行分享，截至各自最近一次同步，占比按同步时的价格计算。不构成投资建议。",
      )}
    </p>
  );
}
