import { useCallback, useEffect, useMemo, useState } from "react";
import { Tabs } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";
import {
  AccessibilityInfo,
  Animated,
  BackHandler,
  PanResponder,
  Platform,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { AppDrawer, AppDrawerContext } from "../../components/AppDrawer";
import { Dock } from "../../components/Dock";
import { GlassTabBar, tabBarSpace } from "../../components/GlassTabBar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TabBarSpace } from "../../components/UI";
import { profile } from "../../lib/contentApi";
import { useText } from "../../lib/i18n";
import { useResource } from "../../lib/useResource";
import { useAuth } from "../../state/Auth";
import { useTheme } from "../../lib/theme";
import { TabBarVisibility } from "../../state/TabBarVisibility";
import { usePreferences } from "../../state/Preferences";
import { useDesktop } from "../../lib/layout";

export const unstable_settings = { anchor: "index" };
export default function TabsLayout() {
  const [hidden, setHidden] = useState(false);
  return (
    <TabBarVisibility.Provider value={setHidden}>
      <TabNavigator hidden={hidden} />
    </TabBarVisibility.Provider>
  );
}

/** Width of the strip along the left edge that a swipe opens the drawer from. */
const EDGE = 16;
/**
 * The sliding page's corner while the drawer is open. On iPhone it follows the display's
 * own corner, as ChatGPT's does, so the page reads as the screen sliding aside.
 */
const PANEL_RADIUS = Platform.OS === "ios" ? 55 : 28;

function useReduceMotion() {
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (active) setReduceMotion(enabled);
    });
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduceMotion,
    );
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  return reduceMotion;
}

