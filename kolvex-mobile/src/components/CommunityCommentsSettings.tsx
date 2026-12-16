// The Web's components/settings/CommunityCommentsSettings.tsx: the "allow comments" switch,
// comments on my holdings page, and the comments I wrote. Comment text is never translated.
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { useText } from "../lib/i18n";
import {
  deleteCommunityComment,
  getCommunityMembership,
  getMyComments,
  memberName,
  setCommunityMembership,
  type CommunityMembership,
  type ManagedComment,
  type ManagedCommentsPage,
  type MyCommentsScope,
} from "../lib/portfolioCommunity";
import { useResource } from "../lib/useResource";
import { usePreferences } from "../state/Preferences";
import { MemberAvatar } from "./CommunityComments";
import {
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  SettingsSegments,
  SettingsSwitch,
} from "./SettingsRows";
import { Button, Copy, Failure, Skeleton } from "./UI";

function message(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function CommentRow({
  user,
  comment,
  scope,
  onDeleted,
}: {
  user: string;
  comment: ManagedComment;
  scope: MyCommentsScope;
  onDeleted: () => void;
}) {
  const { locale } = usePreferences();
  const text = useText();
  const zh = locale !== "en";
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const person = scope === "posted" ? comment.owner : comment.author;
  const name = memberName(person, zh);
  const at = new Date(comment.created_at);
  const date = Number.isNaN(at.getTime())
    ? ""
    : new Intl.DateTimeFormat(zh ? "zh-CN" : "en-US", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(at);
  async function remove() {
    setBusy(true);
    setError("");
    try {
      await deleteCommunityComment(user, comment.id);
      onDeleted();
    } catch (failure) {
      setError(message(failure, "操作失败，请重试。"));
      setBusy(false);
    }
  }
  return (
    <SettingsNote>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
        <MemberAvatar member={person} size={32} />
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              columnGap: 8,
            }}
          >
            <Copy size={14} bold lines={1} localize={false}>
              {scope === "posted" ? text(`${name} 的持仓页`) : name}
            </Copy>
            <Copy size={12} muted localize={false}>
              {date}
            </Copy>
            {!!comment.parent_id && (
              <Copy size={12} muted>
                回复
              </Copy>
            )}
          </View>
          {comment.body ? (
            <Copy size={14} lines={3} selectable localize={false}>
              {comment.body}
            </Copy>
          ) : (
            <Copy size={14} muted>
              该留言已删除。
            </Copy>
          )}
          <Copy
            size={12}
            muted
            role="link"
            onPress={() =>
              router.push({
                pathname: "/community-member/[userId]",
                params: { userId: comment.owner.user_id },
              })
            }
          >
            查看持仓页
          </Copy>
          {!!error && <Failure message={error} />}
        </View>
        {comment.can_delete &&
          (confirming ? (
            <View style={{ flexDirection: "row", gap: 6 }}>
              <Button
                size="sm"
                disabled={busy}
                onPress={() => setConfirming(false)}
              >
                保留
              </Button>
              <Button size="sm" disabled={busy} onPress={() => void remove()}>
                删除
              </Button>
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              hitSlop={12}
              onPress={() => setConfirming(true)}
              style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
            >
              <Copy size={12} bold muted>
                删除
              </Copy>
            </Pressable>
          ))}
      </View>
    </SettingsNote>
  );
}

/** One scope's comments; remounted when the scope changes, so pages never mix. */
function Comments({ user, scope }: { user: string; scope: MyCommentsScope }) {
  const r = useResource(`my-comments:${user}:${scope}`, (signal) =>
    getMyComments(user, scope, undefined, signal),
  );
  const [more, setMore] = useState<ManagedCommentsPage | null>(null);
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!r.data)
    return (
      <SettingsNote>
        {r.error ? (
          <Failure message="留言加载失败。" retry={r.refresh} />
        ) : (
          <View style={{ gap: 12 }}>
            <Skeleton width="60%" />
            <Skeleton width="45%" />
          </View>
        )}
      </SettingsNote>
    );
  const shown = new Set<string>();
  const comments = [...r.data.comments, ...(more?.comments ?? [])].filter(
    ({ id }) => {
      if (removed.has(id) || shown.has(id)) return false;
      shown.add(id);
      return true;
    },
  );
  const cursor = more ? more.next_cursor : r.data.next_cursor;
  async function loadMore() {
    if (!cursor || busy) return;
    setBusy(true);
    setError("");
    try {
      const next = await getMyComments(user, scope, cursor);
      setMore((current) => ({
        ...next,
        comments: [...(current?.comments ?? []), ...next.comments],
      }));
    } catch {
      setError("加载失败，请重试。");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {comments.map((comment) => (
        <CommentRow
          key={comment.id}
          user={user}
          comment={comment}
          scope={scope}
          onDeleted={() =>
            setRemoved((current) => new Set(current).add(comment.id))
          }
        />
      ))}
      {comments.length === 0 && !cursor && (
        <SettingsNote>
          <Copy size={14} muted>
            还没有留言。
          </Copy>
        </SettingsNote>
      )}
      {!!cursor && (
        <SettingsNote>
          <View style={{ alignItems: "center", gap: 8 }}>
            <Button size="sm" disabled={busy} onPress={() => void loadMore()}>
              加载更多
            </Button>
            {!!error && <Failure message={error} />}
          </View>
        </SettingsNote>
      )}
    </>
  );
}

export function CommunityCommentsSettings({ user }: { user: string }) {
  const [membership, setMembership] = useState<CommunityMembership | null>(
    null,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [scope, setScope] = useState<MyCommentsScope>("received");
  useEffect(() => {
    const controller = new AbortController();
    // Without it the switch stays hidden, as on the Web; the comments still load.
    getCommunityMembership(user, controller.signal).then(
      setMembership,
      () => {},
    );
    return () => controller.abort();
  }, [user]);
  async function allow(on: boolean) {
    if (!membership || saving) return;
    setSaving(true);
    setError("");
    try {
      setMembership(
        await setCommunityMembership(user, membership.listed, {
          allow_comments: on,
        }),
      );
    } catch (failure) {
      setError(message(failure, "保存失败，请重试。"));
    } finally {
      setSaving(false);
    }
  }
  return (
    <SettingsGroup label="留言">
      {membership?.is_connected && (
        <SettingsRow label="允许在我的持仓页留言">
          <SettingsSwitch
            label="允许在我的持仓页留言"
            value={membership.settings?.allow_comments !== false}
            disabled={saving}
            onChange={(on) => void allow(on)}
          />
        </SettingsRow>
      )}
      {!!error && (
        <SettingsNote>
          <Failure message={error} />
        </SettingsNote>
      )}
      <SettingsNote>
        <View style={{ alignItems: "flex-start" }}>
          <SettingsSegments
            label="留言范围"
            value={scope}
            onChange={setScope}
            options={[
              { value: "received", label: "我收到的" },
              { value: "posted", label: "我发的" },
            ]}
          />
        </View>
      </SettingsNote>
      <Comments key={scope} user={user} scope={scope} />
    </SettingsGroup>
  );
}
