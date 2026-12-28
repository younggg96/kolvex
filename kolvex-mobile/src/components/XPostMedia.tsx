// The Web's XPostMedia (components/x/XPostMedia.tsx): the images and videos of an X post,
// loaded from the copies the backend archived. One attachment fills the width up to 224pt
// tall; several sit in a two-column grid of 4:3 tiles. Tapping an image opens the full file.
// The App has no video player (expo-video is not installed), so a video shows its poster
// with 「在 X 观看视频」 and opens the post on X, as the Web does when a video will not play.
import { useState } from "react";
import { Image, Linking, Pressable, View } from "react-native";
import { SymbolView } from "expo-symbols";
import type { XMediaAsset } from "../lib/contentTypes";
import { safeExternal } from "../lib/links";
import { useTheme } from "../lib/theme";
import { isXVideo, xMediaEntries, type XMediaEntry } from "../lib/xMedia";
import { Copy } from "./UI";

const GAP = 6;
const SINGLE_MAX_HEIGHT = 224; // the Web's max-h-56
const MAX_WIDTH = 448; // the Web's max-w-md

const fade = (hex: string, opacity: number) =>
  `${hex}${Math.round(opacity * 255)
    .toString(16)
    .padStart(2, "0")}`;

function open(url: string | null) {
  if (url) void Linking.openURL(url).catch(() => {});
}

function Attachment({
  entry,
  tiled,
  width,
}: {
  entry: XMediaEntry;
  tiled: boolean;
  width: number;
}) {
  const t = useTheme();
  const [failed, setFailed] = useState(false);
  // An image's own shape is only known once it loads; 4:3 until then.
  const [ratio, setRatio] = useState(4 / 3);
  const video = isXVideo(entry);
  const label = video ? "在 X 观看视频" : "在 X 查看图片";
  const source = safeExternal(entry.source);
  const image = entry.asset?.kind === "image" ? entry.asset : entry.poster;

  if (failed || !image) {
    if (!source) return null;
    return (
      <View
        style={{
          width: tiled ? width : undefined,
          minHeight: 44,
          justifyContent: "center",
        }}
      >
        <Copy size={12} role="link" onPress={() => open(source)}>
          {label}
        </Copy>
      </View>
    );
  }

  const height = tiled
    ? (width * 3) / 4
    : Math.min(SINGLE_MAX_HEIGHT, width / ratio);
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={video ? label : "打开完整图片"}
      onPress={() => open(video ? source : safeExternal(image.url))}
      style={({ pressed }) => ({
        width: tiled ? width : Math.min(width, height * ratio),
        height,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: t.border,
        backgroundColor: t.tint,
        overflow: "hidden",
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Image
        source={{ uri: image.url }}
        accessibilityIgnoresInvertColors
        resizeMode={tiled ? "cover" : "contain"}
        style={{ width: "100%", height: "100%" }}
        onError={() => setFailed(true)}
        onLoad={(event) => {
          const { width: w, height: h } = event.nativeEvent.source;
          if (w > 0 && h > 0) setRatio(w / h);
        }}
      />
      {video && (
        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 10,
            paddingVertical: 8,
            backgroundColor: fade(t.surface, 0.9),
          }}
        >
          <SymbolView
            name={{
              ios: "play.fill",
              android: "play_arrow",
              web: "play_arrow",
            }}
            size={12}
            tintColor={t.text}
          />
          <Copy size={12}>{label}</Copy>
        </View>
      )}
    </Pressable>
  );
}

export function XPostMedia({
  assets,
  sourceLinks,
}: {
  assets?: XMediaAsset[];
  sourceLinks: string[];
}) {
  const [width, setWidth] = useState(0);
  const entries = xMediaEntries(assets, sourceLinks);
  if (!entries.length) return null;
  const tiled = entries.length > 1;
  return (
    <View
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{
        width: "100%",
        maxWidth: MAX_WIDTH,
        flexDirection: "row",
        flexWrap: "wrap",
        gap: GAP,
      }}
    >
      {width > 0 &&
        entries.map((entry) => (
          <Attachment
            key={`${entry.source}:${entry.asset?.key ?? ""}:${entry.poster?.key ?? ""}`}
            entry={entry}
            tiled={tiled}
            width={tiled ? (width - GAP) / 2 : width}
          />
        ))}
    </View>
  );
}