function TabNavigator({ hidden }: { hidden: boolean }) {
  const t = useTheme();
  const text = useText();
  const { theme } = usePreferences();
  const user = useAuth().session?.user.id;
  const account = useResource(`dock-profile:${user}`, (signal) =>
    user ? profile(user, signal) : Promise.resolve(null),
  );

  // The side drawer: opened by a page's ≡ button or a swipe in from the left edge. The
  // tabs slide right to show it, as the chat page used to for its history alone.
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuMounted, setMenuMounted] = useState(false);
  const { width } = useWindowDimensions();
  // Wide windows navigate from the desktop sidebar: no tab bar, ≡ drawer or edge swipe.
  const desktop = useDesktop();
  const insets = useSafeAreaInsets();
  const drawerWidth = Math.min(width * 0.8, 360);
  const [progress] = useState(() => new Animated.Value(0));
  const reduceMotion = useReduceMotion();
  const animateTo = useCallback(
    (open: boolean) => {
      setMenuOpen(open);
      if (open) setMenuMounted(true);
      const toValue = open ? 1 : 0;
      const useNativeDriver = Platform.OS !== "web";
      const animation = reduceMotion
        ? Animated.timing(progress, { toValue, duration: 0, useNativeDriver })
        : Animated.spring(progress, {
            toValue,
            stiffness: 145,
            damping: 20,
            mass: 1,
            useNativeDriver,
          });
      animation.start(({ finished }) => {
        if (finished && !open) setMenuMounted(false);
      });
    },
    [progress, reduceMotion],
  );
  const openMenu = useCallback(() => animateTo(true), [animateTo]);
  const closeMenu = useCallback(() => animateTo(false), [animateTo]);

  useEffect(() => {
    if (!menuOpen) return;
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        closeMenu();
        return true;
      },
    );
    return () => subscription.remove();
  }, [menuOpen, closeMenu]);

  const clamp = (value: number) => Math.min(1, Math.max(0, value));
  // A swipe in from the left edge drags the page open under the finger.
  const edgeSwipe = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          g.dx > 8 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderGrant: () => {
          progress.stopAnimation();
          setMenuMounted(true);
        },
        onPanResponderMove: (_, g) =>
          progress.setValue(clamp(g.dx / drawerWidth)),
        onPanResponderRelease: (_, g) =>
          animateTo(g.dx > drawerWidth * 0.35 || g.vx > 0.5),
        onPanResponderTerminate: () => animateTo(false),
      }),
    [animateTo, drawerWidth, progress],
  );
  // On the slid-aside page: a tap closes the drawer, a swipe left drags it shut.
  const pageSwipe = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderGrant: () => progress.stopAnimation(),
        onPanResponderMove: (_, g) =>
          progress.setValue(clamp(1 + Math.min(0, g.dx) / drawerWidth)),
        onPanResponderRelease: (_, g) => {
          const tap = Math.abs(g.dx) < 6 && Math.abs(g.dy) < 6;
          animateTo(!(tap || g.dx < -drawerWidth * 0.35 || g.vx < -0.5));
        },
        onPanResponderTerminate: () => animateTo(true),
      }),
    [animateTo, drawerWidth, progress],
  );

  const tabs =
    Platform.OS === "ios" ? (
      // The system bar stays hidden: `GlassTabBar` draws the compact bar instead.
      <NativeTabs
        hidden
        tintColor={t.text}
        unstable_nativeProps={{
          colorScheme:
            theme === "SYSTEM" ? "inherit" : t.dark ? "dark" : "light",
        }}
      >
        <NativeTabs.Trigger name="chat" accessibilityLabel={text("对话")}>
          <NativeTabs.Trigger.Icon
            renderingMode="template"
            src={{
              default: require("../../../assets/tab-icons/chat.png"),
              selected: require("../../../assets/tab-icons/chat-selected.png"),
            }}
          />
          <NativeTabs.Trigger.Label hidden />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="index" accessibilityLabel={text("行情")}>
          <NativeTabs.Trigger.Icon
            renderingMode="template"
            src={require("../../../assets/tab-icons/markets.png")}
          />
          <NativeTabs.Trigger.Label hidden />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="opinions" accessibilityLabel={text("观点")}>
          <NativeTabs.Trigger.Icon
            renderingMode="template"
            src={{
              default: require("../../../assets/tab-icons/opinions.png"),
              selected: require("../../../assets/tab-icons/opinions-selected.png"),
            }}
          />
          <NativeTabs.Trigger.Label hidden />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger
          name="search"
          role="search"
          accessibilityLabel={text("探索")}
        >
          <NativeTabs.Trigger.Icon
            renderingMode="template"
            src={require("../../../assets/tab-icons/search.png")}
          />
          <NativeTabs.Trigger.Label hidden />
        </NativeTabs.Trigger>
      </NativeTabs>
    ) : (
      <Tabs
        tabBar={(props) =>
          hidden || menuOpen || desktop ? null : <Dock {...props} />
        }
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: t.background },
        }}
      >
        <Tabs.Screen name="chat" />
        <Tabs.Screen name="index" />
        <Tabs.Screen name="opinions" />
        <Tabs.Screen name="search" />
      </Tabs>
    );

  return (
    <AppDrawerContext.Provider value={desktop ? null : openMenu}>
      <View style={{ flex: 1, backgroundColor: t.background }}>
        {menuMounted && (
          <AppDrawer
            width={drawerWidth}
            visible={menuOpen}
            progress={progress}
            onClose={closeMenu}
            isAdmin={!!account.data?.is_admin}
            user={user}
          />
        )}
        <Animated.View
          style={{
            flex: 1,
            overflow: "hidden",
            borderRadius: menuMounted ? PANEL_RADIUS : 0,
            borderCurve: "continuous",
            backgroundColor: t.background,
            transform: [
              {
                translateX: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, drawerWidth],
                }),
              },
            ],
          }}
        >
          <View
            style={{ flex: 1 }}
            accessibilityElementsHidden={menuOpen}
            importantForAccessibility={
              menuOpen ? "no-hide-descendants" : "auto"
            }
          >
            <TabBarSpace.Provider
              value={
                Platform.OS === "ios" && !desktop
                  ? tabBarSpace(insets.bottom)
                  : 0
              }
            >
              {tabs}
            </TabBarSpace.Provider>
            {Platform.OS === "ios" && !hidden && !menuOpen && !desktop && (
              <GlassTabBar />
            )}
          </View>
          {menuMounted && (
            <Animated.View
              {...pageSwipe.panHandlers}
              pointerEvents={menuOpen ? "auto" : "none"}
              accessible
              accessibilityRole="button"
              accessibilityLabel={text("关闭")}
              onAccessibilityTap={closeMenu}
              style={[
                StyleSheet.absoluteFill,
                { opacity: progress, backgroundColor: t.washStrong },
              ]}
            />
          )}
          {/* Stays mounted through the drag it starts. Android keeps its system back
              swipe on the left edge. */}
          {!menuOpen && !desktop && Platform.OS === "ios" && (
            <View
              {...edgeSwipe.panHandlers}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={{
                position: "absolute",
                top: 0,
                bottom: 0,
                left: 0,
                width: EDGE,
              }}
            />
          )}
        </Animated.View>
      </View>
    </AppDrawerContext.Provider>
  );
}
