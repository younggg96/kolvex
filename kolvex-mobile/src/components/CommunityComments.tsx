// The Web's CommunityComments (components/community/CommunityComments.tsx): comments under a
// member's shared holdings, newest first, one level of replies, 20 per page, delete with a
// confirmation. Differences: ⌘/Ctrl + Enter has no phone equivalent (the 发送 button sends),
// and errors show under the composer instead of a toast. User text is never translated.
import { useCallback, useEffect, useState } from "react";
import { Image, Modal, Pressable, View } from "react-native";
import { SymbolView } from "expo-symbols";
import { useText } from "../lib/i18n";
import { useNow } from "../lib/useNow";
import { safeExternal } from "../lib/links";
import {
  COMMENT_MAX_LENGTH,
  commentText,
  deleteCommunityComment,
  getCommunityComments,
  memberName,
  mergeCommentPages,
  postCommunityComment,
  removeComment,
  type CommunityComment,
  type CommunityCommentsPage,
} from "../lib/portfolioCommunity";
import { useTheme } from "../lib/theme";
import { usePreferences } from "../state/Preferences";
import NativeField from "./native/NativeField";
import { Button, Copy, Failure, Glass, LoadingStatus, Skeleton } from "./UI";

/** The Web's MemberAvatar: the profile picture, else the first letter of the name. */
export function MemberAvatar({
  member,
  size = 40,
}: {
  member: {
    display_name: string | null;
    avatar_url: string | null;
    user_id: string;
  };
  size?: number;
}) {
  const t = useTheme();
  const { locale } = usePreferences();
  const [failed, setFailed] = useState(false);
  const name = memberName(member, locale !== "en");
  const uri =
    member.avatar_url && !failed ? safeExternal(member.avatar_url) : null;
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        overflow: "hidden",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: t.tint,
      }}
    >
      {uri ? (
        <Image
          source={{ uri }}
          onError={() => setFailed(true)}
          style={{ width: size, height: size }}
        />
      ) : (
        <Copy size={13} bold localize={false} color={t.secondaryOnTint}>
          {name.slice(0, 1).toUpperCase()}
        </Copy>
      )}
    </View>
  );
}

