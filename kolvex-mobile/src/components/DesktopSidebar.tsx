// The Web's desktop sidebar (components/layout/Sidebar.tsx) for wide windows: the
// wordmark, the AI chat call to action and Search over a rule, then the pages grouped by
// what the user is doing (KOL opinions with one row per source), and the account card
// at the foot. It replaces the tab bar and the ≡ drawer; past chats open from the chat
// page's own history sheet, as on the Web.
import { useContext } from "react";
import { Image, Pressable, ScrollView, View } from "react-native";
import { router, useGlobalSearchParams, usePathname } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { profile } from "../lib/contentApi";
import { useText } from "../lib/i18n";
import { DesktopSidebarWidth } from "../lib/layout";
import { useResource } from "../lib/useResource";
import { useTheme } from "../lib/theme";
import { useAuth } from "../state/Auth";
import { ADMIN, ITEMS, OPINION_SOURCES, type Item } from "../lib/menuItems";
import { PlatformIcon } from "./PlatformIcon";
import { Copy } from "./UI";

const WORDMARK = {
  light: require("../../assets/brand/kolvex-wordmark-light.png"),
  dark: require("../../assets/brand/kolvex-wordmark-dark.png"),
  aspect: 480 / 125,
  icon: require("../../assets/brand/kolvex-icon-small.png"),
};

/** Pages the Web's navItems.ts marks with a Beta tag. */
const BETA = new Set<string>(["/market-risk", "/trade-os"]);

/** The tab pages: reached by switching tabs, never pushed. */
const TABS = new Set(["/", "/chat", "/opinions", "/search"]);

const CHAT: Item = {
  href: "/chat",
  label: "AI 对话",
  icon: {
    ios: "bubble.left.and.bubble.right",
    android: "forum",
    web: "forum",
  },
};
const SEARCH: Item = {
  href: "/search",
  label: "探索",
  icon: { ios: "magnifyingglass", android: "search", web: "search" },
};
const MARKETS: Item = {
  href: "/",
  label: "行情",
  icon: { ios: "chart.bar", android: "bar_chart", web: "bar_chart" },
};
const CHART: Item = {
  href: "/chart",
  label: "看盘",
  icon: {
    ios: "chart.xyaxis.line",
    android: "candlestick_chart",
    web: "candlestick_chart",
  },
};
const MARKET_RISK: Item = {
  href: "/market-risk",
  label: "市场风险",
  icon: {
    ios: "gauge.with.dots.needle.50percent",
    android: "speed",
    web: "speed",
  },
};
const OPINIONS: Item = {
  href: "/opinions",
  label: "KOL 观点",
  icon: {
    ios: "bubble.left.and.text.bubble.right",
    android: "forum",
    web: "forum",
  },
};

const byHref = new Map(ITEMS.map((item) => [item.href, item]));
const pick = (...hrefs: string[]) =>
  hrefs.flatMap((href) => {
    const item = byHref.get(href);
    return item ? [item] : [];
  });

// The Web's NAV_GROUPS, holding only the pages this app has.
const GROUPS: { title: string; items: Item[] }[] = [
  { title: "盯盘", items: [MARKETS, CHART, ...pick("/watchlist")] },
  {
    title: "资讯",
    items: [...pick("/briefs", "/news", "/person-updates"), OPINIONS],
  },
  {
    title: "资金动向",
    items: [
      ...pick("/superinvestors", "/congress-trades", "/options-activity"),
      MARKET_RISK,
    ],
  },
  { title: "交易", items: pick("/trade-os") },
  { title: "AI 研究", items: pick("/workspaces", "/research") },
  {
    title: "组合与模拟",
    items: pick("/portfolio", "/community", "/paper-trading"),
  },
].filter((group) => group.items.length > 0);

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function go(pathname: string, href: string) {
  if (pathname === href) return;
  // Tabs: back to the tab view and switch. Other pages: pushed over the tabs, or swapped
  // in for the page already pushed, so sidebar hops don't pile up a back stack.
  if (TABS.has(href)) router.navigate(href as never);
  else if (TABS.has(pathname)) router.push(href as never);
  else router.replace(href as never);
}

