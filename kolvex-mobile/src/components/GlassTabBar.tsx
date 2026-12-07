// The iOS bottom navigation: a compact Liquid Glass capsule with Chat, Markets and
// Opinions on the left and a round glass Search button on the right. The system tab bar
// is hidden because iOS 26 always stretches its tab group across the screen.
import { useState } from "react";
import { Pressable, View } from "react-native";
import { router, usePathname } from "expo-router";
import { GlassView } from "expo-glass-effect";
import { SymbolView } from "expo-symbols";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useText } from "../lib/i18n";
import { useTheme } from "../lib/theme";
import { useReduceMotion } from "../lib/useReduceMotion";
import GlassTabs from "./native/GlassTabs";
import { phone } from "./UI";

const TABS = [
  ["chat", "对话"],
  ["index", "行情"],
  ["opinions", "观点"],
] as const;

/** The bar's height: a 48pt tab plus the track's 3pt rim on each side. */
export const TAB_BAR_HEIGHT = phone(48) + 6;
/** The bar's distance from the screen's bottom edge: just inside the home indicator. */
export function tabBarBottom(safeBottom: number) {
  return Math.max(12, safeBottom - 4);
}
/**
 * Room a tab page leaves above the bottom safe area so its last content clears the bar:
 * the bar's top edge, measured from the safe area, which the bar dips slightly into.
 */
export function tabBarSpace(safeBottom: number) {
  return tabBarBottom(safeBottom) + TAB_BAR_HEIGHT - safeBottom;
}

/** Which tab a path belongs to; "" for a path outside the tabs. */
export function currentTab(pathname: string) {
  if (pathname === "/chat") return "chat";
  if (pathname === "/") return "index";
  if (pathname === "/opinions") return "opinions";
  if (pathname.startsWith("/search")) return "search";
  return "";
}

export function GlassTabBar() {
  const t = useTheme();
  const text = useText();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const routed = currentTab(usePathname());
  // The tab just pressed. The bar shows it at once, so the glass thumb starts flowing
  // while the JS thread is still busy rendering the next page; the route catches up.
  const [pending, setPending] = useState<{ key: string; from: string } | null>(
    null,
  );
  // Dropped once the route has moved (reset during render, not in an effect).
  if (pending && routed !== pending.from) setPending(null);
  const current = pending?.key ?? routed;
  const searching = current === "search";
  const go = (key: string) => {
    if (key === current) return;
    setPending({ key, from: routed });
    // Navigate on the next frame, after the bar's new selection has reached the native
    // side, so its animation isn't held behind the page's render.
    requestAnimationFrame(() =>
      router.navigate((key === "index" ? "/" : `/${key}`) as never),
    );
  };
  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        left: 20,
        right: 20,
        bottom: tabBarBottom(insets.bottom),
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
      }}
    >
      <GlassTabs
        size="lg"
        allowEmpty
        values={TABS}
        value={current}
        icons={{
          chat:
            current === "chat"
              ? "bubble.left.and.bubble.right.fill"
              : "bubble.left.and.bubble.right",
          index: "globe",
          opinions: current === "opinions" ? "text.bubble.fill" : "text.bubble",
        }}
        onChange={go}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={text("探索")}
        accessibilityState={{ selected: searching }}
        onPress={() => {
          if (searching) return;
          void Haptics.selectionAsync().catch(() => {});
          go("search");
        }}
        style={({ pressed }) => ({ opacity: pressed ? 0.65 : 1 })}
      >
        <GlassView
          glassEffectStyle="regular"
          // Chosen like a tab: a faint lift, as the capsule's moving thumb has.
          tintColor={searching ? t.wash : undefined}
          colorScheme={t.dark ? "dark" : "light"}
          style={{
            width: TAB_BAR_HEIGHT,
            height: TAB_BAR_HEIGHT,
            borderRadius: TAB_BAR_HEIGHT / 2,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <SymbolView
            // Remounted when Search becomes selected, so its bounce plays once, as the
            // tab icons' do (the Web dock's icons pop when their page opens).
            key={searching ? "selected" : "idle"}
            name="magnifyingglass"
            size={19}
            weight="semibold"
            tintColor={searching ? t.text : t.secondary}
            animationSpec={
              searching && !reduceMotion
                ? { effect: { type: "bounce", wholeSymbol: true } }
                : undefined
            }
          />
        </GlassView>
      </Pressable>
    </View>
  );
}
