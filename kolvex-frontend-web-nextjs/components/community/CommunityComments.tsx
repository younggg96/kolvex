"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useCopy } from "@/components/decision/shared";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ListCard, ListEmptyState, ListLoadMore } from "@/components/ui/list-card";
import { Textarea } from "@/components/ui/textarea";
import { useTranslation } from "@/lib/i18n";
import {
  COMMENT_MAX_LENGTH,
  type CommunityComment,
  type CommunityCommentsPage,
  commentText,
  deleteCommunityComment,
  getCommunityComments,
  memberName,
  mergeCommentPages,
  postCommunityComment,
  removeComment,
} from "@/lib/portfolioCommunity";
import { cn } from "@/lib/utils";
import { MemberAvatar } from "./shared";

function useRelativeTime() {
  const c = useCopy();
  const { locale } = useTranslation();
  return (stamp: string) => {
    const at = new Date(stamp);
    if (Number.isNaN(at.getTime())) return "";
    const minutes = Math.floor((Date.now() - at.getTime()) / 60000);
    if (minutes < 1) return c("Just now", "刚刚");
    if (minutes < 60) return c(`${minutes}m ago`, `${minutes} 分钟前`);
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return c(`${hours}h ago`, `${hours} 小时前`);
    const days = Math.floor(hours / 24);
    if (days < 7) return c(`${days}d ago`, `${days} 天前`);
    return at.toLocaleDateString(locale === "zh" ? "zh-CN" : "en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };
}

function errorText(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function Composer({
  onSubmit,
  placeholder,
  autoFocus,
  onCancel,
}: {
  onSubmit: (text: string) => Promise<boolean>;
  placeholder: string;
  autoFocus?: boolean;
  onCancel?: () => void;
}) {
  const c = useCopy();
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const text = commentText(draft);
  const over = draft.trim().length > COMMENT_MAX_LENGTH;

  async function submit() {
    if (!text || sending) return;
    setSending(true);
    if (await onSubmit(text)) setDraft("");
    setSending(false);
  }

  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <Textarea
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) submit();
        }}
        placeholder={placeholder}
        aria-label={placeholder}
        autoFocus={autoFocus}
        disabled={sending}
        rows={3}
        className="resize-none"
      />
      <div className="flex items-center justify-end gap-3">
        <span
          className={cn(
            "figure text-xs tabular-nums",
            over ? "text-negative" : "text-muted-foreground",
          )}
        >
          {draft.trim().length}/{COMMENT_MAX_LENGTH}
        </span>
        {onCancel && (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={sending}>
            {c("Cancel", "取消")}
          </Button>
        )}
        <Button type="submit" size="sm" disabled={!text || sending} className="gap-2">
          {sending && <Loader2 className="h-4 w-4 animate-spin" />}
          {c("Post", "发送")}
        </Button>
      </div>
    </form>
  );
}

