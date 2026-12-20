// The Web's segmented tabs drawn in iOS 26 Liquid Glass with SwiftUI's own glass API.
// The track is clear glass, which refracts what scrolls beneath it. Two layers sit on it:
// the labels (or icons), which never move, and under them a glass drop that slides to
// the selected tab. The drop is two glass capsules in a GlassEffectContainer, each on its
// own spring as the edges of the Web's stretch pill (lib/motion/stretchPill.ts): the half
// facing the move leads, the other trails, and the container fuses them into one drop
// that stretches toward the new tab and pulls its tail in.
// Not glassEffectId: it removes the drop and inserts a new one, and the system's
// materialize transition scales and blurs whatever is inside the glass (the labels).
// The system segmented Picker is not used: its track is an opaque grey fill, not glass.
// Labels and icons stay still (no bounce, no blurred style change); only the drop moves.
// Reduce Motion critically damps the springs.
import { useState } from "react";
import * as Haptics from "expo-haptics";
import {
  Capsule,
  GlassEffectContainer,
  Group,
  HStack,
  Host,
  Image,
  ScrollView,
  Text,
  ZStack,
} from "@expo/ui/swift-ui";
import {
  Animation,
  accessibilityAddTraits,
  accessibilityHidden,
  accessibilityLabel,
  animation,
  clipShape,
  contentShape,
  contentTransition,
  font,
  foregroundStyle,
  frame,
  glassEffect,
  offset,
  onGeometryChange,
  onTapGesture,
  opacity,
  padding,
  scaleEffect,
  shadow,
  shapes,
} from "@expo/ui/swift-ui/modifiers";
import { useText } from "../../lib/i18n";
import { useTheme } from "../../lib/theme";
import { useReduceMotion } from "../../lib/useReduceMotion";
import { phone } from "../UI";
import type { GlassTabsProps } from "./GlassTabs";
import { useContentDimensions } from "../../lib/layout";

export type { GlassTabsProps } from "./GlassTabs";
export const glassTabsAvailable = true;

/** The glass drop's motion and look, tuned on the simulator against the Web pill. */
const DROP = {
  /** Stiffness of the half facing the move (the Web's PILL_LEAD). */
  lead: 620,
  /** Stiffness of the half that lags behind (the Web's PILL_TRAIL): the stretch. */
  trail: 170,
  /**
   * Damping ratio for both halves. The Web's are ζ ≈ 0.8 / 0.73; here the two halves
   * overshoot at different rates and the fused drop wobbled several times, so both
   * settle nearer critical (1 = no overshoot).
   */
  dampingRatio: 0.9,
  /** How far apart the two halves may drift and still fuse into one drop. */
  mergeSpacing: 90,
  /**
   * A spring takes about the same time whatever the distance, so a long jump raced.
   * Extra time per tab crossed beyond the first: 2 tabs ×1.22, 3 tabs ×1.44.
   */
  longJumpSlowdown: 0.22,
  /** A lift so the drop reads against the clear track. */
  tintLight: "#FFFFFFD9",
  tintDark: "#FFFFFF2E",
  /** A soft shadow under the drop, so it stands off the track. */
  shadow: { radius: 6, y: 2, color: "#0000001F" },
} as const;
/** Space between tabs; also used to place the drop. */
const TAB_GAP = 2;
type TabModifiers = Parameters<typeof Text>[0]["modifiers"];

