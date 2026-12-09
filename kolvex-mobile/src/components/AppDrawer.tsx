// The app's side drawer, opened from a page's ≡ button (the chat page's history button)
// or a swipe from the left edge. The whole tab view slides right and the drawer sits
// behind it: the menu's pages as icon rows, and on the chat page the chat history below
// them with a floating new-chat button, like ChatGPT's single sidebar.
import { createContext, useContext } from "react";
import {
  Animated,
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
} from "react-native";
import { router, usePathname } from "expo-router";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useText } from "../lib/i18n";
import { portfolioEnabled } from "../lib/productFeatures";
import { useTheme } from "../lib/theme";
import { ChatHistoryList } from "./ChatHistoryDrawer";
import ChatGlassButton from "./native/ChatGlassButton";
import { Copy, GlassIconButton, phone } from "./UI";

type Item = {
  href: string;
  label: string;
  icon: SymbolViewProps["name"];
};

// The Web's dock menu order; Log out lives in Settings. Each page is pushed over the tabs.
const ITEMS: Item[] = [
  {
    href: "/watchlist",
    label: "自选股",
    icon: { ios: "star", android: "star", web: "star" },
  },
  {
    href: "/briefs",
    label: "日报",
    icon: { ios: "newspaper", android: "newspaper", web: "newspaper" },
  },
  {
    href: "/news",
    label: "新闻",
    icon: {
      ios: "dot.radiowaves.left.and.right",
      android: "sensors",
      web: "sensors",
    },
  },
  {
    href: "/person-updates",
    label: "动态",
    icon: { ios: "person", android: "person", web: "person" },
  },
  {
    href: "/workspaces",
    label: "工作区",
    icon: { ios: "folder", android: "folder", web: "folder" },
  },
  {
    href: "/research",
    label: "研究",
    icon: {
      ios: "binoculars",
      android: "travel_explore",
      web: "travel_explore",
    },
  },
  {
    href: "/superinvestors",
    label: "超级投资者",
    icon: {
      ios: "building.columns",
      android: "account_balance",
      web: "account_balance",
    },
  },
  {
    href: "/congress-trades",
    label: "国会议员交易",
    icon: { ios: "scroll", android: "gavel", web: "gavel" },
  },
  {
    href: "/options-activity",
    label: "期权异动",
    icon: {
      ios: "waveform.path.ecg",
      android: "monitor_heart",
      web: "monitor_heart",
    },
  },
  {
    href: "/paper-trading",
    label: "虚拟交易",
    icon: { ios: "book", android: "menu_book", web: "menu_book" },
  },
  ...(portfolioEnabled
    ? [
        {
          href: "/portfolio",
          label: "投资组合",
          icon: { ios: "briefcase", android: "work", web: "work" },
        } as Item,
        {
          href: "/community",
          label: "社区",
          icon: { ios: "person.3", android: "groups", web: "groups" },
        } as Item,
      ]
    : []),
  {
    href: "/settings",
    label: "设置",
    icon: { ios: "gearshape", android: "settings", web: "settings" },
  },
];
const ADMIN: Item = {
  href: "/admin",
  label: "管理员",
  icon: {
    ios: "checkmark.shield",
    android: "verified_user",
    web: "verified_user",
  },
};

/** Opens the drawer; null outside the tabs, where pages are pushed and have Back. */
export const AppDrawerContext = createContext<(() => void) | null>(null);

/**
 * A tab page's pinned header: the ≡ button that opens the drawer, then the page's own
 * control (its tabs), which gets the rest of the row as `width`.
 */
export function MenuHeader({
  children,
}: {
  children: (width: number) => React.ReactNode;
}) {
  const { width } = useWindowDimensions();
  // Page gutters, the round button and the gap after it.
  const rest = width - 32 - phone(40) - phone(8);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: phone(8) }}>
      <MenuButton />
      <View style={{ flex: 1, minWidth: 0 }}>{children(rest)}</View>
    </View>
  );
}

