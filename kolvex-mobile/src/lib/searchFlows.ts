import type {
  InstitutionManager,
  InstitutionManagerProfile,
} from "./freeResearch";
import type { ActivityRun, ActivityTicker } from "./optionsActivity";
import type { PersonUpdate } from "./personUpdates";
import type { CongressTrade } from "./congressApi";
import profiles from "./investorProfiles.json";
export const INVESTOR_PROFILES: Record<string, InstitutionManagerProfile> =
  profiles;
export const FLOW_LIMIT = 5;
export function optionsTickersByPremium(
  run: ActivityRun | undefined,
): ActivityTicker[] {
  return [...(run?.payload.tickers ?? [])].sort(
    (a, b) => Math.abs(b.net_premium) - Math.abs(a.net_premium),
  );
}

/** Every name a manager is known by: firm, Chinese firm name and the investor behind it. */
export function managerNames(manager: InstitutionManager): string[] {
  const profile = manager.profile ?? INVESTOR_PROFILES[manager.id];
  return [
    manager.name,
    manager.id,
    profile?.zhName,
    profile?.person.en,
    profile?.person.zh,
  ].filter((name): name is string => Boolean(name));
}

export function matchesPersonUpdate(item: PersonUpdate, query: string) {
  return (
    [item.person, item.person_cn, item.title].some((text) =>
      text?.toLowerCase().includes(query),
    ) ||
    item.tickers.some((ticker) => ticker.toLowerCase() === query) ||
    item.tags.some((tag) => tag.toLowerCase() === query)
  );
}

export function flowPicks(
  query: string,
  stocks: readonly { ticker: string }[],
  managers: InstitutionManager[],
  run: ActivityRun | null | undefined,
  updates: PersonUpdate[],
) {
  const linked = new Set(stocks.slice(0, 3).map((s) => s.ticker.toUpperCase()));
  const tickers = optionsTickersByPremium(run ?? undefined);
  if (!query)
    return {
      managers: managers.slice(0, 8),
      tickers: tickers.slice(0, 6),
      updates: updates.slice(0, 6),
    };
  return {
    managers: managers
      .filter((m) =>
        managerNames(m).some((n) => n.toLowerCase().includes(query)),
      )
      .slice(0, FLOW_LIMIT),
    tickers: tickers
      .filter(
        (t) =>
          t.symbol.toLowerCase().startsWith(query) ||
          linked.has(t.symbol.toUpperCase()),
      )
      .slice(0, FLOW_LIMIT),
    updates: updates
      .filter(
        (u) =>
          matchesPersonUpdate(u, query) ||
          u.tickers.some((t) => linked.has(t.toUpperCase())),
      )
      .slice(0, FLOW_LIMIT),
  };
}
export function memberPicks(trades: CongressTrade[], query: string) {
  const seen = new Set<string>();
  return [...trades]
    .sort((a, b) => b.filed_date.localeCompare(a.filed_date))
    .filter((t) => {
      if (seen.has(t.member_name)) return false;
      seen.add(t.member_name);
      return true;
    })
    .slice(0, FLOW_LIMIT)
    .map((trade) => ({
      trade,
      href:
        trade.ticker && !trade.member_name.toLowerCase().includes(query)
          ? "/congress-trades?ticker=" + encodeURIComponent(trade.ticker)
          : "/congress-trades?member=" + encodeURIComponent(trade.member_name),
    }));
}