export default function GlassTabs({
  values,
  value,
  onChange,
  size = "md",
  stretch = false,
  disabled = false,
  maxWidth,
  icons,
  allowEmpty = false,
}: GlassTabsProps) {
  const t = useTheme();
  const reduceMotion = useReduceMotion();
  const screen = useContentDimensions();
  // The page has 16pt gutters on each side.
  const limit = maxWidth ?? screen.width - 32;
  const text = useText();
  // The tab just pressed. The track shows it at once, in a render of the tabs alone, so
  // the drop starts sliding straight away; `onChange` runs a frame later, so the page's
  // (often heavy) render no longer holds the drop's first frames back. Dropped once
  // `value` moves (reset during render, as GlassTabBar does).
  const [pending, setPending] = useState<{ key: string; from: string } | null>(
    null,
  );
  if (pending && value !== pending.from) setPending(null);
  const current = pending?.key ?? value;
  const found = values.findIndex(([key]) => key === current);
  const selected = allowEmpty ? found : Math.max(0, found);
  const height = phone(size === "sm" ? 32 : size === "lg" ? 48 : 40);

  // Each tab reports its width once SwiftUI has laid it out; the drop's x is the sum
  // of the widths before it. Changes under half a point are ignored, so a measurement
  // never feeds back into another render.
  const [widths, setWidths] = useState<number[]>([]);
  const measure = (index: number, width: number) =>
    setWidths((prev) => {
      if (Math.abs((prev[index] ?? 0) - width) < 0.5) return prev;
      const next = [...prev];
      next[index] = width;
      return next;
    });
  const measured = values.every((_, i) => (widths[i] ?? 0) > 0);

  // Worked out when the choice changes (React's "adjust state while rendering", so the
  // springs swap in the same update): which way the drop heads, how many tabs it
  // crosses, and the tab it rests on. With `allowEmpty` and nothing chosen, the drop
  // stays on its last tab and shrinks away there.
  const [last, setLast] = useState(selected);
  const [movingRight, setMovingRight] = useState(true);
  const [steps, setSteps] = useState(1);
  const [anchor, setAnchor] = useState(Math.max(0, selected));
  if (selected !== last) {
    setLast(selected);
    if (selected >= 0) {
      const from = last >= 0 ? last : anchor;
      setMovingRight(selected > from);
      setSteps(Math.max(1, Math.abs(selected - from)));
      setAnchor(selected);
    }
  }
  const shown = selected >= 0;
  const dropLeft = widths
    .slice(0, anchor)
    .reduce((sum, w) => sum + w + TAB_GAP, 0);
  const dropWidth = widths[anchor] ?? 0;

  const spring = (stiffnessAtOneTab: number) => {
    // Stretch a long jump's time by `slow`: the period goes with 1/√k, so k ÷ slow².
    // Damping is set from the ratio (c = ζ·2√k), so the settle looks the same.
    const slow = 1 + DROP.longJumpSlowdown * (steps - 1);
    const stiffness = stiffnessAtOneTab / (slow * slow);
    return Animation.interpolatingSpring({
      stiffness,
      // Critical damping (ζ = 1) under Reduce Motion: no overshoot, as the Web pill.
      damping:
        (reduceMotion ? 1 : DROP.dampingRatio) * 2 * Math.sqrt(stiffness),
    });
  };
  // One half of the drop. Both halves share the chosen tab's box at rest, so they read
  // as one drop. Two views, because SwiftUI animates one view's frame with a single
  // animation, however its edges are set.
  const half = (key: string, leads: boolean) => (
    <Capsule
      key={key}
      modifiers={[
        // The capsule only carries the glass; its own fill stays invisible.
        foregroundStyle("#00000000"),
        frame({ width: dropWidth, height }),
        glassEffect({
          glass: {
            variant: "regular",
            tint: t.dark ? DROP.tintDark : DROP.tintLight,
          },
          shape: "capsule",
        }),
        offset({ x: dropLeft }),
        animation(spring(leads ? DROP.lead : DROP.trail), selected),
      ]}
    />
  );

  const tabs = values.map(([key, label], index) => {
    const active = index === selected;
    const icon = icons?.[key];
    const modifiers: TabModifiers = [
      font({ size: size === "sm" ? 13 : 14, weight: "semibold" }),
      // Icon tabs are round; text tabs take their label's width.
      ...(icon
        ? [frame({ width: height, height })]
        : [
            padding({ horizontal: phone(size === "sm" ? 12 : 16) }),
            frame(
              stretch
                ? { minHeight: height, maxWidth: 10_000 }
                : { minHeight: height },
            ),
          ]),
      onGeometryChange(({ width }) => measure(index, width)),
      // The drop marks the choice; the label only darkens. It swaps at once: SwiftUI's
      // default transition cross-fades the old and new styles through a blur.
      foregroundStyle(active ? t.text : t.secondary),
      contentTransition("identity"),
      contentShape(shapes.capsule()),
      accessibilityLabel(text(label)),
      accessibilityAddTraits(
        active ? ["isButton", "isSelected"] : ["isButton"],
      ),
      onTapGesture(() => {
        if (disabled || active) return;
        void Haptics.selectionAsync().catch(() => {});
        setPending({ key, from: value });
        requestAnimationFrame(() => onChange(key));
      }),
    ];
    return icon ? (
      // Like a label, the icon never moves: only the drop marks the choice.
      <Image
        key={key}
        systemName={icon as never}
        size={size === "sm" ? 13 : size === "lg" ? 19 : 15}
        modifiers={modifiers}
      />
    ) : (
      <Text key={key} modifiers={modifiers}>
        {text(label)}
      </Text>
    );
  });

  const row = (
    <ZStack alignment="leading" modifiers={[padding({ all: 3 })]}>
      {measured ? (
        <GlassEffectContainer
          spacing={DROP.mergeSpacing}
          modifiers={[
            shadow(DROP.shadow),
            // Nothing chosen: the drop shrinks away on its tab (no opacity: glass
            // under opacity below 1 does not render properly).
            scaleEffect(shown ? 1 : 0.01),
            animation(spring(DROP.lead), shown),
            accessibilityHidden(true),
          ]}
        >
          <ZStack alignment="leading">
            {half("left", !movingRight)}
            {half("right", movingRight)}
          </ZStack>
        </GlassEffectContainer>
      ) : null}
      <HStack spacing={TAB_GAP}>{tabs}</HStack>
    </ZStack>
  );
  // Clear glass: the see-through Liquid Glass that refracts the content beneath it.
  // The bottom tab bar (`lg`) floats over any content, so it uses the denser regular
  // glass the system tab bar has, to keep its icons readable.
  const trackGlass = glassEffect({
    glass: { variant: size === "lg" ? "regular" : "clear" },
    shape: "capsule",
  });
  // The track's height is known up front (tab + 3pt padding on each side). Giving the
  // host that height, rather than measuring it, keeps the rows below from laying out
  // against a zero-height host and drawing under the tabs on first mount.
  const trackHeight = height + 6;
  return (
    <Host
      // Yoga places this host; SwiftUI must not push its content away from the
      // status bar or keyboard when the host scrolls under them.
      ignoreSafeArea="all"
      // A full-width bar fills its row; otherwise the track takes its own width,
      // capped by the row, and scrolls when the tabs are wider.
      matchContents={stretch ? false : { horizontal: true }}
      colorScheme={t.dark ? "dark" : "light"}
      style={
        stretch
          ? { alignSelf: "stretch", height: trackHeight }
          : {
              alignSelf: "flex-start",
              maxWidth: "100%",
              flexShrink: 1,
              height: trackHeight,
            }
      }
    >
      {stretch ? (
        <Group modifiers={[trackGlass, opacity(disabled ? 0.45 : 1)]}>
          {row}
        </Group>
      ) : (
        // The glass capsule wraps the scroller, so its ends stay round while tabs scroll.
        <ScrollView
          axes="horizontal"
          showsIndicators={false}
          modifiers={[
            frame({ maxWidth: limit }),
            clipShape("capsule"),
            trackGlass,
            opacity(disabled ? 0.45 : 1),
          ]}
        >
          {row}
        </ScrollView>
      )}
    </Host>
  );
}
