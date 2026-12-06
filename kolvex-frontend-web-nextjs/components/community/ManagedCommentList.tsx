"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useCopy } from "@/components/decision/shared";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/lib/i18n";
import {
  type ManagedComment,
  commentPageHref,
  deleteCommunityComment,
  memberName,
  restoreCommunityComment,
} from "@/lib/portfolioCommunity";
import { MemberAvatar } from "./shared";

function useCommentDate() {
  const { locale } = useTranslation();
  const format = new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  return (stamp: string) => {
    const at = new Date(stamp);
    return Number.isNaN(at.getTime()) ? "" : format.format(at);
  };
}

/**
 * Comments outside their page (Settings, admin console). Each row shows who wrote
 * it and on whose page, links to that page, and offers delete / restore in place.
 */
export function ManagedCommentList({
  comments,
  show,
  onChange,
}: {
  comments: ManagedComment[];
  /** "author": who wrote it (comments on my page); "owner": whose page (my comments); "both": admin. */
  show: "author" | "owner" | "both";
  onChange: (comment: ManagedComment, action: "deleted" | "restored") => void;
}) {
  const c = useCopy();
  const { locale } = useTranslation();
  const date = useCommentDate();
  const [confirm, setConfirm] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const zh = locale === "zh";

  async function act(comment: ManagedComment, action: "deleted" | "restored") {
    setPending(comment.id);
    try {
      if (action === "deleted") await deleteCommunityComment(comment.id);
      else await restoreCommunityComment(comment.id);
      onChange(comment, action);
      setConfirm(null);
    } catch (error) {
      toast.error(
        error instanceof Error && error.message
          ? error.message
          : c("Couldn't save. Try again.", "操作失败，请重试。"),
      );
    } finally {
      setPending(null);
    }
  }

  return (
    <ul>
      {comments.map((comment) => {
        const person = show === "owner" ? comment.owner : comment.author;
        const busy = pending === comment.id;
        return (
          <li
            key={comment.id}
            className="flex items-start gap-3 border-t border-border px-4 py-3 first:border-t-0"
          >
            <MemberAvatar member={person} className="mt-0.5 h-8 w-8" />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-x-2 text-sm">
                <span className="truncate font-medium">
                  {show === "owner"
                    ? c(
                        `On ${memberName(person, false)}'s holdings`,
                        `${memberName(person, true)} 的持仓页`,
                      )
                    : memberName(person, zh)}
                </span>
                {show === "both" && (
                  <span className="text-xs text-muted-foreground">
                    → {memberName(comment.owner, zh)}
                  </span>
                )}
                <time dateTime={comment.created_at} className="text-xs text-muted-foreground">
                  {date(comment.created_at)}
                </time>
                {comment.parent_id && (
                  <span className="text-xs text-muted-foreground">{c("Reply", "回复")}</span>
                )}
                {comment.deleted && (
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-on-tint">
                    {c("Deleted", "已删除")}
                  </span>
                )}
              </p>
              <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-sm leading-6 text-foreground [overflow-wrap:anywhere]">
                {comment.body ?? c("This comment was deleted.", "该留言已删除。")}
              </p>
              <Link
                href={commentPageHref(comment)}
                className="mt-1 inline-flex min-h-8 items-center text-xs text-muted-foreground hover:text-foreground hover:underline"
              >
                {c("Open page", "查看持仓页")}
              </Link>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {comment.can_restore && (
                <Button
                  variant="ghost"
                  size="xs"
                  disabled={busy}
                  onClick={() => void act(comment, "restored")}
                  className="gap-1"
                >
                  {busy && <Loader2 className="h-3 w-3 animate-spin" />}
                  {c("Restore", "恢复")}
                </Button>
              )}
              {comment.can_delete &&
                (confirm === comment.id ? (
                  <>
                    <Button
                      variant="ghost"
                      size="xs"
                      disabled={busy}
                      onClick={() => setConfirm(null)}
                    >
                      {c("Keep", "保留")}
                    </Button>
                    <Button
                      variant="destructive"
                      size="xs"
                      disabled={busy}
                      onClick={() => void act(comment, "deleted")}
                      className="gap-1"
                    >
                      {busy && <Loader2 className="h-3 w-3 animate-spin" />}
                      {c("Delete", "删除")}
                    </Button>
                  </>
                ) : (
                  <Button
                    variant="ghost"
                    size="xs"
                    className="text-muted-foreground"
                    onClick={() => setConfirm(comment.id)}
                  >
                    {c("Delete", "删除")}
                  </Button>
                ))}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
