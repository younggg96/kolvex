// The app menu's pages, shared by the phone drawer (components/AppDrawer.tsx) and the
// desktop sidebar (components/DesktopSidebar.tsx). Kept free of components, so either can
// import it without an import cycle.
import type { SymbolViewProps } from "expo-symbols";
import { portfolioEnabled } from "./productFeatures";

export type Item = {
  href: string;
  label: string;
  icon: SymbolViewProps["name"];
};

// The Web's dock menu order; Log out lives in Settings. Each page is pushed over the tabs.
export const ITEMS: Item[] = [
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
    href: "/trade-os",
    label: "Trade OS",
    icon: {
      ios: "checkmark.shield",
      android: "verified_user",
      web: "verified_user",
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
export const ADMIN: Item = {
  href: "/admin",
  label: "管理员",
  icon: {
    ios: "checkmark.shield",
    android: "verified_user",
    web: "verified_user",
  },
};

/** The KOL opinion sources: the opinions tab's switcher, and its sub-items in the sidebar. */
export const OPINION_SOURCES = [
  ["youtube", "YouTube"],
  ["reddit", "Reddit"],
  ["x", "X"],
  ["xhs", "小红书"],
] as const;
