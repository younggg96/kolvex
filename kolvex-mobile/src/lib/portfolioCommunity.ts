// The holdings community (docs/community-holdings.md). Types and every pure function are
// verbatim copies of the Web's lib/portfolioCommunity.ts (checked by
// tests/web-source-parity.test.ts); the requests call FastAPI directly and need a session.
// `communityPosition` is left out: it maps to the Web's portfolio table rows, which the App
// does not have.
import { apiRequest } from "./http";

export interface CommunityVisibility {
  weight: boolean;
  return_percent: boolean;
  positions_count: boolean;
  total_value: boolean;
  total_pnl: boolean;
  shares: boolean;
  position_value: boolean;
  position_pnl: boolean;
  position_cost: boolean;
}

export interface CommunityHolding {
  symbol: string;
  security_name?: string | null;
  position_type: string;
  underlying_symbol?: string | null;
  option_type?: string | null;
  strike_price?: number | null;
  expiration_date?: string | null;
  weight_percent: number | null;
  return_percent?: number | null;
  units?: number | null;
  market_value?: number | null;
  open_pnl?: number | null;
  /** Latest quote (or the broker price from the last sync); market data, so always shared. */
  price?: number | null;
  price_source?: "market" | "broker" | null;
  price_as_of?: string | null;
  price_session?: "regular" | "pre" | "post" | null;
  /** Average cost per share (per underlying share for options); null unless shared. */
  average_purchase_price?: number | null;
  /** Net short (sold) position. Only the side, not the size, so it is always shared. */
  is_short?: boolean | null;
}

interface CommunityMemberBase {
  user_id: string;
  display_name: string | null;
  avatar_url: string | null;
  visible: CommunityVisibility;
  /** Whether the owner lets other members comment on their holdings. */
  allow_comments?: boolean;
  last_synced_at: string | null;
  /** A connected Plaid link (re-synced every day); false when only manual imports are listed. */
  auto_sync?: boolean;
  positions_count: number | null;
  return_percent: number | null;
  total_value: number | null;
  total_pnl: number | null;
  is_self: boolean;
}

export interface CommunityMemberSummary extends CommunityMemberBase {
  top_holdings: CommunityHolding[];
}

export interface CommunityMember extends CommunityMemberBase {
  holdings: CommunityHolding[];
}

export interface CommunityOverview {
  members: CommunityMemberSummary[];
  members_count: number;
}

/** The owner-side switches, mirroring the backend privacy keys. */
export const COMMUNITY_SETTING_KEYS = [
  "show_position_weight",
  "show_pnl_percent",
  "show_positions_count",
  "show_total_value",
  "show_total_pnl",
  "show_shares",
  "show_position_value",
  "show_position_pnl",
  "show_position_cost",
  "allow_comments",
] as const;
export type CommunitySettingKey = (typeof COMMUNITY_SETTING_KEYS)[number];
export type CommunitySettings = Record<CommunitySettingKey, boolean>;

/** Amount fields: sharing one of these reveals the size of the account. */
export const COMMUNITY_AMOUNT_KEYS: readonly CommunitySettingKey[] = [
  "show_total_value",
  "show_total_pnl",
  "show_shares",
  "show_position_value",
  "show_position_pnl",
  "show_position_cost",
];

export interface CommunityMembership {
  is_connected: boolean;
  is_public: boolean;
  listed: boolean;
  settings: (Partial<CommunitySettings> & Record<string, unknown>) | null;
}

const auth = (user: string, signal?: AbortSignal) => ({
  signal,
  authenticated: true,
  expectedUser: user,
});

export function getCommunityOverview(user: string, signal?: AbortSignal) {
  return apiRequest<CommunityOverview>(
    "/portfolio/community",
    auth(user, signal),
  );
}

export function getCommunityMember(
  user: string,
  userId: string,
  signal?: AbortSignal,
) {
  return apiRequest<CommunityMember>(
    `/portfolio/community/members/${encodeURIComponent(userId)}`,
    auth(user, signal),
  );
}

export function getCommunityMembership(user: string, signal?: AbortSignal) {
  return apiRequest<CommunityMembership>(
    "/portfolio/community/membership",
    auth(user, signal),
  );
}

export function setCommunityMembership(
  user: string,
  listed: boolean,
  settings?: Partial<CommunitySettings>,
) {
  return apiRequest<CommunityMembership>("/portfolio/community/membership", {
    ...auth(user),
    method: "PUT",
    body: { listed, ...(settings ? { settings } : {}) },
  });
}

/** Settings to prefill the join form: the saved ones, else proportions only (comments on). */
export function communitySettingsFrom(
  saved: CommunityMembership["settings"],
): CommunitySettings {
  const settings = {} as CommunitySettings;
  for (const key of COMMUNITY_SETTING_KEYS) {
    const value = saved?.[key];
    settings[key] =
      typeof value === "boolean"
        ? value
        : key === "show_position_weight" ||
          key === "show_pnl_percent" ||
          key === "show_positions_count" ||
          key === "allow_comments";
  }
  return settings;
}

export function sharesAmounts(settings: CommunitySettings): boolean {
  return COMMUNITY_AMOUNT_KEYS.some((key) => settings[key]);
}

/** The ticker to show and link: an option is shown under its underlying stock. */
export function holdingTicker(
  holding: Pick<
    CommunityHolding,
    "symbol" | "position_type" | "underlying_symbol"
  >,
) {
  return holding.position_type === "option" && holding.underlying_symbol
    ? holding.underlying_symbol
    : holding.symbol;
}

/** A name to show for a member who has no username or full name. */
export function memberName(
  member: Pick<CommunityMemberBase, "display_name" | "user_id">,
  zh: boolean,
) {
  if (member.display_name) return member.display_name;
  const tag = member.user_id.replace(/-/g, "").slice(0, 4).toUpperCase();
  return zh ? `Kolvex 用户 ${tag}` : `Kolvex user ${tag}`;
}

