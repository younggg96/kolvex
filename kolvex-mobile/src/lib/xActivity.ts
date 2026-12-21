// The Web's X rail badges (components/x/XCreatorSummaries.tsx): posts per creator since the
// viewer's local start of yesterday, as on 动态, and the creators who posted, newest post first.
import { apiRequest } from "./http";
import { startOfYesterday } from "./personUpdates";

export type XActivity = { counts: Record<string, number>; order: string[] };

export async function loadXActivity(
  signal: AbortSignal,
  now = Date.now(),
): Promise<XActivity> {
  const since = new Date(startOfYesterday(now)).toISOString();
  const data = await apiRequest<{
    counts?: Record<string, number>;
    order?: string[];
  }>(`/x-content/activity?since=${encodeURIComponent(since)}`, { signal });
  if (!data.counts || typeof data.counts !== "object")
    throw new Error("Invalid X activity response");
  return { counts: data.counts, order: data.order ?? [] };
}

/** As on 动态: creators who posted since yesterday come first, newest post first. */
export function orderByActivity<T>(
  entries: readonly (readonly [string, T])[],
  order: readonly string[],
): (readonly [string, T])[] {
  const known = new Map(entries);
  const recent = order.filter((username) => known.has(username));
  return [
    ...recent.map((username) => [username, known.get(username) as T] as const),
    ...entries.filter(([username]) => !recent.includes(username)),
  ];
}

/** The Web's AvatarRail badge text. */
export const badgeText = (count: number) =>
  count > 99 ? "99+" : String(count);
