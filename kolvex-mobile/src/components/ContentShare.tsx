// The Web's ShareButton + ShareDialog (components/share/) as a native icon button and
// bottom sheet. Pressing the button creates the share link; the backend builds the
// snapshot from the source record, the App only names it (kind + id).
//
// Web → native:
// - navigator.clipboard → expo-clipboard.
// - "More apps" (navigator.share) → RN Share with the text and link.
// - The image tab downloads the Web's own poster route (/share/{id}~{theme}/image) and hands
//   the file to expo-sharing; the iOS share sheet carries "Save Image", so there is no
//   separate save button.
import { useRef, useState } from "react";
import { Image, Linking, Platform, Pressable, Share, View } from "react-native";
import { BottomSheet, RNHostView } from "@expo/ui";
import * as Clipboard from "expo-clipboard";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { SymbolView } from "expo-symbols";
import {
  SHARE_KIND_LABELS,
  SHARE_ORIGIN,
  shareEmailLink,
  shareHeadline,
  sharePath,
  shareSocialLinks,
  shareSummary,
  shareText,
  shareUrl,
  type ContentShare,
  type ShareTarget,
} from "../lib/contentShare";
import {
  createShare,
  revokeShare,
  shareErrorCode,
} from "../lib/contentShareApi";
import { useText } from "../lib/i18n";
import { DEFAULT_SHARE_PALETTE, themedShareId } from "../lib/shareTheme";
import { useTheme } from "../lib/theme";
import { useAuth } from "../state/Auth";
import { usePreferences } from "../state/Preferences";
import { Filters } from "./Content";
import { Button, Copy, LoadingStatus, phone, useLiquidGlass } from "./UI";

type Phase = "creating" | "ready" | "error" | "revoked";
type Created = { share: ContentShare; routeId: string };
type Poster =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "ready"; uri: string }
  | { state: "error" };

const ERROR_TEXT: Record<string, string> = {
  excerpt_not_found: "所选文字与回答原文对不上，请改为分享整条回答。",
  not_found: "这条内容已不存在。",
  rate_limited: "今天创建的链接太多了，请明天再试。",
  unauthorized: "登录后才能创建分享链接。",
};

/** One share entry point for every card: a quiet icon that opens the share sheet. */
export function ShareButton({ target }: { target: ShareTarget }) {
  const t = useTheme();
  const text = useText();
  const user = useAuth().session?.user.id ?? null;
  const { locale } = usePreferences();
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>("creating");
  const [created, setCreated] = useState<Created | null>(null);
  const [errorCode, setErrorCode] = useState("");
  // Ignores a reply that arrives after the sheet closed or a newer attempt started.
  const attempt = useRef(0);

  function start() {
    const current = ++attempt.current;
    setPhase("creating");
    setCreated(null);
    setErrorCode("");
    if (!user) {
      setErrorCode("unauthorized");
      setPhase("error");
      return;
    }
    createShare(user, target, locale === "en" ? "en" : "zh")
      .then((share) => {
        if (current !== attempt.current) return;
        const routeId = themedShareId(share.id, {
          mode: t.dark ? "dark" : "light",
          palette: DEFAULT_SHARE_PALETTE,
        });
        setCreated({ share, routeId });
        setPhase("ready");
      })
      .catch((error: unknown) => {
        if (current !== attempt.current) return;
        setErrorCode(shareErrorCode(error));
        setPhase("error");
      });
  }

  function close() {
    attempt.current++;
    setOpen(false);
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={text("分享")}
        hitSlop={8}
        onPress={() => {
          setOpen(true);
          start();
        }}
        style={({ pressed }) => ({
          width: phone(32),
          height: phone(32),
          alignItems: "center",
          justifyContent: "center",
          opacity: pressed ? 0.55 : 1,
        })}
      >
        <SymbolView
          name="square.and.arrow.up"
          size={phone(16)}
          tintColor={t.secondary}
        />
      </Pressable>
      <ShareSheet
        open={open}
        onClose={close}
        target={target}
        phase={phase}
        created={created}
        errorCode={errorCode}
        onRetry={start}
        onRevoked={() => setPhase("revoked")}
      />
    </>
  );
}

