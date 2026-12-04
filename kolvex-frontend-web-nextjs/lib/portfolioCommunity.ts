import { invalidateClientCache } from "./clientCache";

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
  average_cost?: number | null;
}

interface CommunityMemberBase {
  user_id: string;
  display_name: string | null;
  avatar_url: string | null;
  visible: CommunityVisibility;
  last_synced_at: string | null;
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
  popular_symbols: { symbol: string; holders: number }[];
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

/** Settings to prefill the join form: the saved ones, else proportions only. */
export function communitySettingsFrom(saved: CommunityMembership["settings"]): CommunitySettings {
  const settings = {} as CommunitySettings;
  for (const key of COMMUNITY_SETTING_KEYS) {
    const value = saved?.[key];
    settings[key] =
      typeof value === "boolean"
        ? value
        : key === "show_position_weight" ||
          key === "show_pnl_percent" ||
          key === "show_positions_count";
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

/** "Call 250 · 2027-01-15" for options; null for stocks and funds. */
export function optionDetail(
  holding: Pick<
    CommunityHolding,
    "position_type" | "option_type" | "strike_price" | "expiration_date"
  >,
  zh: boolean,
): string | null {
  if (holding.position_type !== "option") return null;
  const type = String(holding.option_type || "").toUpperCase();
  const side = type.startsWith("C")
    ? zh
      ? "看涨"
      : "Call"
    : type.startsWith("P")
      ? zh
        ? "看跌"
        : "Put"
      : zh
        ? "期权"
        : "Option";
  const parts = [side];
  if (holding.strike_price != null) parts.push(`$${holding.strike_price}`);
  if (holding.expiration_date) parts.push(String(holding.expiration_date).slice(0, 10));
  return parts.join(" · ");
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