export function DesktopSidebar({
  collapsed,
  onToggle,
}: {
  collapsed: boolean;
  onToggle: () => void;
}) {
  const width = useContext(DesktopSidebarWidth);
  const t = useTheme();
  const text = useText();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const session = useAuth().session;
  const user = session?.user.id;
  // The KOL opinions source on show, for its sub-rows.
  const source =
    useGlobalSearchParams<{ source?: string }>().source ?? "youtube";
  const account = useResource(`dock-profile:${user}`, (signal) =>
    user ? profile(user, signal) : Promise.resolve(null),
  );
  const me = account.data;
  const name =
    me?.full_name || me?.username || me?.email || session?.user.email || "";
  const email = me?.email || session?.user.email || "";
  const onOpinions = isActive(pathname, OPINIONS.href);
  const onSettings = isActive(pathname, "/settings");

  const groups = (
    <View style={{ gap: collapsed ? 12 : 24 }}>
      {GROUPS.map((group) => (
        <View key={group.title} style={{ gap: 2 }}>
          {!collapsed && (
            <View
              style={{ height: 24, justifyContent: "center", paddingLeft: 8 }}
            >
              <Copy size={11} bold muted>
                {group.title}
              </Copy>
            </View>
          )}
          {group.items.map((item) =>
            item === OPINIONS ? (
              <View key={item.href} style={{ gap: 2 }}>
                {/* The parent marks its section; the source row carries the fill. */}
                {!collapsed && (
                  <Row
                    item={item}
                    active={false}
                    strong={onOpinions}
                    onPress={() =>
                      router.navigate({
                        pathname: "/opinions",
                        params: { source: "youtube", view: "posts" },
                      })
                    }
                  />
                )}
                <View
                  style={{
                    marginLeft: collapsed ? 0 : 20,
                    marginTop: collapsed ? 0 : 2,
                    paddingLeft: collapsed ? 0 : 12,
                    borderLeftWidth: collapsed ? 0 : 1,
                    borderLeftColor: t.border,
                    gap: 2,
                  }}
                >
                  {OPINION_SOURCES.map(([key, label]) => (
                    <SubRow
                      key={key}
                      platform={key}
                      label={label}
                      collapsed={collapsed}
                      active={onOpinions && source === key}
                      onPress={() =>
                        router.navigate({
                          pathname: "/opinions",
                          params: { source: key, view: "posts" },
                        })
                      }
                    />
                  ))}
                </View>
              </View>
            ) : (
              <Row
                key={item.href}
                item={item}
                collapsed={collapsed}
                active={isActive(pathname, item.href)}
                onPress={() => go(pathname, item.href)}
              />
            ),
          )}
        </View>
      ))}
    </View>
  );

  return (
    <View
      accessibilityRole="menu"
      style={{
        width,
        borderRightWidth: 1,
        borderRightColor: t.border,
        backgroundColor: t.background,
      }}
    >
      {/* Fixed top: wordmark, the AI chat call to action and Search. */}
      <View
        style={{
          paddingTop: insets.top + 8,
          paddingHorizontal: collapsed ? 8 : 12,
          paddingBottom: 12,
          gap: 12,
          borderBottomWidth: 1,
          borderBottomColor: t.border,
        }}
      >
        <View
          style={{
            flexDirection: collapsed ? "column" : "row",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 4,
          }}
        >
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="Kolvex"
            onPress={() => go(pathname, "/")}
            style={{ paddingVertical: 4, paddingHorizontal: 4 }}
          >
            <Image
              source={
                collapsed
                  ? WORDMARK.icon
                  : t.dark
                    ? WORDMARK.dark
                    : WORDMARK.light
              }
              style={{
                height: collapsed ? 28 : 18,
                width: collapsed ? 28 : 18 * WORDMARK.aspect,
                borderRadius: collapsed ? 6 : 0,
              }}
              resizeMode="contain"
              accessibilityElementsHidden
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={text(collapsed ? "展开侧栏" : "折叠侧栏")}
            accessibilityState={{ expanded: !collapsed }}
            onPress={onToggle}
            style={({ pressed }) => ({
              width: 32,
              height: 32,
              borderRadius: 16,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: pressed ? t.wash : "transparent",
            })}
          >
            <SymbolView
              name={{
                ios: "sidebar.left",
                android: "left_panel_close",
                web: "left_panel_close",
              }}
              size={16}
              tintColor={t.secondary}
            />
          </Pressable>
        </View>
        <View style={{ gap: 2 }}>
          <Cta
            label={CHAT.label}
            icon={CHAT.icon}
            collapsed={collapsed}
            onPress={() => go(pathname, CHAT.href)}
          />
          <Row
            item={SEARCH}
            collapsed={collapsed}
            active={isActive(pathname, SEARCH.href)}
            onPress={() => go(pathname, SEARCH.href)}
          />
        </View>
      </View>
      <View style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: collapsed ? 8 : 12,
            paddingVertical: 16,
          }}
        >
          {groups}
        </ScrollView>
      </View>
      {/* Fixed bottom: the account card, which is also the way into Settings. */}
      <View
        style={{
          gap: 2,
          paddingHorizontal: collapsed ? 8 : 12,
          paddingTop: 12,
          paddingBottom: Math.max(12, insets.bottom),
          borderTopWidth: 1,
          borderTopColor: t.border,
        }}
      >
        {me?.is_admin && (
          <Row
            item={ADMIN}
            collapsed={collapsed}
            active={isActive(pathname, ADMIN.href)}
            onPress={() => go(pathname, ADMIN.href)}
          />
        )}
        {!!name && (
          <Pressable
            accessibilityRole="menuitem"
            accessibilityLabel={`${name} · ${text("设置")}`}
            accessibilityState={{ selected: onSettings }}
            onPress={() => go(pathname, "/settings")}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              minHeight: 48,
              justifyContent: collapsed ? "center" : undefined,
              paddingHorizontal: collapsed ? 0 : 8,
              borderRadius: 12,
              backgroundColor: onSettings
                ? t.tint
                : pressed
                  ? t.wash
                  : "transparent",
            })}
          >
            {me?.avatar_url ? (
              <Image
                source={{ uri: me.avatar_url }}
                style={{ width: 32, height: 32, borderRadius: 16 }}
                accessibilityElementsHidden
              />
            ) : (
              <View
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 16,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: t.tint,
                }}
              >
                <Copy size={13} bold localize={false}>
                  {name.slice(0, 1).toUpperCase()}
                </Copy>
              </View>
            )}
            {!collapsed && (
              <>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Copy size={14} bold lines={1} localize={false}>
                    {name}
                  </Copy>
                  {/* The Web's account card: the name over the sign-in email. */}
                  {!!email && email !== name && (
                    <Copy size={12} muted lines={1} localize={false}>
                      {email}
                    </Copy>
                  )}
                </View>
                <SymbolView
                  name={{
                    ios: "chevron.right",
                    android: "chevron_right",
                    web: "chevron_right",
                  }}
                  size={12}
                  tintColor={t.secondary}
                />
              </>
            )}
          </Pressable>
        )}
      </View>
    </View>
  );
}

