// Copied from kolvex-frontend-web-nextjs/lib/contentShare.ts; tests/web-source-parity.test.ts keeps it in step.
/** Share links for any piece of content: types, URLs and the text recipients receive. */

export type ShareKind =
  | "chat"
  | "opinion"
  | "x_post"
  | "person_update"
  | "options_candidate"
  | "research"
  | "brief";

export interface ShareTarget {
  kind: ShareKind;
  sourceId: string;
  /** Chat only: the passage the reader selected. The server checks it is part of the answer. */
  excerpt?: string;
}

export interface ShareAuthor {
  name: string;
  name_en?: string | null;
  handle?: string | null;
  avatar_url?: string | null;
  profile_avatar_url?: string | null;
  url?: string | null;
  path?: string | null;
}

export interface ShareSource {
  platform: "youtube" | "x" | "web" | "kolvex";
  url?: string | null;
  path?: string | null;
}

export interface ShareCard {
  v: number;
  title: string;
  summary: string;
  tickers: string[];
  published_at?: string | null;
  author?: ShareAuthor | null;
  source?: ShareSource | null;
  data: Record<string, unknown>;
}

export interface ContentShare {
  id: string;
  kind: ShareKind;
  visibility: "public" | "signed_in";
  locale: "zh" | "en";
  card: ShareCard;
  created_at: string;
  locked: boolean;
}

export interface ShareListItem {
  id: string;
  kind: ShareKind;
  visibility: "public" | "signed_in";
  created_at: string;
  title: string;
  summary: string;
  tickers: string[];
}

export const SHARE_ORIGIN = "https://kolvex.app";
export const SHARE_POSTER_SIZE = { width: 1080, height: 1350 };
export const SHARE_PREVIEW_SIZE = { width: 1200, height: 630 };
/** Same limit as the backend's MAX_EXCERPT. */
export const MAX_SELECTION_CHARS = 4000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Only saved messages (database ids) can be shared; streaming drafts cannot. */
export function isSavedMessageId(id?: string): id is string {
  return Boolean(id && UUID.test(id));
}
const SHARE_ID = /^[A-Za-z0-9]{10}$/;

export function isShareId(value: string): boolean {
  return SHARE_ID.test(value);
}

export function sharePath(id: string): string {
  return `/share/${encodeURIComponent(id)}`;
}

export function shareUrl(id: string, origin: string = SHARE_ORIGIN): string {
  return origin.replace(/\/+$/, "") + sharePath(id);
}

export const SHARE_KIND_LABELS: Record<ShareKind, [en: string, zh: string]> = {
  chat: ["Kolvex AI answer", "Kolvex AI 回答"],
  opinion: ["Creator opinion", "博主观点"],
  x_post: ["X post", "X 博主动态"],
  person_update: ["Key-person update", "人物动态"],
  options_candidate: ["Options activity", "期权异动"],
  research: ["AI research", "AI 研究"],
  brief: ["Daily brief", "日报"],
};

const SENTIMENT: Record<string, [string, string]> = {
  bullish: ["Bullish", "看多"],
  bearish: ["Bearish", "看空"],
  neutral: ["Neutral", "中性"],
  mixed: ["Mixed", "分歧"],
};

const str = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

/** A ```chart block as its title and values; malformed JSON has nothing readable to keep. */
function chartText(json: string): string {
  try {
    const { title, unit, items } = JSON.parse(json);
    const rows = items
      .filter(
        (item: any) =>
          item?.label && item.value != null && Number.isFinite(+item.value),
      )
      .map((item: any) => `${item.label} · ${item.value}${unit || ""}`);
    return [title, ...rows].filter(Boolean).join("\n");
  } catch {
    return "";
  }
}