/** The ≡ button that opens the drawer, for a tab page's header. */
export function MenuButton() {
  const open = useContext(AppDrawerContext);
  if (!open) return null;
  return (
    <GlassIconButton
      icon={{ ios: "line.3.horizontal", android: "menu", web: "menu" }}
      label="打开导航菜单"
      onPress={open}
    />
  );
}

export function AppDrawer({
  width,
  visible,
  progress,
  onClose,
  isAdmin,
  user,
}: {
  width: number;
  visible: boolean;
  /** 0 closed → 1 open; the drawer fades out as the tabs slide back over it. */
  progress: Animated.Value;
  onClose: () => void;
  /** Read by the always-mounted tab layout, so the row doesn't pop in each time. */
  isAdmin: boolean;
  user?: string;
}) {
  const t = useTheme();
  const text = useText();
  const insets = useSafeAreaInsets();
  // Read here rather than in the tab layout, so a tab switch doesn't re-render the
  // layout. On the chat page the chat history follows the menu.
  const chat = usePathname() === "/chat";
  const items = isAdmin ? [...ITEMS, ADMIN] : ITEMS;
  const top = insets.top + phone(8);
  const bottom = Math.max(16, insets.bottom);
  const menu = (
    <View style={{ gap: 2 }}>
      {items.map((item) => (
        <Row
          key={item.href}
          item={item}
          onPress={() => {
            onClose();
            router.push(item.href as never);
          }}
        />
      ))}
    </View>
  );
  return (
    <Animated.View
      accessibilityElementsHidden={!visible}
      onAccessibilityEscape={onClose}
      importantForAccessibility={visible ? "auto" : "no-hide-descendants"}
      pointerEvents={visible ? "auto" : "none"}
      style={{
        position: "absolute",
        top: 0,
        bottom: 0,
        left: 0,
        width,
        backgroundColor: t.background,
        opacity: progress.interpolate({
          inputRange: [0, 0.25, 1],
          outputRange: [0, 1, 1],
          extrapolate: "clamp",
        }),
      }}
    >
      {chat && user ? (
        <ChatHistoryList
          user={user}
          topPadding={top}
          bottomPadding={bottom + 72}
          header={
            <View style={{ gap: phone(16), paddingBottom: phone(8) }}>
              {menu}
              <View
                style={{
                  height: 1,
                  marginHorizontal: 8,
                  backgroundColor: t.border,
                }}
              />
              <View style={{ paddingHorizontal: 8 }}>
                <Copy size={20} bold>
                  历史对话
                </Copy>
              </View>
            </View>
          }
          onOpen={(id) => {
            onClose();
            router.push(`/chat/${encodeURIComponent(id)}`);
          }}
        />
      ) : (
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: 14,
            paddingTop: top,
            paddingBottom: bottom + 16,
          }}
        >
          {menu}
        </ScrollView>
      )}
      {/* Gone the moment the drawer starts closing, so it never rides over the page. */}
      {chat && visible && (
        <View style={{ position: "absolute", left: 20, bottom }}>
          <ChatGlassButton
            icon="new"
            label={text("新建对话")}
            showLabel
            onPress={() => {
              onClose();
              // A new `fresh` key remounts the chat page with an empty composer.
              router.navigate({
                pathname: "/chat",
                params: { fresh: String(Date.now()) },
              });
            }}
          />
        </View>
      )}
    </Animated.View>
  );
}

function Row({ item, onPress }: { item: Item; onPress: () => void }) {
  const t = useTheme();
  const text = useText();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={text(item.label)}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 14,
        minHeight: 48,
        paddingHorizontal: 10,
        borderRadius: phone(16),
        backgroundColor: pressed ? t.wash : "transparent",
      })}
    >
      <View style={{ width: 24, alignItems: "center" }}>
        <SymbolView name={item.icon} size={18} tintColor={t.text} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Copy size={17} lines={1}>
          {item.label}
        </Copy>
      </View>
    </Pressable>
  );
}