function CommentItem({
  comment,
  reply,
  onReply,
  onDelete,
}: {
  comment: CommunityComment;
  reply?: boolean;
  onReply?: () => void;
  onDelete: (comment: CommunityComment) => void;
}) {
  const c = useCopy();
  const { locale } = useTranslation();
  const when = useRelativeTime();
  const author = comment.author;

  return (
    <div className="flex gap-3">
      <MemberAvatar member={author} className={reply ? "h-7 w-7" : "h-9 w-9"} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-sm">
          <span className="truncate font-semibold">{memberName(author, locale === "zh")}</span>
          <time dateTime={comment.created_at} className="shrink-0 text-xs text-muted-foreground">
            {when(comment.created_at)}
          </time>
          {comment.can_delete && (
            <button
              type="button"
              onClick={() => onDelete(comment)}
              className="ml-auto -my-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/[0.08] hover:text-foreground"
              aria-label={c("Delete comment", "删除留言")}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
        {comment.deleted ? (
          <p className="mt-1 text-sm text-muted-foreground">
            {c("This comment was deleted.", "该留言已删除。")}
          </p>
        ) : (
          <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-foreground [overflow-wrap:anywhere]">
            {comment.body}
          </p>
        )}
        {onReply && !comment.deleted && (
          <button
            type="button"
            onClick={onReply}
            className="-ml-2 mt-1 min-h-9 rounded-full px-2 text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            {c("Reply", "回复")}
          </button>
        )}
      </div>
    </div>
  );
}

/** Comments under a member's shared holdings: posts, one level of replies, delete. */
export function CommunityComments({ ownerId }: { ownerId: string }) {
  const c = useCopy();
  const [page, setPage] = useState<CommunityCommentsPage | null>(null);
  const [error, setError] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<CommunityComment | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(
    (signal?: AbortSignal) => {
      setError(false);
      getCommunityComments(ownerId, undefined, signal)
        .then(setPage)
        .catch((err) => {
          if ((err as Error)?.name !== "AbortError") setError(true);
        });
    },
    [ownerId],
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
      const next = await getCommunityComments(ownerId, page.next_cursor);
      setPage((prev) =>
        prev
          ? {
              ...next,
              total: prev.total,
              comments: mergeCommentPages(prev.comments, next.comments),
            }
          : next,
      );
    } catch (err) {
      toast.error(errorText(err, c("Couldn't load more.", "加载失败，请重试。")));
    } finally {
      setLoadingMore(false);
    }
  }

  async function post(text: string, parentId?: string) {
    try {
      const saved = await postCommunityComment(ownerId, text, parentId);
      setPage((prev) =>
        prev
          ? {
              ...prev,
              total: prev.total + 1,
              comments: parentId
                ? prev.comments.map((comment) =>
                    comment.id === parentId
                      ? { ...comment, replies: [...comment.replies, saved] }
                      : comment,
                  )
                : [saved, ...prev.comments],
            }
          : prev,
      );
      if (parentId) setReplyTo(null);
      return true;
    } catch (err) {
      toast.error(errorText(err, c("Couldn't post. Try again.", "发送失败，请重试。")));
      return false;
    }
  }

  async function confirmDelete() {
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    try {
      await deleteCommunityComment(pendingDelete.id);
      const id = pendingDelete.id;
      setPage((prev) =>
        prev
          ? {
              ...prev,
              total: Math.max(0, prev.total - 1),
              comments: removeComment(prev.comments, id),
            }
          : prev,
      );
      setPendingDelete(null);
    } catch (err) {
      toast.error(errorText(err, c("Couldn't delete. Try again.", "删除失败，请重试。")));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section aria-labelledby="community-comments" className="mt-10">
      <h2 id="community-comments" className="mb-3 text-lg font-semibold">
        {c("Comments", "留言")}
        {page && page.total > 0 && (
          <span className="figure ml-2 text-sm font-normal tabular-nums text-muted-foreground">
            {page.total}
          </span>
        )}
      </h2>

      {error && !page ? (
        <ListCard>
          <ListEmptyState
            alert
            title={c("Couldn't load comments.", "留言加载失败。")}
            action={
              <Button variant="outline" size="sm" onClick={() => load()}>
                {c("Retry", "重试")}
              </Button>
            }
          />
        </ListCard>
      ) : !page ? (
        <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          {c("Loading comments…", "正在加载留言…")}
        </p>
      ) : (
        <ListCard className="space-y-6">
          {page.allow_comments ? (
            <Composer
              onSubmit={(text) => post(text)}
              placeholder={c("Write a comment", "写留言")}
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              {c("Comments are turned off.", "留言已关闭。")}
            </p>
          )}

          {page.comments.length === 0 ? (
            page.allow_comments ? null : (
              <p className="text-sm text-muted-foreground">
                {c("No comments yet.", "还没有留言。")}
              </p>
            )
          ) : (
            <ul className="space-y-5">
              {page.comments.map((comment) => (
                <li key={comment.id} className="space-y-4">
                  <CommentItem
                    comment={comment}
                    onReply={
                      page.allow_comments
                        ? () => setReplyTo(replyTo === comment.id ? null : comment.id)
                        : undefined
                    }
                    onDelete={setPendingDelete}
                  />
                  {(comment.replies.length > 0 || replyTo === comment.id) && (
                    <ul className="ml-12 space-y-4 border-l border-border pl-4">
                      {comment.replies.map((replyItem) => (
                        <li key={replyItem.id}>
                          <CommentItem comment={replyItem} reply onDelete={setPendingDelete} />
                        </li>
                      ))}
                      {replyTo === comment.id && (
                        <li>
                          <Composer
                            autoFocus
                            onSubmit={(text) => post(text, comment.id)}
                            onCancel={() => setReplyTo(null)}
                            placeholder={c("Write a reply", "写回复")}
                          />
                        </li>
                      )}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}

          {page.next_cursor && (
            <ListLoadMore loading={loadingMore} onClick={loadMore}>
              {c("Load more", "加载更多")}
            </ListLoadMore>
          )}
        </ListCard>
      )}

      <Dialog open={pendingDelete != null} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <DialogContent className="max-w-sm" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{c("Delete this comment?", "删除这条留言？")}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {c("Other members will no longer see it.", "删除后其他人将看不到这条留言。")}
          </p>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setPendingDelete(null)} disabled={deleting}>
              {c("Cancel", "取消")}
            </Button>
            <Button
              variant="destructive"
              onClick={confirmDelete}
              disabled={deleting}
              className="gap-2"
            >
              {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
              {c("Delete", "删除")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