/** Markdown reduced to readable plain text for chat apps that do not render it. */
export function markdownToText(markdown: string): string {
  return markdown
    .replace(
      /^[ \t]*```chart[^\n]*\n([\s\S]*?)```[ \t]*$/gm,
      (_, json: string) => chartText(json),
    )
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^[ \t]*\|?[ \t:|-]+\|[ \t:|-]*(\n|$)/gm, "")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s{0,3}>\s?/gm, "")
    .replace(/(\*\*|__|`)/g, "")
    .replace(/^[ \t]*\|(.*)\|[ \t]*$/gm, (_, row: string) =>
      row
        .split("|")
        .map((cell) => cell.trim())
        .join(" · "),
    )
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function clip(text: string, limit: number): string {
  const chars = Array.from(text);
  return chars.length <= limit
    ? text
    : chars
        .slice(0, limit - 1)
        .join("")
        .trimEnd() + "…";
}

function hasAuthorPrefix(title: string, author: string): boolean {
  return Boolean(
    author &&
    (title.startsWith(`${author}：`) || title.startsWith(`${author}:`)),
  );
}

/** One line naming what is shared, used as the post title and link-preview headline. */
export function shareHeadline(
  share: Pick<ContentShare, "kind" | "card">,
  zh: boolean,
): string {
  const { card, kind } = share;
  const pick = (pair: [string, string]) => (zh ? pair[1] : pair[0]);
  const data = card.data || {};
  const author = card.author?.name || "";
  const ticker = card.tickers[0] || "";
  switch (kind) {
    case "chat":
      return card.title
        ? `${pick(SHARE_KIND_LABELS.chat)}：${clip(card.title, 60)}`
        : pick(SHARE_KIND_LABELS.chat);
    case "opinion": {
      const sentiment = SENTIMENT[str(data.sentiment)];
      return [author, ticker, sentiment && pick(sentiment)]
        .filter(Boolean)
        .join(" · ");
    }
    case "x_post":
      return [author, card.author?.handle && `@${card.author.handle}`]
        .filter(Boolean)
        .join(" ");
    case "person_update":
      if (hasAuthorPrefix(card.title, author)) return card.title;
      return [author, card.title].filter(Boolean).join("：");
    case "options_candidate":
      // The server-built title names the contract and survives the signed-out teaser.
      return [pick(SHARE_KIND_LABELS.options_candidate), card.title || ticker]
        .filter(Boolean)
        .join(" · ");
    case "research":
      return `${ticker} · ${pick(SHARE_KIND_LABELS.research)}`;
    case "brief":
      return card.title || pick(SHARE_KIND_LABELS.brief);
  }
}

/** The main text of the share, in the source's own words. */
export function shareBody(
  share: Pick<ContentShare, "kind" | "card">,
  zh: boolean,
): string {
  const { card, kind } = share;
  const data = card.data || {};
  switch (kind) {
    case "chat": {
      const question = str(data.question);
      const answer = markdownToText(str(data.answer));
      return [question && (zh ? `问：${question}` : `Q: ${question}`), answer]
        .filter(Boolean)
        .join("\n\n");
    }
    case "opinion":
      return str(data.summary) || str(data.thesis);
    case "x_post": {
      const summary = (data.ai_summary as Record<string, string> | null)?.[
        zh ? "zh" : "en"
      ];
      return [
        str(data.text),
        summary && (zh ? `AI 摘要：${summary}` : `AI summary: ${summary}`),
      ]
        .filter(Boolean)
        .join("\n\n");
    }
    case "person_update":
      return str(data.summary);
    case "options_candidate":
      return str(zh ? data.thesis_zh : data.thesis_en);
    case "research":
      return markdownToText(str(data.plan));
    case "brief":
      return [str(data.subtitle), markdownToText(str(data.body))]
        .filter(Boolean)
        .join("\n\n");
  }
}

function requiresSignIn(share: ContentShare): boolean {
  return share.locked || share.visibility === "signed_in";
}

/** Public excerpt shared by the dialog, social composers and link previews. */
export function shareSummary(share: ContentShare, zh: boolean): string {
  if (requiresSignIn(share)) {
    return zh
      ? "登录 Kolvex 查看详情"
      : "Sign in to Kolvex to read the details";
  }
  return clip(
    markdownToText(share.card.summary || shareBody(share, zh)).replace(
      /\s+/g,
      " ",
    ),
    150,
  );
}

/** The public image always uses the anonymous snapshot, including any access restrictions. */
export function sharePosterContent(share: ContentShare, routeId = share.id) {
  const zh = share.locale !== "en";
  const { card, kind, locked } = share;
  const author = zh
    ? card.author?.name
    : card.author?.name_en || card.author?.name;
  const originalAuthor = card.author?.name || "";
  const personTitle = hasAuthorPrefix(card.title, originalAuthor)
    ? card.title.slice(originalAuthor.length + 1).trimStart()
    : card.title;
  const title =
    kind === "person_update" && personTitle
      ? personTitle
      : shareHeadline(share, zh);
  const body =
    kind === "chat"
      ? markdownToText(str(card.data.answer)).replace(/^\s*[-*+]\s+/gm, "")
      : shareBody(share, zh);

  return {
    kind: SHARE_KIND_LABELS[kind][zh ? 1 : 0],
    title: clip(title.replace(/\s+/g, " ").trim(), 128),
    author: kind === "person_update" && author ? clip(author, 36) : "",
    body: locked
      ? shareSummary(share, zh)
      : clip(body.replace(/\s+/g, " ").trim(), 340),
    tickers: card.tickers.slice(0, 4),
    url: shareUrl(routeId).replace(/^https:\/\//, ""),
  };
}

export function shareSourceUrl(
  card: ShareCard,
  origin: string = SHARE_ORIGIN,
): string {
  if (card.source?.url) return card.source.url;
  if (card.source?.path) return origin.replace(/\/+$/, "") + card.source.path;
  return "";
}

/** Text for pasting into WeChat, Xiaohongshu, Telegram… Long bodies are clipped, except a
 * daily brief, which is shared as the whole issue. */
export function shareText(
  share: ContentShare,
  zh: boolean,
  url: string,
): string {
  if (requiresSignIn(share)) {
    return [shareHeadline(share, zh), shareSummary(share, zh), url].join(
      "\n\n",
    );
  }
  const source = shareSourceUrl(share.card);
  return [
    shareHeadline(share, zh),
    share.kind === "brief"
      ? shareBody(share, zh)
      : clip(shareBody(share, zh) || shareSummary(share, zh), 900),
    source && `${zh ? "原始来源" : "Source"}：${source}`,
    `${zh ? "在 Kolvex 查看" : "View on Kolvex"}：${url}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Leave room for X's shortened URL even when every character has double weight. */
export function shareComposerText(share: ContentShare, zh: boolean): string {
  const title = clip(shareHeadline(share, zh), 100);
  const summary = shareSummary(share, zh);
  return [title, clip(summary, 127 - Array.from(title).length - 2)]
    .filter(Boolean)
    .join("\n\n");
}

/** Composer links; publishing stays an explicit action in the other app. */
export function shareSocialLinks(
  url: string,
  share: ContentShare,
  zh: boolean,
) {
  const title = shareHeadline(share, zh);
  const text = [title, shareSummary(share, zh)].filter(Boolean).join("\n\n");
  const shortText = shareComposerText(share, zh);
  return [
    {
      id: "x",
      name: "X",
      href: `https://twitter.com/intent/tweet?${new URLSearchParams({ url, text: shortText })}`,
    },
    {
      id: "weibo",
      name: "微博",
      nameEn: "Weibo",
      href: `https://service.weibo.com/share/share.php?${new URLSearchParams({ url, title: shortText })}`,
    },
    {
      id: "telegram",
      name: "Telegram",
      href: `https://t.me/share/url?${new URLSearchParams({ url, text })}`,
    },
    {
      id: "whatsapp",
      name: "WhatsApp",
      href: `https://api.whatsapp.com/send?${new URLSearchParams({ text: `${text}\n${url}` })}`,
    },
    {
      id: "facebook",
      name: "Facebook",
      href: `https://www.facebook.com/sharer/sharer.php?${new URLSearchParams({ u: url })}`,
    },
  ] as const;
}

export function shareEmailLink(headline: string, text: string): string {
  return `mailto:?subject=${encodeURIComponent(headline)}&body=${encodeURIComponent(text)}`;
}
