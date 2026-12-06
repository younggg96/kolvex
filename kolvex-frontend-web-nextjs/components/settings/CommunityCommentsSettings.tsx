"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useCopy } from "@/components/decision/shared";
import { ManagedCommentList } from "@/components/community/ManagedCommentList";
import { Button } from "@/components/ui/button";
import { ListRowsSkeleton } from "@/components/ui/content-loading";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SettingsGroup, SettingsRow } from "@/components/ui/settings-group";
import { Switch } from "@/components/ui/switch";
import {
  type CommunityMembership,
  type ManagedCommentsPage,
  type MyCommentsScope,
  getCommunityMembership,
  getMyComments,
  setCommunityMembership,
} from "@/lib/portfolioCommunity";

/** Comments in Settings: the "allow comments" switch, comments on my page, and my own comments. */
export function CommunityCommentsSettings({ className }: { className?: string }) {
  const c = useCopy();
  const [membership, setMembership] = useState<CommunityMembership | null>(null);
  const [savingSwitch, setSavingSwitch] = useState(false);
  const [scope, setScope] = useState<MyCommentsScope>("received");
  const [page, setPage] = useState<ManagedCommentsPage | null>(null);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    getCommunityMembership()
      .then(setMembership)
      .catch(() => setMembership(null));
  }, []);

  const load = useCallback((next: MyCommentsScope, signal?: AbortSignal) => {
    setFailed(false);
    setPage(null);
    getMyComments(next, undefined, signal)
      .then(setPage)
      .catch((error) => {
        if ((error as Error)?.name !== "AbortError") setFailed(true);
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    load(scope, controller.signal);
    return () => controller.abort();
  }, [scope, load]);

  async function toggleComments(allow: boolean) {
    if (!membership || savingSwitch) return;
    setSavingSwitch(true);
    try {
      setMembership(await setCommunityMembership(membership.listed, { allow_comments: allow }));
    } catch (error) {
      toast.error(
        error instanceof Error && error.message
          ? error.message
          : c("Couldn't save. Try again.", "保存失败，请重试。"),
      );
    } finally {
      setSavingSwitch(false);
    }
  }

  async function loadMore() {
    if (!page?.next_cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const next = await getMyComments(scope, page.next_cursor);
      setPage((prev) =>
        prev ? { ...next, comments: [...prev.comments, ...next.comments] } : next,
      );
    } catch {
      toast.error(c("Couldn't load more.", "加载失败，请重试。"));
    } finally {
      setLoadingMore(false);
    }
  }

  const allow = membership?.settings?.allow_comments !== false;

  return (
    <SettingsGroup className={className} label={c("Comments", "留言")}>
      {membership?.is_connected && (
        <SettingsRow label={c("Allow comments on my holdings", "允许在我的持仓页留言")}>
          <Switch
            checked={allow}
            disabled={savingSwitch}
            onCheckedChange={(checked) => void toggleComments(checked)}
            aria-label={c("Allow comments on my holdings", "允许在我的持仓页留言")}
          />
        </SettingsRow>
      )}
      <div className="border-t border-border px-4 py-3 first:border-t-0">
        <SegmentedControl
          label={c("Which comments", "留言范围")}
          size="sm"
          value={scope}
          onChange={setScope}
          options={[
            { value: "received", label: c("On my page", "我收到的") },
            { value: "posted", label: c("Written by me", "我发的") },
          ]}
        />
      </div>
      {failed ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 border-t border-border px-4 py-3 text-sm"
        >
          <span className="text-muted-foreground">
            {c("Comments could not be loaded.", "留言加载失败。")}
          </span>
          <Button variant="outline" size="sm" onClick={() => load(scope)}>
            {c("Retry", "重试")}
          </Button>
        </div>
      ) : page === null ? (
        <ListRowsSkeleton label={c("Loading comments", "正在加载留言")} rows={3} />
      ) : page.comments.length === 0 ? (
        <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground">
          {c("No comments yet.", "还没有留言。")}
        </p>
      ) : (
        <div className="border-t border-border">
          <ManagedCommentList
            comments={page.comments}
            show={scope === "received" ? "author" : "owner"}
            onChange={(comment) =>
              setPage((prev) =>
                prev
                  ? { ...prev, comments: prev.comments.filter((item) => item.id !== comment.id) }
                  : prev,
              )
            }
          />
          {page.next_cursor && (
            <div className="flex justify-center border-t border-border px-4 py-3">
              <Button variant="outline" size="sm" disabled={loadingMore} onClick={loadMore}>
                {c("Load more", "加载更多")}
              </Button>
            </div>
          )}
        </div>
      )}
    </SettingsGroup>
  );
}