/** The Web's sidebar-chat-cta: a filled control-radius bar with an arrow. */
function Cta({
  label,
  icon,
  collapsed,
  onPress,
}: {
  label: string;
  icon: Item["icon"];
  collapsed: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  const text = useText();
  return (
    <Pressable
      accessibilityRole="menuitem"
      accessibilityLabel={text(label)}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        height: 44,
        justifyContent: collapsed ? "center" : undefined,
        paddingHorizontal: collapsed ? 0 : 12,
        marginBottom: 6,
        borderRadius: 10,
        backgroundColor: t.thumb,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <SymbolView name={icon} size={18} tintColor={t.onThumb} />
      {!collapsed && (
        <>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Copy size={14} bold lines={1} color={t.onThumb}>
              {label}
            </Copy>
          </View>
          <SymbolView
            name={{
              ios: "arrow.right",
              android: "arrow_forward",
              web: "arrow_forward",
            }}
            size={14}
            tintColor={t.onThumb}
          />
        </>
      )}
    </Pressable>
  );
}

function Row({
  item,
  active,
  collapsed = false,
  strong = false,
  onPress,
}: {
  item: Item;
  active: boolean;
  collapsed?: boolean;
  /** Bold without the fill: a parent whose child row is the page on show. */
  strong?: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  const text = useText();
  const on = active || strong;
  return (
    <Pressable
      accessibilityRole="menuitem"
      accessibilityLabel={text(item.label)}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        height: 36,
        justifyContent: collapsed ? "center" : undefined,
        paddingHorizontal: collapsed ? 0 : 8,
        borderRadius: 18,
        backgroundColor: active ? t.tint : pressed ? t.wash : "transparent",
      })}
    >
      <SymbolView
        name={item.icon}
        size={16}
        tintColor={on ? t.text : t.secondary}
      />
      {!collapsed && (
        <View style={{ flex: 1, minWidth: 0 }}>
          <Copy size={14} bold={on} lines={1} color={on ? t.text : t.secondary}>
            {item.label}
          </Copy>
        </View>
      )}
      {!collapsed && BETA.has(String(item.href)) && (
        <View
          style={{
            borderRadius: 4,
            borderWidth: 1,
            borderColor: `${t.warning}40`,
            backgroundColor: `${t.warning}26`,
            paddingHorizontal: 5,
          }}
        >
          <Copy
            size={10}
            lineHeight={16}
            bold
            color={t.warning}
            localize={false}
          >
            BETA
          </Copy>
        </View>
      )}
    </Pressable>
  );
}

/** A KOL opinions source, with its platform mark like the Web's sub-menu. */
function SubRow({
  platform,
  label,
  active,
  collapsed,
  onPress,
}: {
  platform: (typeof OPINION_SOURCES)[number][0];
  label: string;
  active: boolean;
  collapsed: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  const text = useText();
  const color = active ? t.text : t.secondary;
  return (
    <Pressable
      accessibilityRole="menuitem"
      accessibilityLabel={text(label)}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        height: 32,
        justifyContent: collapsed ? "center" : undefined,
        paddingHorizontal: collapsed ? 0 : 8,
        borderRadius: 16,
        backgroundColor: active ? t.tint : pressed ? t.wash : "transparent",
      })}
    >
      {platform === "xhs" ? (
        <SymbolView
          name={{ ios: "book", android: "book", web: "book" }}
          size={14}
          tintColor={color}
        />
      ) : (
        <PlatformIcon platform={platform} size={14} color={color} />
      )}
      {!collapsed && (
        <Copy size={13} bold={active} lines={1} color={color}>
          {label}
        </Copy>
      )}
    </Pressable>
  );
}
