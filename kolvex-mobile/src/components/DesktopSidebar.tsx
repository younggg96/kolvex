// The Web's desktop sidebar (components/layout/Sidebar.tsx) for wide windows: the
// wordmark, the AI chat call to action and Search over a rule, then the pages grouped by
// what the user is doing (KOL opinions with one row per source), and the account card
// at the foot. It replaces the tab bar and the ≡ drawer; on the chat page the chat
// history follows the menu, as it does in the drawer.
import { Image, Pressable, ScrollView, View } from "react-native";
import { router, useGlobalSearchParams, usePathname } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { profile } from "../lib/contentApi";
import { useText } from "../lib/i18n";
import { SIDEBAR_WIDTH } from "../lib/layout";
import { useResource } from "../lib/useResource";
import { useTheme } from "../lib/theme";
import { useAuth } from "../state/Auth";
import { ADMIN, ITEMS, OPINION_SOURCES, type Item } from "../lib/menuItems";
import { ChatHistoryList } from "./ChatHistoryDrawer";
import ChatGlassButton from "./native/ChatGlassButton";
import { PlatformIcon } from "./PlatformIcon";
import { Copy } from "./UI";

const WORDMARK = {
  light: require("../../assets/brand/kolvex-wordmark-light.png"),
  dark: require("../../assets/brand/kolvex-wordmark-dark.png"),
  aspect: 480 / 125,
};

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
  { title: "盯盘", items: [MARKETS, ...pick("/watchlist")] },
  {
    title: "资讯",
    items: [...pick("/briefs", "/news", "/person-updates"), OPINIONS],
  },
  {
    title: "资金动向",
    items: pick("/superinvestors", "/congress-trades", "/options-activity"),
  },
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

export function DesktopSidebar() {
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
  const chat = pathname === "/chat";
  const onOpinions = isActive(pathname, OPINIONS.href);
  const onSettings = isActive(pathname, "/settings");

  const groups = (
    <View style={{ gap: 24 }}>
      {GROUPS.map((group) => (
        <View key={group.title} style={{ gap: 2 }}>
          <View
            style={{ height: 24, justifyContent: "center", paddingLeft: 8 }}
          >
            <Copy size={11} bold muted>
              {group.title}
            </Copy>
          </View>
          {group.items.map((item) =>
            item === OPINIONS ? (
              <View key={item.href} style={{ gap: 2 }}>
                {/* The parent marks its section; the source row carries the fill. */}
                <Row
                  item={item}
                  active={false}
                  strong={onOpinions}
                  onPress={() => go(pathname, item.href)}
                />
                <View
                  style={{
                    marginLeft: 20,
                    marginTop: 2,
                    paddingLeft: 12,
                    borderLeftWidth: 1,
                    borderLeftColor: t.border,
                    gap: 2,
                  }}
                >
                  {OPINION_SOURCES.map(([key, label]) => (
                    <SubRow
                      key={key}
                      platform={key}
                      label={label}
                      active={onOpinions && source === key}
                      onPress={() =>
                        router.navigate({
                          pathname: "/opinions",
                          params: { source: key },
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
        width: SIDEBAR_WIDTH,
        borderRightWidth: 1,
        borderRightColor: t.border,
        backgroundColor: t.background,
      }}
    >
      {/* Fixed top: wordmark, the AI chat call to action and Search. */}
      <View
        style={{
          paddingTop: insets.top + 8,
          paddingHorizontal: 12,
          paddingBottom: 12,
          gap: 12,
          borderBottomWidth: 1,
          borderBottomColor: t.border,
        }}
      >
        <View style={{ paddingVertical: 8, paddingHorizontal: 4 }}>
          <Image
            source={t.dark ? WORDMARK.dark : WORDMARK.light}
            accessibilityLabel="Kolvex"
            style={{ height: 18, width: 18 * WORDMARK.aspect }}
            resizeMode="contain"
          />
        </View>
        <View style={{ gap: 2 }}>
          <Cta
            label={CHAT.label}
            icon={CHAT.icon}
            onPress={() => go(pathname, CHAT.href)}
          />
          <Row
            item={SEARCH}
            active={isActive(pathname, SEARCH.href)}
            onPress={() => go(pathname, SEARCH.href)}
          />
        </View>
      </View>
      <View style={{ flex: 1 }}>
        {chat && user ? (
          <ChatHistoryList
            user={user}
            topPadding={16}
            bottomPadding={72}
            header={
              <View style={{ gap: 16, paddingBottom: 8 }}>
                {groups}
                <View
                  style={{
                    height: 1,
                    marginHorizontal: 8,
                    backgroundColor: t.border,
                  }}
                />
                <View style={{ paddingHorizontal: 8 }}>
                  <Copy size={11} bold muted>
                    历史对话
                  </Copy>
                </View>
              </View>
            }
            onOpen={(id) => router.push(`/chat/${encodeURIComponent(id)}`)}
          />
        ) : (
          <ScrollView
            contentContainerStyle={{
              paddingHorizontal: 12,
              paddingVertical: 16,
            }}
          >
            {groups}
          </ScrollView>
        )}
        {chat && (
          <View style={{ position: "absolute", left: 16, bottom: 12 }}>
            <ChatGlassButton
              icon="new"
              label={text("新建对话")}
              showLabel
              onPress={() =>
                // A new `fresh` key remounts the chat page with an empty composer.
                router.navigate({
                  pathname: "/chat",
                  params: { fresh: String(Date.now()) },
                })
              }
            />
          </View>
        )}
      </View>
      {/* Fixed bottom: the account card, which is also the way into Settings. */}
      <View
        style={{
          gap: 2,
          paddingHorizontal: 12,
          paddingTop: 12,
          paddingBottom: Math.max(12, insets.bottom),
          borderTopWidth: 1,
          borderTopColor: t.border,
        }}
      >
        {me?.is_admin && (
          <Row
            item={ADMIN}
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
              paddingHorizontal: 8,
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
  onPress,
}: {
  label: string;
  icon: Item["icon"];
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
        paddingHorizontal: 12,
        marginBottom: 6,
        borderRadius: 10,
        backgroundColor: t.thumb,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <SymbolView name={icon} size={18} tintColor={t.onThumb} />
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
    </Pressable>
  );
}

function Row({
  item,
  active,
  strong = false,
  onPress,
}: {
  item: Item;
  active: boolean;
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
        paddingHorizontal: 8,
        borderRadius: 18,
        backgroundColor: active ? t.tint : pressed ? t.wash : "transparent",
      })}
    >
      <SymbolView
        name={item.icon}
        size={16}
        tintColor={on ? t.text : t.secondary}
      />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Copy size={14} bold={on} lines={1} color={on ? t.text : t.secondary}>
          {item.label}
        </Copy>
      </View>
    </Pressable>
  );
}

/** A KOL opinions source, with its platform mark like the Web's sub-menu. */
function SubRow({
  platform,
  label,
  active,
  onPress,
}: {
  platform: (typeof OPINION_SOURCES)[number][0];
  label: string;
  active: boolean;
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
        paddingHorizontal: 8,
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
      <Copy size={13} bold={active} lines={1} color={color}>
        {label}
      </Copy>
    </Pressable>
  );
}