function useRelativeTime() {
  const now = useNow();
  const text = useText();
  const { locale } = usePreferences();
  return (stamp: string) => {
    const at = new Date(stamp);
    if (Number.isNaN(at.getTime())) return "";
    const minutes = Math.floor((now - at.getTime()) / 60000);
    if (minutes < 1) return text("刚刚");
    if (minutes < 60) return text(`${minutes} 分钟前`);
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return text(`${hours} 小时前`);
    const days = Math.floor(hours / 24);
    if (days < 7) return text(`${days} 天前`);
    return at.toLocaleDateString(locale === "en" ? "en-US" : "zh-CN", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };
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
  const t = useTheme();
  const text = useText();
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const ready = commentText(draft);
  const length = draft.trim().length;
  const submit = async () => {
    if (!ready || sending) return;
    setSending(true);
    if (await onSubmit(ready)) setDraft("");
    setSending(false);
  };
  return (
    <View style={{ gap: 8 }}>
      <View
        style={{
          borderRadius: 14,
          borderWidth: 1,
          borderColor: t.border,
          paddingHorizontal: 12,
          paddingVertical: 8,
          backgroundColor: t.field,
        }}
      >
        <NativeField
          value={draft}
          onChange={setDraft}
          placeholder={text(placeholder)}
          editable={!sending}
          autoFocus={autoFocus}
          multiline
          minHeight={64}
        />
      </View>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "flex-end",
          gap: 10,
        }}
      >
        <Copy
          size={12}
          localize={false}
          color={length > COMMENT_MAX_LENGTH ? t.negative : t.secondary}
        >
          {`${length}/${COMMENT_MAX_LENGTH}`}
        </Copy>
        {onCancel ? (
          <Button onPress={onCancel} disabled={sending}>
            取消
          </Button>
        ) : null}
        <Button
          variant="primary"
          onPress={() => void submit()}
          disabled={!ready || sending}
        >
          发送
        </Button>
      </View>
    </View>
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
  const t = useTheme();
  const { locale } = usePreferences();
  const when = useRelativeTime();
  return (
    <View style={{ flexDirection: "row", gap: 10 }}>
      <MemberAvatar member={comment.author} size={reply ? 28 : 36} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ flexShrink: 1 }}>
            <Copy size={14} bold lines={1} localize={false}>
              {memberName(comment.author, locale !== "en")}
            </Copy>
          </View>
          <Copy size={12} muted localize={false}>
            {when(comment.created_at)}
          </Copy>
          {comment.can_delete ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="删除留言"
              hitSlop={10}
              onPress={() => onDelete(comment)}
              style={{ marginLeft: "auto" }}
            >
              <SymbolView
                name={{ ios: "trash", android: "delete", web: "delete" }}
                size={15}
                tintColor={t.secondary}
              />
            </Pressable>
          ) : null}
        </View>
        {comment.deleted ? (
          <Copy size={14} muted>
            该留言已删除。
          </Copy>
        ) : (
          <Copy size={14} selectable localize={false}>
            {comment.body ?? ""}
          </Copy>
        )}
        {onReply && !comment.deleted ? (
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={onReply}
            style={{
              alignSelf: "flex-start",
              minHeight: 32,
              justifyContent: "center",
            }}
          >
            <Copy size={12} muted>
              回复
            </Copy>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** Comments under a member's shared holdings: posts, one level of replies, delete. */
export function CommunityComments({
  user,
  ownerId,
}: {
  user: string;
  ownerId: string;
}) {
  const t = useTheme();
  const [page, setPage] = useState<CommunityCommentsPage | null>(null);
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<CommunityComment | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);
  const message = (failure: unknown, fallback: string) =>
    failure instanceof Error && failure.message ? failure.message : fallback;

  const load = useCallback(
    (signal?: AbortSignal) =>
      getCommunityComments(user, ownerId, undefined, signal)
        .then((next) => {
          setPage(next);
          setError(false);
        })
        .catch(() => {
          if (!signal?.aborted) setError(true);
        }),
    [user, ownerId],
  );
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function loadMore() {
    if (!page?.next_cursor || loadingMore) return;
    setLoadingMore(true);
    setNotice("");
    try {
      const next = await getCommunityComments(user, ownerId, page.next_cursor);
      setPage((prev) =>
        prev
          ? {
              ...next,
              total: prev.total,
              comments: mergeCommentPages(prev.comments, next.comments),
            }
          : next,
      );
    } catch (failure) {
      setNotice(message(failure, "加载失败，请重试。"));
    } finally {
      setLoadingMore(false);
    }
  }

  async function post(body: string, parentId?: string) {
    setNotice("");
    try {
      const saved = await postCommunityComment(user, ownerId, body, parentId);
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
    } catch (failure) {
      setNotice(message(failure, "发送失败，请重试。"));
      return false;
    }
  }

  async function confirmDelete() {
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    setNotice("");
    try {
      await deleteCommunityComment(user, pendingDelete.id);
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
    } catch (failure) {
      setPendingDelete(null);
      setNotice(message(failure, "删除失败，请重试。"));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
        <Copy size={18} bold>
          留言
        </Copy>
        {page && page.total > 0 ? (
          <Copy size={14} muted localize={false}>
            {String(page.total)}
          </Copy>
        ) : null}
      </View>
      {error && !page ? (
        <Failure
          message="留言加载失败。"
          retry={() => {
            setError(false);
            void load();
          }}
        />
      ) : !page ? (
        <LoadingStatus label="正在加载留言…">
          <Skeleton height={80} radius={14} />
        </LoadingStatus>
      ) : (
        <Glass style={{ padding: 16, gap: 18 }}>
          {page.allow_comments ? (
            <Composer onSubmit={(body) => post(body)} placeholder="写留言" />
          ) : (
            <Copy size={14} muted>
              留言已关闭。
            </Copy>
          )}
          {notice ? (
            <Copy size={13} color={t.negative}>
              {notice}
            </Copy>
          ) : null}
          {page.comments.length === 0 ? (
            page.allow_comments ? null : (
              <Copy size={14} muted>
                还没有留言。
              </Copy>
            )
          ) : (
            page.comments.map((comment) => (
              <View key={comment.id} style={{ gap: 14 }}>
                <CommentItem
                  comment={comment}
                  onReply={
                    page.allow_comments
                      ? () =>
                          setReplyTo(replyTo === comment.id ? null : comment.id)
                      : undefined
                  }
                  onDelete={setPendingDelete}
                />
                {comment.replies.length > 0 || replyTo === comment.id ? (
                  <View
                    style={{
                      marginLeft: 46,
                      paddingLeft: 12,
                      borderLeftWidth: 1,
                      borderLeftColor: t.border,
                      gap: 14,
                    }}
                  >
                    {comment.replies.map((item) => (
                      <CommentItem
                        key={item.id}
                        comment={item}
                        reply
                        onDelete={setPendingDelete}
                      />
                    ))}
                    {replyTo === comment.id ? (
                      <Composer
                        autoFocus
                        onSubmit={(body) => post(body, comment.id)}
                        onCancel={() => setReplyTo(null)}
                        placeholder="写回复"
                      />
                    ) : null}
                  </View>
                ) : null}
              </View>
            ))
          )}
          {page.next_cursor ? (
            <Button onPress={() => void loadMore()} disabled={loadingMore}>
              加载更多
            </Button>
          ) : null}
        </Glass>
      )}
      <Modal
        visible={pendingDelete !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPendingDelete(null)}
      >
        <View
          accessibilityViewIsModal
          style={{
            flex: 1,
            justifyContent: "center",
            padding: 24,
            backgroundColor: "rgba(0,0,0,0.55)",
          }}
        >
          <Glass style={{ padding: 24, gap: 16 }}>
            <Copy size={20} bold>
              删除这条留言？
            </Copy>
            <Copy>删除后其他人将看不到这条留言。</Copy>
            <Button onPress={() => setPendingDelete(null)} disabled={deleting}>
              取消
            </Button>
            <Button onPress={() => void confirmDelete()} disabled={deleting}>
              删除
            </Button>
          </Glass>
        </View>
      </Modal>
    </View>
  );
}