/** "Synced Dec 21, 2026 · updates daily", or when only a manual import is listed, "Imported …". */
export function memberSyncLabel(
  member: Pick<CommunityMemberBase, "last_synced_at" | "auto_sync">,
  zh: boolean,
) {
  const date = member.last_synced_at ? new Date(member.last_synced_at) : null;
  if (!date || Number.isNaN(date.getTime()))
    return zh ? "尚未同步" : "Not synced yet";
  const text = date.toLocaleDateString(zh ? "zh-CN" : "en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  if (member.auto_sync === false) {
    return zh
      ? `手动导入于 ${text} · 不自动更新`
      : `Imported ${text} · not auto-updated`;
  }
  if (member.auto_sync)
    return zh
      ? `同步于 ${text} · 每日自动更新`
      : `Synced ${text} · updates daily`;
  return zh ? `同步于 ${text}` : `Synced ${text}`;
}

/** Table columns a member's privacy settings allow; private fields get no column at all. */
export interface CommunityColumns {
  chart: boolean;
  price: boolean;
  cost: boolean;
  units: boolean;
  value: boolean;
  pnl: boolean;
  pnl_per_share: boolean;
  return: boolean;
  weight: boolean;
}

export function communityColumns(
  visible: CommunityVisibility,
  kind: "equity" | "option",
): CommunityColumns {
  const option = kind === "option";
  return {
    chart: true,
    price: true,
    cost: visible.position_cost,
    units: visible.shares,
    value: visible.position_value,
    // The option table works P&L out from price, cost and contracts, so it needs all three.
    pnl: option
      ? visible.position_pnl && visible.position_cost && visible.shares
      : visible.position_pnl,
    // Price minus cost: shown only when the cost is shared (it could be worked out from it).
    pnl_per_share: option
      ? visible.position_cost && visible.shares
      : visible.position_cost,
    return: visible.return_percent,
    weight: visible.weight,
  };
}

export const COMMENT_MAX_LENGTH = 500;

export interface CommunityCommentAuthor {
  user_id: string;
  display_name: string | null;
  avatar_url: string | null;
}

export interface CommunityComment {
  id: string;
  parent_id: string | null;
  author: CommunityCommentAuthor;
  /** null once deleted; a deleted comment shows only while it still has replies. */
  body: string | null;
  deleted: boolean;
  created_at: string;
  is_mine: boolean;
  can_delete: boolean;
  replies: CommunityComment[];
}

export interface CommunityCommentsPage {
  comments: CommunityComment[];
  next_cursor: string | null;
  total: number;
  allow_comments: boolean;
}

const commentsPath = (ownerId: string) =>
  `/portfolio/community/members/${encodeURIComponent(ownerId)}/comments`;

export function getCommunityComments(
  user: string,
  ownerId: string,
  before?: string,
  signal?: AbortSignal,
) {
  const query = before ? `?before=${encodeURIComponent(before)}` : "";
  return apiRequest<CommunityCommentsPage>(
    `${commentsPath(ownerId)}${query}`,
    auth(user, signal),
  );
}

export function postCommunityComment(
  user: string,
  ownerId: string,
  body: string,
  parentId?: string,
) {
  return apiRequest<CommunityComment>(commentsPath(ownerId), {
    ...auth(user),
    method: "POST",
    body: { body, ...(parentId ? { parent_id: parentId } : {}) },
  });
}

export function deleteCommunityComment(user: string, commentId: string) {
  return apiRequest<void>(
    `/portfolio/community/comments/${encodeURIComponent(commentId)}`,
    {
      ...auth(user),
      method: "DELETE",
    },
  );
}

/** A comment shown outside its page: in Settings, with whose page it is on. */
export interface ManagedComment {
  id: string;
  parent_id: string | null;
  owner: CommunityCommentAuthor;
  author: CommunityCommentAuthor;
  body: string | null;
  deleted: boolean;
  created_at: string;
  can_delete: boolean;
}

export interface ManagedCommentsPage {
  comments: ManagedComment[];
  next_cursor: string | null;
}

export type MyCommentsScope = "received" | "posted";

export function getMyComments(
  user: string,
  scope: MyCommentsScope,
  before?: string,
  signal?: AbortSignal,
) {
  const cursor = before ? `&before=${encodeURIComponent(before)}` : "";
  return apiRequest<ManagedCommentsPage>(
    `/portfolio/community/comments/mine?scope=${scope}${cursor}`,
    auth(user, signal),
  );
}

/** Append a later page, skipping comments already shown (new ones shift the pages). */
export function mergeCommentPages(
  shown: CommunityComment[],
  next: CommunityComment[],
): CommunityComment[] {
  const seen = new Set(shown.map((comment) => comment.id));
  return [...shown, ...next.filter((comment) => !seen.has(comment.id))];
}

/** Mark a comment deleted; a top-level one with no replies left disappears. */
export function removeComment(
  comments: CommunityComment[],
  id: string,
): CommunityComment[] {
  return comments.flatMap((comment) => {
    if (comment.id === id) {
      return comment.replies.length > 0
        ? [{ ...comment, deleted: true, body: null, can_delete: false }]
        : [];
    }
    const replies = comment.replies.filter((reply) => reply.id !== id);
    if (replies.length === comment.replies.length) return [comment];
    return comment.deleted && replies.length === 0
      ? []
      : [{ ...comment, replies }];
  });
}

/** The text to send, or null when it is empty or too long. */
export function commentText(draft: string): string | null {
  const text = draft.trim();
  return text && text.length <= COMMENT_MAX_LENGTH ? text : null;
}
