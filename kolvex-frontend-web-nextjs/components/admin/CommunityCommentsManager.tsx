"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useCopy } from "@/components/decision/shared";
import { ManagedCommentList } from "@/components/community/ManagedCommentList";
import { Button } from "@/components/ui/button";
import { ListRowsSkeleton } from "@/components/ui/content-loading";
import { SearchInput } from "@/components/ui/search-input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SettingsGroup } from "@/components/ui/settings-group";
import {
  type AdminCommentStatus,
  type ManagedComment,
  type ManagedCommentsPage,
  getAdminComments,
} from "@/lib/portfolioCommunity";

/** Admin: every community comment, searchable by text, with delete and restore. */
export default function CommunityCommentsManager() {
  const c = useCopy();
  const [status, setStatus] = useState<AdminCommentStatus>("active");
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState<ManagedCommentsPage | null>(null);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  // Search after typing pauses, not on every key.
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(draft.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [draft]);

  const load = useCallback(
    (signal?: AbortSignal) => {
      setFailed(false);
      setPage(null);
      getAdminComments({ status, q: query }, signal)
        .then(setPage)
        .catch((error) => {
          if ((error as Error)?.name !== "AbortError") setFailed(true);
        });
    },
    [status, query],
  );

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function loadMore() {
    if (!page?.next_cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const next = await getAdminComments({ status, q: query, before: page.next_cursor });
      setPage((prev) =>
        prev ? { ...next, comments: [...prev.comments, ...next.comments] } : next,
      );
    } catch {
      toast.error(c("Couldn't load more.", "加载失败，请重试。"));
    } finally {
      setLoadingMore(false);
    }
  }

  function changed(comment: ManagedComment, action: "deleted" | "restored") {
    setPage((prev) => {
      if (!prev) return prev;
      // In the "all" view the row stays and flips state; elsewhere it leaves the filter.
      const comments =
        status === "all"
          ? prev.comments.map((item) =>
              item.id === comment.id
                ? {
                    ...item,
                    deleted: action === "deleted",
                    deleted_at: action === "deleted" ? new Date().toISOString() : null,
                    can_delete: action === "restored",
                    can_restore: action === "deleted",
                  }
                : item,
            )
          : prev.comments.filter((item) => item.id !== comment.id);
      return { ...prev, comments };
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <SearchInput
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={c("Search comment text", "搜索留言内容")}
          aria-label={c("Search comment text", "搜索留言内容")}
          containerClassName="min-w-[14rem] flex-1"
          className="w-full"
        />
        <SegmentedControl
          label={c("Comment status", "留言状态")}
          size="sm"
          value={status}
          onChange={setStatus}
          options={[
            { value: "active", label: c("Visible", "正常") },
            { value: "deleted", label: c("Deleted", "已删除") },
            { value: "all", label: c("All", "全部") },
          ]}
        />
      </div>

      <SettingsGroup>
        {failed ? (
          <div role="alert" className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
            <span className="text-muted-foreground">
              {c("Comments could not be loaded.", "留言加载失败。")}
            </span>
            <Button variant="outline" size="sm" onClick={() => load()}>
              {c("Retry", "重试")}
            </Button>
          </div>
        ) : page === null ? (
          <ListRowsSkeleton label={c("Loading comments", "正在加载留言")} rows={5} />
        ) : page.comments.length === 0 ? (
          <p className="px-4 py-3 text-sm text-muted-foreground">
            {query ? c("No comments match.", "没有匹配的留言。") : c("No comments.", "没有留言。")}
          </p>
        ) : (
          <>
            <ManagedCommentList comments={page.comments} show="both" onChange={changed} />
            {page.next_cursor && (
              <div className="flex justify-center border-t border-border px-4 py-3">
                <Button variant="outline" size="sm" disabled={loadingMore} onClick={loadMore}>
                  {c("Load more", "加载更多")}
                </Button>
              </div>
            )}
          </>
        )}
      </SettingsGroup>
    </div>
  );
}
