import { useState } from "react";
import { useText } from "../lib/i18n";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Platform, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { PreferencesProvider } from "../state/Preferences";
import { MarketPaletteSync } from "../state/ThemePalette";
import { AuthProvider, useAuth } from "../state/Auth";
import { WatchlistProvider } from "../state/Watchlist";
import { useTheme } from "../lib/theme";
import {
  DesktopSidebarWidth,
  SIDEBAR_ICON_WIDTH,
  SIDEBAR_WIDTH,
  useChartFillsWindow,
  useDesktop,
} from "../lib/layout";
import { DesktopSidebar } from "../components/DesktopSidebar";
export const unstable_settings = { anchor: "(tabs)" };

// Web keeps its phone-width column; iPhone, iPad and Mac fill the window.
const CONTENT_MAX_WIDTH = Platform.OS === "web" ? 480 : undefined;

function AppContent() {
  const { session, ready } = useAuth();
  const t = useTheme();
  const text = useText();
  const desktop = useDesktop();
  const [collapsed, setCollapsed] = useState(false);
  const chartFillsWindow = useChartFillsWindow();
  const sidebarWidth =
    !session || chartFillsWindow
      ? 0
      : collapsed
        ? SIDEBAR_ICON_WIDTH
        : SIDEBAR_WIDTH;
  // Hold the navigator until the stored session is read, so a signed-in launch
  // never flashes sign-in or loses the route a deep link asked for.
  if (!ready)
    return <View style={{ flex: 1, backgroundColor: t.background }} />;
  return (
    <DesktopSidebarWidth.Provider value={sidebarWidth}>
      <WatchlistProvider key={session?.user.id ?? "guest"}>
        <MarketPaletteSync />
        <StatusBar style={t.dark ? "light" : "dark"} />
        {/* The Web preview's centred column leaves page background, not bare edges, around it. */}
        <View
          style={{
            flex: 1,
            flexDirection: desktop ? "row" : "column",
            backgroundColor: t.background,
          }}
        >
          {/* Wide windows: the Web's desktop sidebar beside the pages, once signed in. */}
          {desktop && session && !chartFillsWindow && (
            <DesktopSidebar
              collapsed={collapsed}
              onToggle={() => setCollapsed((current) => !current)}
            />
          )}
          <View
            style={{
              flex: 1,
              width: desktop ? undefined : "100%",
              maxWidth: CONTENT_MAX_WIDTH,
              alignSelf: desktop ? "stretch" : "center",
            }}
          >
            <Stack
              screenOptions={{
                // Pushed pages draw the stock page's pinned glass Back (`BackHeader`) instead of
                // the native bar: one back style, and the dark backdrop runs to the top with no
                // seam. Chat and the signed-out auth pages keep the native bar below.
                headerShown: false,
                headerTintColor: t.text,
                headerStyle: { backgroundColor: t.background },
                headerUserInterfaceStyle: t.dark ? "dark" : "light",
                // iOS 26 draws this bar as Liquid Glass; pages keep drawing their own large
                // titles, so the bar shows only the native Back control.
                headerTransparent: false,
                headerShadowVisible: false,
                headerBackButtonDisplayMode: "minimal",
                // Each page draws its own large title; the bar keeps only Back.
                // `title` stays set per screen for VoiceOver and the app switcher.
                headerTitle: "",
                contentStyle: { backgroundColor: t.background },
              }}
            >
              <Stack.Protected guard={!session}>
                <Stack.Screen name="sign-in" options={{ headerShown: false }} />
              </Stack.Protected>
              <Stack.Protected guard={!!session}>
                <Stack.Screen
                  name="technical/[symbol]"
                  // iOS 26 pops on a horizontal swipe anywhere, which would take over chart panning.
                  options={{
                    title: text("技术图表"),
                    gestureEnabled: false,
                    // Full-screen chart with its own close button, like the Web.
                    headerShown: false,
                  }}
                />
                <Stack.Screen
                  name="markets"
                  options={{ title: text("市场全景") }}
                />
                <Stack.Screen
                  name="calendar"
                  options={{ title: text("市场日历") }}
                />
                <Stack.Screen
                  name="preferences"
                  options={{ title: text("显示与模型设置") }}
                />
                <Stack.Screen
                  name="research-task/[id]"
                  options={{ title: text("研究任务") }}
                />
                <Stack.Screen
                  name="heatmap/index"
                  options={{ title: text("市场热力图") }}
                />
                <Stack.Screen
                  name="heatmap/[industry]"
                  options={{ title: text("市场热力图") }}
                />
                <Stack.Screen
                  name="creators"
                  options={{ title: text("创作者与视频") }}
                />
                <Stack.Screen
                  name="creator/[platform]/[id]"
                  options={{ title: text("创作者资料") }}
                />
                <Stack.Screen
                  name="updates"
                  options={{ title: text("观点动态") }}
                />
                <Stack.Screen
                  name="macro"
                  options={{ title: text("宏观指标") }}
                />
                <Stack.Screen
                  name="opinion-review"
                  options={{ title: text("观点发布后的股价") }}
                />
                <Stack.Screen
                  name="opinion-topics"
                  options={{ title: text("话题热度") }}
                />
                <Stack.Screen
                  name="community"
                  options={{ title: text("持仓社区") }}
                />
                <Stack.Screen
                  name="community-member/[userId]"
                  options={{ title: text("社区") }}
                />
                <Stack.Screen
                  name="+not-found"
                  options={{ title: text("页面未找到") }}
                />
                <Stack.Screen
                  name="superinvestor/[manager]"
                  options={{ title: text("13F 持仓") }}
                />
                <Stack.Screen
                  name="account"
                  options={{ title: text("账户") }}
                />
                <Stack.Screen
                  name="report/[id]"
                  options={{ title: text("研究报告") }}
                />
                <Stack.Screen
                  name="portfolio"
                  options={{ title: text("投资组合") }}
                />

                <Stack.Screen
                  name="chat/[id]"
                  options={{
                    title: "Ask Kolvex",
                    headerShown: true,
                    ...(Platform.OS === "ios" && {
                      headerTransparent: true,
                      headerStyle: { backgroundColor: "transparent" },
                    }),
                  }}
                />
                <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                <Stack.Screen name="(more)" options={{ headerShown: false }} />
                <Stack.Screen
                  name="stock/[symbol]"
                  options={{ title: text("股票详情") }}
                />
              </Stack.Protected>
              <Stack.Screen
                name="auth/callback"
                options={{ title: text("账户验证"), headerShown: true }}
              />
              <Stack.Screen
                name="auth/recovery"
                options={{ title: text("账户恢复"), headerShown: true }}
              />
            </Stack>
          </View>
        </View>
      </WatchlistProvider>
    </DesktopSidebarWidth.Provider>
  );
}

export default function Layout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <PreferenceScope />
      </AuthProvider>
    </SafeAreaProvider>
  );
}

function PreferenceScope() {
  const { session } = useAuth();
  return (
    <PreferencesProvider
      key={session?.user.id || "guest"}
      user={session?.user.id}
    >
      <AppContent />
    </PreferencesProvider>
  );
}
