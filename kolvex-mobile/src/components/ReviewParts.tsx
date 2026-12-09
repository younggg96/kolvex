// The Web's components/youtube/reviewParts.tsx plus the small pieces every review view shares:
// the Web's strings in the reader's language, an in-place ⓘ, signed figures, badges and tiles.
import { useState } from "react";
import { Image, Linking, Pressable, View } from "react-native";
import { SymbolView } from "expo-symbols";
import { safeExternal } from "../lib/links";
import { reviewFigure, type ReviewSentiment } from "../lib/opinionReview";
import { reviewT } from "../lib/opinionReviewApi";
import { useTheme } from "../lib/theme";
import { usePreferences } from "../state/Preferences";
import { Copy } from "./UI";

export function useReview() {
  const { locale } = usePreferences();
  return {
    t: reviewT(locale),
    locale,
    intl: locale === "en" ? "en-US" : "zh-CN",
  };
}

export function useToneColor() {
  const t = useTheme();
  return (tone: "positive" | "negative" | "flat") =>
    tone === "positive" ? t.accent : tone === "negative" ? t.negative : t.text;
}

/** Plain text from the Web's strings, already in the reader's language. */
export function Text({
  children,
  size = 14,
  muted,
  bold,
  color,
}: {
  children: string;
  size?: number;
  muted?: boolean;
  bold?: boolean;
  color?: string;
}) {
  return (
    <Copy size={size} muted={muted} bold={bold} color={color} localize={false}>
      {children}
    </Copy>
  );
}

/** The Web's InfoTip: an ⓘ that opens its note in place. */
export function Info({ label, children }: { label: string; children: string }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        hitSlop={12}
        onPress={() => setOpen((value) => !value)}
      >
        <SymbolView
          name={{ ios: "info.circle", android: "info", web: "info" }}
          size={13}
          tintColor={t.secondary}
        />
      </Pressable>
      {open ? (
        <View
          style={{
            width: "100%",
            padding: 10,
            borderRadius: 10,
            backgroundColor: t.tint,
          }}
        >
          <Text size={12}>{children}</Text>
        </View>
      ) : null}
    </>
  );
}

export function Figure({ value, size = 14 }: { value: number; size?: number }) {
  const color = useToneColor();
  const figure = reviewFigure(value);
  return (
    <Text size={size} bold color={color(figure.tone)}>
      {figure.text}
    </Text>
  );
}

/** The Web's MoveRow: a move drawn from a centre line, left down and right up. */
export function SentimentBadge({ sentiment }: { sentiment: ReviewSentiment }) {
  const t = useTheme();
  const { t: rt } = useReview();
  const color = sentiment === "bullish" ? t.accent : t.negative;
  return (
    <View
      style={{
        paddingHorizontal: 6,
        paddingVertical: 1,
        borderRadius: 4,
        backgroundColor: `${color}1A`,
      }}
    >
      <Text size={11} bold color={color}>
        {rt(`youtubeOpinions.review.${sentiment}`)}
      </Text>
    </View>
  );
}

export function Chip({ children }: { children: string }) {
  const t = useTheme();
  return (
    <View
      style={{
        paddingHorizontal: 6,
        paddingVertical: 1,
        borderRadius: 4,
        backgroundColor: t.tint,
      }}
    >
      <Text size={11} bold>
        {children}
      </Text>
    </View>
  );
}

/** The Web's Tile: a labelled figure; the sign or word states direction, colour only helps. */
export function Tile({
  label,
  value,
  tone = "flat",
}: {
  label: string;
  value: string;
  tone?: "positive" | "negative" | "flat";
}) {
  const t = useTheme();
  const color = useToneColor();
  return (
    <View
      style={{
        flex: 1,
        minWidth: 0,
        paddingHorizontal: 10,
        paddingVertical: 8,
        borderRadius: 8,
        backgroundColor: t.tint,
      }}
    >
      <Copy size={11} muted lines={1} localize={false}>
        {label}
      </Copy>
      <Text size={14} bold color={color(tone)}>
        {value}
      </Text>
    </View>
  );
}

/** The Web's VideoLink: an icon link to the source video. */
export function VideoLink({ url }: { url: string | null }) {
  const t = useTheme();
  const { t: rt } = useReview();
  const safe = url ? safeExternal(url) : null;
  if (!safe) return null;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={rt("youtubeOpinions.review.watchVideo")}
      hitSlop={10}
      onPress={() => void Linking.openURL(safe).catch(() => {})}
    >
      <SymbolView
        name={{
          ios: "play.circle",
          android: "play_circle",
          web: "play_circle",
        }}
        size={18}
        tintColor={t.secondary}
      />
    </Pressable>
  );
}

/** The Web's CreatorAvatar: the channel image, else the first character of the name. */
export function CreatorAvatar({
  name,
  url,
  size = 32,
}: {
  name: string;
  url?: string | null;
  size?: number;
}) {
  const t = useTheme();
  const [failed, setFailed] = useState(false);
  const safe = url && !failed ? safeExternal(url) : null;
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
      {safe ? (
        <Image
          source={{ uri: safe }}
          onError={() => setFailed(true)}
          style={{ width: size, height: size }}
        />
      ) : (
        <Copy size={12} bold localize={false}>
          {Array.from(name)[0] ?? ""}
        </Copy>
      )}
    </View>
  );
}
