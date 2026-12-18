function source() {
  const tag = new URLSearchParams(location.search).get("utm_source")?.toLowerCase();
  if (tag && ["google", "bing", "reddit", "x", "youtube", "xiaohongshu", "share"].includes(tag))
    return tag;
  if (!document.referrer) return "direct";
  const host = new URL(document.referrer).hostname;
  if (host === location.hostname) return "direct";
  if (/(^|\.)google\./.test(host)) return "google";
  if (["t.co", "twitter.com"].includes(host)) return "x";
  return (
    ["bing", "x", "reddit", "youtube", "xiaohongshu"].find(
      (s) => host === s + ".com" || host.endsWith("." + s + ".com"),
    ) ?? "other"
  );
}
export function recordGrowth(event: "view" | "signup" | "download" | "share") {
  try {
    if (
      navigator.doNotTrack === "1" ||
      (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl
    )
      return;
    let page = location.pathname.replace(/^\/en\//, "/").replace(/\/page\/\d+$/, "");
    if (page.startsWith("/social/xiaohongshu/")) page = "/social/xiaohongshu";
    if (event === "signup") page = sessionStorage.getItem("kv-entry") ?? "/auth";
    const publicPage =
      /^\/(daily(\/[0-9-]{10})?|research(\/(performance|[a-f0-9-]{36}))?|stocks(\/[A-Z0-9.^=-]{1,20})?|compare(\/[A-Z]+-vs-[A-Z]+)?|valuation|social(\/trends|\/xiaohongshu)?|congress|tracker|creators(\/rankings)?|earnings(\/[A-Z]{1,5}([.-][AB])?)?)?$/;
    if (!publicPage.test(page) && !(page === "/auth" && event === "signup")) return;
    const key = "kv-reader";
    const last = Number(localStorage.getItem("kv-reader-last"));
    const visitor =
      (Date.now() - last < 65 * 86400000 && localStorage.getItem(key)) || crypto.randomUUID();
    localStorage.setItem("kv-reader-last", String(Date.now()));
    localStorage.setItem(key, visitor);
    if (!sessionStorage.getItem("kv-entry")) sessionStorage.setItem("kv-entry", page);
    const channel = sessionStorage.getItem("kv-channel") ?? source();
    sessionStorage.setItem("kv-channel", channel);
    void fetch("/api/growth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visitor, channel, page, event }),
      credentials: "omit",
      referrerPolicy: "no-referrer",
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* Browsers can disable storage. */
  }
}
