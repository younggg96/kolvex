"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { useCopy } from "@/components/decision/shared";
import {
  COMMUNITY_AMOUNT_KEYS,
  type CommunityMembership,
  type CommunitySettingKey,
  type CommunitySettings,
  communitySettingsFrom,
  setCommunityMembership,
  sharesAmounts,
} from "@/lib/portfolioCommunity";

const LABELS: Record<CommunitySettingKey, [string, string]> = {
  show_position_weight: ["Weight of each holding", "每只持仓的占比"],
  show_pnl_percent: ["Return %", "收益率"],
  show_positions_count: ["Number of holdings", "持仓数量"],
  show_total_value: ["Total value", "总市值"],
  show_total_pnl: ["Total P&L amount", "总盈亏金额"],
  show_shares: ["Shares held", "持股数量"],
  show_position_value: ["Value of each holding", "每只持仓的市值"],
  show_position_pnl: ["P&L amount of each holding", "每只持仓的盈亏金额"],
  show_position_cost: ["Average cost", "持仓成本"],
  allow_comments: ["Allow comments", "允许留言"],
};

const RATIO_KEYS: CommunitySettingKey[] = [
  "show_position_weight",
  "show_pnl_percent",
  "show_positions_count",
];

export function JoinCommunityDialog({
  open,
  onOpenChange,
  membership,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  membership: CommunityMembership | undefined;
  onSaved: (membership: CommunityMembership) => void;
}) {
  const c = useCopy();
  const [settings, setSettings] = useState<CommunitySettings>(() =>
    communitySettingsFrom(membership?.settings ?? null),
  );
  const [saving, setSaving] = useState<"join" | "leave" | null>(null);

  useEffect(() => {
    if (open) setSettings(communitySettingsFrom(membership?.settings ?? null));
  }, [open, membership]);

  const listed = Boolean(membership?.listed);

  async function save(listedNext: boolean) {
    if (saving) return;
    setSaving(listedNext ? "join" : "leave");
    try {
      const result = await setCommunityMembership(listedNext, listedNext ? settings : undefined);
      onSaved(result);
      toast.success(
        listedNext
          ? listed
            ? c("Sharing updated", "分享设置已保存")
            : c("Your holdings are now in the community", "你的持仓已在社区公开")
          : c("Removed from the community", "已从社区移除"),
      );
      onOpenChange(false);
    } catch (error) {
      toast.error(
        error instanceof Error && error.message
          ? error.message
          : c("Could not save. Try again.", "保存失败，请重试。"),
      );
    } finally {
      setSaving(null);
    }
  }

  const row = (key: CommunitySettingKey) => (
    <li key={key} className="flex min-h-11 items-center justify-between gap-4">
      <label htmlFor={`community-${key}`} className="text-sm text-foreground">
        {c(...LABELS[key])}
      </label>
      <Switch
        id={`community-${key}`}
        size="lg"
        checked={settings[key]}
        disabled={Boolean(saving)}
        onCheckedChange={(checked) => setSettings((prev) => ({ ...prev, [key]: checked }))}
      />
    </li>
  );

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>
            {listed ? c("Sharing settings", "分享设置") : c("Share my holdings", "分享我的持仓")}
          </DialogTitle>
        </DialogHeader>

        {membership && !membership.is_connected ? (
          <div className="space-y-4 py-2 text-sm">
            <p>{c("Connect or import a portfolio first.", "请先连接或导入持仓。")}</p>
            <Button asChild>
              <Link href="/dashboard/portfolio">{c("Go to Portfolio", "前往投资组合")}</Link>
            </Button>
          </div>
        ) : (
          <>
            <div className="space-y-4 pt-2">
              <section>
                <h3 className="mb-1 text-xs font-medium text-muted-foreground">
                  {c("Proportions", "比例")}
                </h3>
                <ul>{RATIO_KEYS.map(row)}</ul>
              </section>
              <section>
                <h3 className="mb-1 text-xs font-medium text-muted-foreground">
                  {c("Amounts", "金额")}
                </h3>
                <ul>{COMMUNITY_AMOUNT_KEYS.map(row)}</ul>
              </section>
              {sharesAmounts(settings) && (
                <p
                  role="note"
                  className="rounded-2xl bg-muted px-3 py-2 text-xs leading-5 text-muted-on-tint"
                >
                  {c(
                    "Sharing amounts lets others work out the size of your account.",
                    "公开金额后，其他人可以推算出你的账户规模。",
                  )}
                </p>
              )}
              <section>
                <h3 className="mb-1 text-xs font-medium text-muted-foreground">
                  {c("Comments", "留言")}
                </h3>
                <ul>{row("allow_comments")}</ul>
              </section>
            </div>
            <DialogFooter className="gap-2 sm:justify-between">
              {listed ? (
                <Button
                  variant="outline"
                  onClick={() => save(false)}
                  disabled={Boolean(saving)}
                  className="gap-2"
                >
                  {saving === "leave" && <Loader2 className="h-4 w-4 animate-spin" />}
                  {c("Stop sharing", "退出社区")}
                </Button>
              ) : (
                <Button
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  disabled={Boolean(saving)}
                >
                  {c("Cancel", "取消")}
                </Button>
              )}
              <Button
                onClick={() => save(true)}
                disabled={Boolean(saving) || !membership}
                className="gap-2"
              >
                {saving === "join" && <Loader2 className="h-4 w-4 animate-spin" />}
                {listed ? c("Save", "保存") : c("Share to community", "分享到社区")}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
