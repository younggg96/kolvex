import { invalidateClientCache } from "./clientCache";
import type { PortfolioPosition } from "./supabase/database.types";

/** Holdings other users chose to list in the community. Amounts are null when the owner keeps them private. */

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

const API_PREFIX = "/api/portfolio";
export const COMMUNITY_CACHE_PREFIX = `${API_PREFIX}/community`;

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_PREFIX}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init.headers },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw Object.assign(new Error(body.error || `Request failed: ${response.status}`), {
      status: response.status,
    });
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}

export function getCommunityOverview(signal?: AbortSignal) {
  return request<CommunityOverview>("/community", { signal });
}

export function getCommunityMember(userId: string, signal?: AbortSignal) {
  return request<CommunityMember>(`/community/members/${encodeURIComponent(userId)}`, { signal });
}

export function getCommunityMembership(signal?: AbortSignal) {
  return request<CommunityMembership>("/community/membership", { signal });
}

export async function setCommunityMembership(
  listed: boolean,
  settings?: Partial<CommunitySettings>,
): Promise<CommunityMembership> {
  const result = await request<CommunityMembership>("/community/membership", {
    method: "PUT",
    body: JSON.stringify({ listed, ...(settings ? { settings } : {}) }),
  });
  // Joining also turns on the public link, which the Portfolio page shows.
  invalidateClientCache(API_PREFIX);
  return result;
}

/** Settings to prefill the join form: the saved ones, else proportions only (comments on). */
export function communitySettingsFrom(saved: CommunityMembership["settings"]): CommunitySettings {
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
  holding: Pick<CommunityHolding, "symbol" | "position_type" | "underlying_symbol">,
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
  if (!date || Number.isNaN(date.getTime())) return zh ? "尚未同步" : "Not synced yet";
  const text = date.toLocaleDateString(zh ? "zh-CN" : "en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  if (member.auto_sync === false) {
    return zh ? `手动导入于 ${text} · 不自动更新` : `Imported ${text} · not auto-updated`;
  }
  if (member.auto_sync)
    return zh ? `同步于 ${text} · 每日自动更新` : `Synced ${text} · updates daily`;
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
    pnl_per_share: option ? visible.position_cost && visible.shares : visible.position_cost,
    return: visible.return_percent,
    weight: visible.weight,
  };
}

const HIDDEN = "***";

/** A community holding in the shape the Portfolio tables take; private fields read "***", missing ones stay empty. */
export function communityPosition(
  holding: CommunityHolding,
  member: Pick<CommunityMemberBase, "visible" | "last_synced_at">,
): PortfolioPosition {
  const { visible } = member;
  const or = <T>(shared: boolean, value: T | null | undefined) =>
    (shared ? (value ?? undefined) : HIDDEN) as never;
  return {
    id: `${holding.symbol}-${holding.position_type}`,
    account_id: "",
    position_type: holding.position_type === "option" ? "option" : "equity",
    symbol: holding.symbol,
    security_name: holding.security_name ?? undefined,
    underlying_symbol: holding.underlying_symbol ?? undefined,
    option_type: (holding.option_type?.toLowerCase() as "call" | "put" | undefined) ?? undefined,
    strike_price: holding.strike_price ?? undefined,
    expiration_date: holding.expiration_date ?? undefined,
    units: or(visible.shares, holding.units),
    price: holding.price ?? undefined,
    average_purchase_price: or(visible.position_cost, holding.average_purchase_price),
    market_value: or(visible.position_value, holding.market_value),
    open_pnl: or(visible.position_pnl, holding.open_pnl),
    weight_percent: or(visible.weight, holding.weight_percent),
    return_percent: holding.return_percent ?? null,
    is_short: holding.is_short ?? null,
    price_source: holding.price_source ?? null,
    price_as_of: holding.price_as_of ?? null,
    price_session: holding.price_session ?? null,
    created_at: "",
    updated_at: member.last_synced_at ?? "",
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
  `/community/members/${encodeURIComponent(ownerId)}/comments`;

export function getCommunityComments(ownerId: string, before?: string, signal?: AbortSignal) {
  const query = before ? `?before=${encodeURIComponent(before)}` : "";
  return request<CommunityCommentsPage>(`${commentsPath(ownerId)}${query}`, { signal });
}

export function postCommunityComment(ownerId: string, body: string, parentId?: string) {
  return request<CommunityComment>(commentsPath(ownerId), {
    method: "POST",
    body: JSON.stringify({ body, ...(parentId ? { parent_id: parentId } : {}) }),
  });
}

export function deleteCommunityComment(commentId: string) {
  return request<void>(`/community/comments/${encodeURIComponent(commentId)}`, {
    method: "DELETE",
  });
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
export function removeComment(comments: CommunityComment[], id: string): CommunityComment[] {
  return comments.flatMap((comment) => {
    if (comment.id === id) {
      return comment.replies.length > 0
        ? [{ ...comment, deleted: true, body: null, can_delete: false }]
        : [];
    }
    const replies = comment.replies.filter((reply) => reply.id !== id);
    if (replies.length === comment.replies.length) return [comment];
    return comment.deleted && replies.length === 0 ? [] : [{ ...comment, replies }];
  });
}

/** The text to send, or null when it is empty or too long. */
export function commentText(draft: string): string | null {
  const text = draft.trim();
  return text && text.length <= COMMENT_MAX_LENGTH ? text : null;
}

/** A comment seen outside its page: in Settings or the admin console. */
export interface ManagedComment {
  id: string;
  parent_id: string | null;
  owner: CommunityCommentAuthor;
  author: CommunityCommentAuthor;
  /** Admins still get the text of a deleted comment; members never do. */
  body: string | null;
  deleted: boolean;
  deleted_at: string | null;
  created_at: string;
  is_mine: boolean;
  can_delete: boolean;
  can_restore: boolean;
}

export interface ManagedCommentsPage {
  comments: ManagedComment[];
  next_cursor: string | null;
}

export type MyCommentsScope = "received" | "posted";
export type AdminCommentStatus = "active" | "deleted" | "all";

function withQuery(path: string, params: Record<string, string | undefined>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}

export function getMyComments(scope: MyCommentsScope, before?: string, signal?: AbortSignal) {
  return request<ManagedCommentsPage>(withQuery("/community/comments/mine", { scope, before }), {
    signal,
  });
}

export function getAdminComments(
  options: { status: AdminCommentStatus; q?: string; before?: string },
  signal?: AbortSignal,
) {
  return request<ManagedCommentsPage>(
    withQuery("/community/admin/comments", {
      status: options.status,
      q: options.q?.trim() || undefined,
      before: options.before,
    }),
    { signal },
  );
}

export function restoreCommunityComment(commentId: string) {
  return request<void>(`/community/admin/comments/${encodeURIComponent(commentId)}/restore`, {
    method: "POST",
  });
}

/** Link to the member page a comment sits on. */
export function commentPageHref(comment: Pick<ManagedComment, "owner">) {
  return `/dashboard/community/${encodeURIComponent(comment.owner.user_id)}`;
}
