// The Web's components/settings/ShareLinksSettings.tsx: the user's live share links, each
// opening the Web share page, with stop sharing confirmed inside the row.
import { useState } from "react";
import { Pressable, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { SHARE_KIND_LABELS, shareUrl } from "../lib/contentShare";
import { listShares, revokeShare } from "../lib/contentShareApi";
import { useTheme } from "../lib/theme";
import { useResource } from "../lib/useResource";
import { usePreferences } from "../state/Preferences";
import { SettingsNote } from "./SettingsRows";
import { Button, Copy, Failure, Skeleton } from "./UI";

export function ShareLinksSettings({ user }: { user: string }) {
  const t = useTheme();
  const { locale } = usePreferences();
  const zh = locale !== "en";
  const r = useResource(`share-links:${user}`, (signal) =>
    listShares(user, signal),
  );
  // useResource cannot edit its data, so stopped links are hidden here, as the Web filters them.
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const [confirm, setConfirm] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  async function stop(id: string) {
    setPending(id);
    setFailed(false);
    try {
      await revokeShare(user, id);
      setRemoved((current) => new Set(current).add(id));
    } catch {
      setFailed(true);
    } finally {
      setPending(null);
      setConfirm(null);
    }
  }

  const date = new Intl.DateTimeFormat(zh ? "zh-CN" : "en-US", {
    month: "short",
    day: "numeric",
  });
  const items = r.data?.items.filter((item) => !removed.has(item.id));

  if (r.loading && !items)
    return (
      <SettingsNote>
        <View style={{ gap: 12 }}>
          <Skeleton width="60%" />
          <Skeleton width="45%" />
          <Skeleton width="55%" />
        </View>
      </SettingsNote>
    );
  if (!items)
    return (
      <SettingsNote>
        <Failure message="分享链接加载失败。" retry={r.refresh} />
      </SettingsNote>
    );
  if (items.length === 0)
    return (
      <SettingsNote>
        <Copy size={14} muted>
          还没有分享过内容。
        </Copy>
      </SettingsNote>
    );
  return (
    <View>
      {items.map((item) => {
        const kind = SHARE_KIND_LABELS[item.kind][zh ? 1 : 0];
        return (
          <View
            key={item.id}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              paddingHorizontal: 16,
              paddingVertical: 12,
              borderTopWidth: 1,
              borderColor: t.border,
            }}
          >
            <Pressable
              accessibilityRole="link"
              onPress={() =>
                void WebBrowser.openBrowserAsync(shareUrl(item.id))
              }
              style={({ pressed }) => ({
                flex: 1,
                minWidth: 0,
                gap: 3,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              {/* The shared content's own words; not translated. */}
              <Copy size={14} bold lines={1} localize={false}>
                {item.title || item.summary || item.tickers.join(" · ") || kind}
              </Copy>
              <Copy size={12} muted localize={false}>
                {`${kind} · ${date.format(new Date(item.created_at))}`}
              </Copy>
              {confirm === item.id && (
                <Copy size={12} color={t.negative}>
                  链接会对所有人失效。
                </Copy>
              )}
            </Pressable>
            {confirm === item.id ? (
              <View style={{ flexDirection: "row", gap: 6 }}>
                <Button
                  size="sm"
                  disabled={pending === item.id}
                  onPress={() => setConfirm(null)}
                >
                  保留
                </Button>
                <Button
                  size="sm"
                  disabled={pending === item.id}
                  onPress={() => void stop(item.id)}
                >
                  停止分享
                </Button>
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                hitSlop={12}
                onPress={() => setConfirm(item.id)}
                style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
              >
                <Copy size={12} bold muted>
                  停止分享
                </Copy>
              </Pressable>
            )}
          </View>
        );
      })}
      {failed && (
        <SettingsNote>
          <Failure message="停止分享失败，请重试。" />
        </SettingsNote>
      )}
    </View>
  );
}