function ShareSheet({
  open,
  onClose,
  target,
  phase,
  created,
  errorCode,
  onRetry,
  onRevoked,
}: {
  open: boolean;
  onClose: () => void;
  target: ShareTarget;
  phase: Phase;
  created: Created | null;
  errorCode: string;
  onRetry: () => void;
  onRevoked: () => void;
}) {
  const t = useTheme();
  const text = useText();
  const glass = useLiquidGlass();
  const { locale } = usePreferences();
  const zh = locale !== "en";
  const user = useAuth().session?.user.id ?? null;
  const [tab, setTab] = useState<"link" | "image">("link");
  const [poster, setPoster] = useState<Poster>({ state: "idle" });
  const [status, setStatus] = useState("");
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [busy, setBusy] = useState(false);
  // Start each new share on the link tab with no leftover image or message.
  const [shownFor, setShownFor] = useState<string | null>(null);
  const shareId = created?.share.id ?? null;
  if (shareId !== shownFor) {
    setShownFor(shareId);
    setTab("link");
    setPoster({ state: "idle" });
    setStatus("");
    setConfirmRevoke(false);
  }

  async function loadPoster(routeId: string, id: string) {
    setPoster({ state: "loading" });
    try {
      const file = await File.downloadFileAsync(
        `${SHARE_ORIGIN}${sharePath(routeId)}/image`,
        new File(Paths.cache, `kolvex-${id}.png`),
        { idempotent: true },
      );
      setPoster({ state: "ready", uri: file.uri });
    } catch {
      setPoster({ state: "error" });
    }
  }

  async function copy(value: string, done: string) {
    try {
      await Clipboard.setStringAsync(value);
      setStatus(done);
    } catch {
      setStatus("复制失败，请重试。");
    }
  }

  async function sharePoster(uri: string) {
    try {
      if (!(await Sharing.isAvailableAsync())) {
        setStatus("此设备不支持系统分享，可改用复制链接或文案。");
        return;
      }
      await Sharing.shareAsync(uri, {
        mimeType: "image/png",
        UTI: "public.png",
      });
    } catch {
      setStatus("分享失败，请重试。");
    }
  }

  async function revoke(id: string) {
    if (!user) return;
    setBusy(true);
    try {
      await revokeShare(user, id);
      setConfirmRevoke(false);
      onRevoked();
    } catch {
      setStatus("停止分享失败，请重试。");
    } finally {
      setBusy(false);
    }
  }

  const share = created?.share;
  const url = created ? shareUrl(created.routeId) : "";
  const headline = share ? shareHeadline(share, zh) : "";
  const fullText = share ? shareText(share, zh, url) : "";
  const title = `${text("分享")} · ${SHARE_KIND_LABELS[target.kind][zh ? 1 : 0]}`;

  return (
    <BottomSheet
      isPresented={open}
      onDismiss={() => {
        if (!busy) onClose();
      }}
      containerColor={Platform.OS === "ios" && glass ? undefined : t.surface}
      contentPadding={{ top: 22, bottom: 16, left: 22, right: 22 }}
    >
      <RNHostView matchContents={{ vertical: true }}>
        <View style={{ gap: 14 }}>
          <Copy size={18} bold localize={false}>
            {title}
          </Copy>
          {phase === "creating" && (
            <LoadingStatus label="正在生成链接…">
              <Copy size={14} muted>
                正在生成链接…
              </Copy>
            </LoadingStatus>
          )}
          {phase === "error" && (
            <View style={{ gap: 12 }}>
              <Copy size={14} color={t.negative}>
                {ERROR_TEXT[errorCode] ?? "分享链接生成失败。"}
              </Copy>
              {errorCode !== "unauthorized" && (
                <Button variant="primary" onPress={onRetry}>
                  重试
                </Button>
              )}
            </View>
          )}
          {phase === "revoked" && (
            <Copy size={14}>已停止分享，链接已失效。</Copy>
          )}
          {phase === "ready" && share && created && (
            <>
              <Filters
                stretch
                values={[
                  ["link", "链接与文案"],
                  ["image", "图片"],
                ]}
                value={tab}
                onChange={(value) => {
                  const next = value === "image" ? "image" : "link";
                  setTab(next);
                  setStatus("");
                  if (next === "image" && poster.state === "idle")
                    void loadPoster(created.routeId, share.id);
                }}
              />
              {tab === "link" ? (
                <View style={{ gap: 14 }}>
                  <View
                    style={{
                      gap: 6,
                      borderRadius: 16,
                      padding: 14,
                      backgroundColor: t.tint,
                    }}
                  >
                    <Copy size={15} bold lines={3} localize={false}>
                      {headline}
                    </Copy>
                    <Copy
                      size={13}
                      lines={4}
                      color={t.secondaryOnTint}
                      localize={false}
                    >
                      {shareSummary(share, zh)}
                    </Copy>
                  </View>
                  <View style={{ gap: 8 }}>
                    <Copy size={12} muted>
                      分享到
                    </Copy>
                    <View
                      style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
                    >
                      {shareSocialLinks(url, share, zh).map((link) => (
                        <Button
                          key={link.id}
                          size="sm"
                          onPress={() => void Linking.openURL(link.href)}
                        >
                          {"nameEn" in link && !zh ? link.nameEn : link.name}
                        </Button>
                      ))}
                      <Button
                        size="sm"
                        onPress={() =>
                          void Linking.openURL(
                            shareEmailLink(headline, fullText),
                          )
                        }
                      >
                        邮件
                      </Button>
                    </View>
                  </View>
                  <View style={{ gap: 8 }}>
                    <Copy size={12} muted>
                      分享链接
                    </Copy>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 10,
                      }}
                    >
                      <View style={{ flex: 1 }}>
                        <Copy size={14} selectable lines={1} localize={false}>
                          {url.replace(/^https:\/\//, "")}
                        </Copy>
                      </View>
                      <Button
                        size="sm"
                        onPress={() => void copy(url, "链接已复制。")}
                      >
                        复制
                      </Button>
                    </View>
                  </View>
                  <Button
                    onPress={() => void copy(fullText, "文案和链接已复制。")}
                  >
                    复制文案（含链接）
                  </Button>
                  <Button
                    onPress={() =>
                      void Share.share({ message: fullText }).catch(() =>
                        setStatus("可改用复制链接或文案。"),
                      )
                    }
                  >
                    更多应用
                  </Button>
                </View>
              ) : (
                <View style={{ gap: 12 }}>
                  {poster.state === "ready" ? (
                    <Image
                      source={{ uri: poster.uri }}
                      accessibilityLabel={headline}
                      resizeMode="contain"
                      style={{
                        width: "100%",
                        aspectRatio: 4 / 5,
                        borderRadius: 16,
                        backgroundColor: t.tint,
                      }}
                    />
                  ) : poster.state === "error" ? (
                    <View style={{ gap: 10 }}>
                      <Copy size={14} color={t.negative}>
                        图片生成失败。
                      </Copy>
                      <Button
                        onPress={() =>
                          void loadPoster(created.routeId, share.id)
                        }
                      >
                        重试
                      </Button>
                    </View>
                  ) : (
                    <LoadingStatus label="正在生成图片…">
                      <Copy size={14} muted>
                        正在生成图片…
                      </Copy>
                    </LoadingStatus>
                  )}
                  {poster.state === "ready" && (
                    <Button
                      variant="primary"
                      onPress={() => void sharePoster(poster.uri)}
                    >
                      保存或分享图片
                    </Button>
                  )}
                </View>
              )}
              {!!status && (
                <Copy size={13} muted>
                  {status}
                </Copy>
              )}
              {confirmRevoke ? (
                <View style={{ gap: 10 }}>
                  <Copy size={13} color={t.negative}>
                    链接会对所有人失效。
                  </Copy>
                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <Button
                      onPress={() => setConfirmRevoke(false)}
                      disabled={busy}
                    >
                      保留
                    </Button>
                    <Button
                      onPress={() => void revoke(share.id)}
                      disabled={busy}
                    >
                      停止分享
                    </Button>
                  </View>
                </View>
              ) : (
                <Button onPress={() => setConfirmRevoke(true)}>停止分享</Button>
              )}
            </>
          )}
        </View>
      </RNHostView>
    </BottomSheet>
  );
}
