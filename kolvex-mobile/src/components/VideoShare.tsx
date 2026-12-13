import { useRef, useState, type ComponentRef } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  View,
  Share,
  useWindowDimensions,
} from "react-native";
import { SymbolView } from "expo-symbols";
import * as Clipboard from "expo-clipboard";
import * as Sharing from "expo-sharing";
import { captureRef, releaseCapture } from "react-native-view-shot";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { creatorVideo } from "../lib/featureApi";
import {
  creatorShareContent,
  creatorVideoSummary,
  selectVideoContent,
  posterPages,
  type CreatorShareIdentity,
} from "../lib/creatorSharing";
import { useText } from "../lib/i18n";
import { usePreferences } from "../state/Preferences";
import { useTheme } from "../lib/theme";
import { useResource } from "../lib/useResource";
import { Button, Copy, Failure, styles } from "./UI";
import { Filters, SourceLink } from "./Content";
type Props = { creator: CreatorShareIdentity; videoId: string };
export function VideoShare(props: Props) {
  const t = useTheme();
  const text = useText();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={text("分享视频观点")}
        hitSlop={6}
        style={{
          width: 32,
          height: 32,
          alignItems: "center",
          justifyContent: "center",
        }}
        onPress={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        <SymbolView
          name={{ ios: "square.and.arrow.up", android: "share", web: "share" }}
          size={17}
          tintColor={t.secondary}
        />
      </Pressable>
      {open && <ShareSheet {...props} close={() => setOpen(false)} />}
    </>
  );
}
function ShareSheet({
  creator,
  videoId,
  close,
}: Props & { close: () => void }) {
  const t = useTheme();
  const { locale } = usePreferences();
  const narrow = useWindowDimensions().width < 640;
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState("image");
  const [excluded, setExcluded] = useState(new Set<string>());
  const [summary, setSummary] = useState(true);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const card = useRef<ComponentRef<typeof View>>(null);
  const resource = useResource(
    `video-share:${creator.channel_id}:${videoId}`,
    (signal) => creatorVideo(creator.channel_id, videoId, signal),
  );
  const data = resource.data;
  const intro = creatorVideoSummary(data);
  const selection = data ? selectVideoContent(data, excluded, summary) : null;
  const content = creatorShareContent(creator, selection, locale, "video");
  const total = (data?.opinions.length ?? 0) + Number(!!intro);
  const count =
    (selection?.opinions.length ?? 0) +
    Number(!!selection?.video?.video_summary);
  const all = count === total;
  // Date, source title and author belong on every image, even when the text spans pages.
  const header = creatorShareContent(
    creator,
    selection
      ? {
          ...selection,
          opinions: [],
          video: selection.video
            ? { ...selection.video, video_summary: null }
            : null,
        }
      : null,
    locale,
    "video",
  );
  const heading = header.text
    .slice(header.title.length, header.url ? -header.url.length : undefined)
    .trim();
  const body = content.text
    .slice(content.title.length, content.url ? -content.url.length : undefined)
    .trim()
    .slice(heading.length)
    .trim();
  const pages = posterPages(body);
  const current = Math.min(page, Math.max(0, pages.length - 1));
  function reset() {
    setPage(0);
    setCopied(false);
    setFailed(false);
  }
  async function perform(kind: "image" | "copy" | "text") {
    if (!count || busy) return;
    setFailed(false);
    setBusy(true);
    let uri: string | undefined;
    try {
      if (kind === "copy") {
        if (!(await Clipboard.setStringAsync(content.text))) throw new Error();
        setCopied(true);
      } else if (kind === "text")
        await Share.share({ title: content.title, message: content.text });
      else {
        if (!(await Sharing.isAvailableAsync())) throw new Error();
        uri = await captureRef(card, { format: "png", quality: 1 });
        await Sharing.shareAsync(uri, {
          mimeType: "image/png",
          UTI: "public.png",
          dialogTitle: content.title,
        });
      }
    } catch {
      setFailed(true);
    } finally {
      if (uri) releaseCapture(uri);
      setBusy(false);
    }
  }
  return (
    <Modal
      transparent
      animationType={narrow ? "slide" : "fade"}
      onRequestClose={() => {
        if (!busy) close();
      }}
    >
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: narrow ? "flex-end" : "center",
        }}
      >
        <Pressable
          disabled={busy}
          onPress={close}
          style={{
            position: "absolute",
            inset: 0,
            backgroundColor: t.text,
            opacity: 0.22,
          }}
        />
        <View
          style={{
            width: "100%",
            maxWidth: 650,
            maxHeight: "92%",
            padding: 18,
            paddingBottom: narrow ? Math.max(18, insets.bottom) : 18,
            backgroundColor: t.background,
            borderRadius: 20,
            gap: 12,
          }}
        >
          <View style={styles.row}>
            <Copy size={19} bold>
              分享视频观点
            </Copy>
            <Button size="sm" disabled={busy} onPress={close}>
              关闭
            </Button>
          </View>
          {!!data?.video?.video_title && (
            <Copy muted lines={1} localize={false}>
              {data.video.video_title}
            </Copy>
          )}
          <Filters
            values={[
              ["image", "图片"],
              ["text", "文案"],
            ]}
            value={mode}
            disabled={busy}
            onChange={setMode}
            stretch
          />
          <ScrollView
            contentContainerStyle={{ gap: 12 }}
            keyboardShouldPersistTaps="handled"
          >
            {resource.loading ? (
              <Copy muted>加载中…</Copy>
            ) : resource.error ? (
              <Failure
                message="这支视频的观点加载失败。"
                retry={resource.refresh}
              />
            ) : !total ? (
              <Copy muted>这支视频暂无已收录观点。</Copy>
            ) : (
              <>
                <View style={styles.row}>
                  <Copy bold size={15}>
                    包含内容 · {count}/{total}
                  </Copy>
                  <Button
                    size="sm"
                    disabled={busy}
                    onPress={() => {
                      reset();
                      setSummary(!all);
                      setExcluded(
                        new Set(all ? data?.opinions.map((o) => o.id) : []),
                      );
                    }}
                  >
                    {all ? "取消全选" : "全选"}
                  </Button>
                </View>
                {!!intro && (
                  <Choice
                    checked={summary}
                    disabled={busy}
                    title="视频概括"
                    body={intro}
                    toggle={() => {
                      reset();
                      setSummary(!summary);
                    }}
                  />
                )}
                {data?.opinions.map((o) => (
                  <Choice
                    key={o.id}
                    checked={!excluded.has(o.id)}
                    disabled={busy}
                    title={o.ticker}
                    body={
                      o.summary || o.thesis || o.key_points?.join(" ") || ""
                    }
                    toggle={() => {
                      reset();
                      const next = new Set(excluded);
                      if (!next.delete(o.id)) next.add(o.id);
                      setExcluded(next);
                    }}
                  />
                ))}
                {!count ? (
                  <Copy muted>请选择要分享的内容。</Copy>
                ) : mode === "text" ? (
                  <Copy selectable localize={false} size={16}>
                    {content.text}
                  </Copy>
                ) : (
                  <>
                    <View
                      ref={card}
                      collapsable={false}
                      style={{
                        alignSelf: "center",
                        width: "100%",
                        maxWidth: 430,
                        backgroundColor: t.surface,
                        padding: 22,
                        gap: 16,
                        borderRadius: 14,
                      }}
                    >
                      <View
                        style={{
                          backgroundColor: t.background,
                          borderRadius: 12,
                          padding: 16,
                          gap: 14,
                        }}
                      >
                        <Copy bold size={19} localize={false}>
                          {content.title}
                        </Copy>
                        {!!heading && (
                          <Copy size={14} muted localize={false}>
                            {heading}
                          </Copy>
                        )}
                        <Copy size={16} lineHeight={25} localize={false}>
                          {pages[current]}
                        </Copy>
                        <View style={styles.row}>
                          <Copy bold size={16}>
                            kolvex.
                          </Copy>
                          <Copy size={12} muted>
                            {current + 1} / {pages.length}
                          </Copy>
                        </View>
                      </View>
                    </View>
                    {pages.length > 1 && (
                      <View style={styles.row}>
                        <Button
                          size="sm"
                          disabled={busy || !current}
                          onPress={() => setPage(current - 1)}
                        >
                          上一张
                        </Button>
                        <Button
                          size="sm"
                          disabled={busy || current === pages.length - 1}
                          onPress={() => setPage(current + 1)}
                        >
                          下一张
                        </Button>
                      </View>
                    )}
                  </>
                )}
              </>
            )}
          </ScrollView>
          {failed && <Failure message="此环境无法导出或分享，请稍后重试。" />}
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: 8,
              alignItems: "center",
            }}
          >
            {!!content.url && <SourceLink url={content.url}>原视频</SourceLink>}
            <View style={{ flex: 1 }} />
            {mode === "text" && (
              <Button
                size="sm"
                disabled={!count || busy}
                onPress={() => void perform("copy")}
              >
                {copied ? "已复制" : "复制文案"}
              </Button>
            )}
            <Button
              size="sm"
              variant="primary"
              block={false}
              disabled={!count || busy}
              onPress={() => void perform(mode === "text" ? "text" : "image")}
            >
              {mode === "text"
                ? "系统分享"
                : pages.length > 1
                  ? "分享当前图片"
                  : "分享图片"}
            </Button>
          </View>
        </View>
      </View>
    </Modal>
  );
}
function Choice({
  title,
  body,
  checked,
  toggle,
  disabled,
}: {
  title: string;
  body: string;
  checked: boolean;
  toggle: () => void;
  disabled: boolean;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      disabled={disabled}
      onPress={toggle}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        minHeight: 38,
      }}
    >
      <SymbolView
        name={{
          ios: checked ? "checkmark.square.fill" : "square",
          android: checked ? "check_box" : "check_box_outline_blank",
          web: checked ? "check_box" : "check_box_outline_blank",
        }}
        tintColor={checked ? t.accent : t.secondary}
        size={18}
      />
      <View style={{ flex: 1, gap: 3 }}>
        <Copy size={14} bold>
          {title}
        </Copy>
        <Copy size={13} muted lines={2} localize={false}>
          {body}
        </Copy>
      </View>
    </Pressable>
  );
}
