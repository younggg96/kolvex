// Wide windows (the Mac app, a large iPad in landscape) get the Web's desktop shell: a
// persistent sidebar in place of the tab bar and the ≡ drawer. Narrow windows keep the
// phone layout, so shrinking the Mac window falls back to it, as the Web does.
import { createContext, useContext } from "react";
import { Platform, useWindowDimensions } from "react-native";

/** The Mac app (Mac Catalyst). React Native reads it at launch; it never changes. */
export const isMac =
  Platform.OS === "ios" &&
  Boolean((Platform as { isMacCatalyst?: boolean }).isMacCatalyst);

/**
 * Pull to refresh. The Mac app runs in the Mac idiom, where UIKit throws as soon as a
 * UIRefreshControl is attached to a list (the app crashed on its first signed-in page),
 * so lists there take no refresh control.
 */
export const canPullToRefresh = !isMac;

/**
 * The Web's desktop sidebar starts at Tailwind's `lg` (1024px). The Mac app's default
 * window opens about 1020pt wide, so the app switches a little earlier. iPhones never
 * reach it; iPads do in landscape (and the 13-inch in portrait).
 */
export const DESKTOP_MIN_WIDTH = 960;
export const SIDEBAR_WIDTH = 248;
export const SIDEBAR_ICON_WIDTH = 56;
export const DesktopSidebarWidth = createContext(SIDEBAR_WIDTH);

/** The Expo Web preview keeps its phone column; the real Web app is the Next.js site. */
export function isDesktopWidth(width: number) {
  return Platform.OS !== "web" && width >= DESKTOP_MIN_WIDTH;
}

export function useDesktop() {
  return isDesktopWidth(useWindowDimensions().width);
}

/**
 * The page area's size: the window less the desktop sidebar. Pages size charts and
 * controls from this instead of the window, so they fit beside the sidebar.
 */
export function useContentDimensions() {
  const window = useWindowDimensions();
  const sidebarWidth = useContext(DesktopSidebarWidth);
  return isDesktopWidth(window.width)
    ? { ...window, width: window.width - sidebarWidth }
    : window;
}

/** The desktop page frame's side padding (the Web's `md:px-8`). */
export const DESKTOP_PAGE_PADDING = 32;
/** The Web's right rail (`xl:grid-cols-[minmax(0,1fr)_320px]`) and the gap beside it. */
export const RAIL_WIDTH = 320;
export const RAIL_GAP = 32;

/**
 * Whether the page has room for the Web's right rail. The Web adds it at `xl` (1280px
 * of window, 1024 beside its sidebar), so the page area must be as wide.
 */
export function useRail() {
  const desktop = useDesktop();
  const { width } = useContentDimensions();
  return desktop && width >= 1024;
}
