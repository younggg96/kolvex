// Website URLs and Kolvex links resolve to the native screen for the same content.
import { heatmapPeriod } from "./marketHeatmap";
import { portfolioEnabled } from "./productFeatures";
const encoded = encodeURIComponent;
const SYMBOL = /^[A-Za-z0-9^][A-Za-z0-9.^=\-]{0,19}$/;
export function nativePathFor(input: string): string {
  let url: URL;
  try {
    url = new URL(input, "https://kolvex.app");
  } catch {
    return "/";
  }
  if (url.protocol === "kolvex:") {
    // kolvex://stock/AAPL parses "stock" as the host.
    url = new URL(
      `/${url.host}${url.pathname}${url.search}`.replace(/\/+$/, "") || "/",
      "https://kolvex.app",
    );
  }
  let parts: string[];
  try {
    parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    return "/";
  }
  const [a, b, c, d] = parts;
  const query = url.searchParams;
  const stock = (symbol: string) => {
    if (!SYMBOL.test(symbol)) return "/";
    const tab = query.get("tab");
    const peers = query.get("peers");
    const report = query.get("earningsReport");
    const rest = [
      tab ? `tab=${encoded(tab)}` : "",
      tab === "earnings" && report && /^\d{4}-\d{2}-\d{2}$/.test(report)
        ? `earningsReport=${report}`
        : "",
      peers ? `peers=${encoded(peers)}` : "",
    ]
      .filter(Boolean)
      .join("&");
    return `/stock/${encoded(symbol.toUpperCase())}${rest ? `?${rest}` : ""}`;
  };
  if (!a) return "/";
  if (a === "auth") {
    if (b === "callback") return `/auth/callback${url.search}${url.hash}`;
    if (b === "reset-password" || b === "recovery")
      return `/auth/recovery${url.search}${url.hash}`;
    return "/account";
  }
  if (a === "share" && b === "creators" && c)
    return `/creator/youtube/${encoded(c)}`;
  if (a === "creators") return "/creators";
  if (a === "stocks") return b ? stock(b) : "/markets";
  if (a === "research") return b ? `/report/${encoded(b)}` : "/research";
  if (a !== "dashboard") {
    // Paths already in the native scheme.
    if (a === "stock" && b) return stock(b);
    return url.pathname + url.search;
  }
  switch (b) {
    case undefined: {
      if (query.get("tab") === "cta") return "/?tab=cta";
      if (query.get("tab") !== "heatmap") return "/";
      const industry = query.get("industry");
      const period = heatmapPeriod(query.get("period"));
      const path =
        industry && /^[a-z0-9-]+$/.test(industry)
          ? `/heatmap/${industry}`
          : "/heatmap";
      return period === "1d" ? path : `${path}?period=${period}`;
    }
    case "market":
      return c ? stock(c) : "/";
    case "research":
      if (c === "deep-research") return "/research";
      return c ? stock(c) : "/opinions";
    case "chart": {
      const symbol = query.get("symbol")?.trim().toUpperCase();
      return symbol && SYMBOL.test(symbol)
        ? `/chart?symbol=${encoded(symbol)}`
        : "/chart";
    }
    case "trade-os": {
      const view = c === "plans" ? "trades" : c;
      if (
        !view ||
        !["trades", "strategies", "settings", "journal", "analytics"].includes(
          view,
        )
      )
        return "/trade-os";
      query.set("view", view);
      return `/trade-os?${query.toString()}`;
    }
    case "market-risk":
      return "/market-risk";
    case "cta":
      return "/?tab=cta";
    case "search":
      return `/search${url.search}`;
    case "person-updates":
      return `/person-updates${url.search}`;
    case "watchlist":
      return `/watchlist${url.search}`;
    case "news":
      return "/news";
    case "journal":
      return "/updates";
    case "settings":
      return "/preferences";
    case "admin":
      return "/admin";
    case "paper-trading":
      return `/paper-trading${url.search}`;
    case "options-activity":
      return `/options-activity${url.search}`;
    case "workspaces":
      return c ? `/workspace/${encoded(c)}` : "/workspaces";
    case "congress-trades":
      return `/congress-trades${url.search}`;
    case "superinvestors":
      return c ? `/superinvestor/${encoded(c)}` : "/superinvestors";
    case "briefs":
      return c ? `/brief/${encoded(c)}` : "/briefs";
    case "chat":
      return c ? `/chat/${encoded(c)}` : "/chat";
    case "ai-research":
      // The report management page is gone; every view opens AI research.
      return "/research";
    case "trading-analysis":
      if (c === "explore") return d ? `/report/${encoded(d)}` : "/research";
      return c ? `/research-task/${encoded(c)}` : "/research";
    case "youtube-opinions": {
      const creator = query.get("creator");
      if (creator) return `/creator/youtube/${encoded(creator)}`;
      if (c === "topics") {
        const window = query.get("window");
        return window === "1d" || window === "30d"
          ? `/opinion-topics?window=${window}`
          : "/opinion-topics";
      }
      return c === "stocks" || query.get("tab") === "creators"
        ? "/creators"
        : "/opinions";
    }
    case "x-opinions":
      return c === "sentiment"
        ? "/opinions?source=x&view=sentiment"
        : "/opinions?source=x";
    case "reddit-opinions":
      return "/opinions?source=reddit";
    case "xhs-sentiment":
      return "/opinions?source=xhs";
    case "community":
      return portfolioEnabled
        ? c
          ? `/community-member/${encoded(c)}`
          : "/community"
        : "/";
    case "portfolio":
      return portfolioEnabled ? "/portfolio" : "/";
    default:
      return "/";
  }
}
