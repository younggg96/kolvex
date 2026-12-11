import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useMemo, useState } from "react";
import { stockFacts } from "./contentApi";
import { CORE_STOCKS, STOCK_SECTORS } from "./marketDiscovery";

// Ported from the Web's hooks/useStockSectors.ts: the Watchlist groups its rows by sector.

export type SectorKey =
  | (typeof CORE_STOCKS)[number]["sector"]
  | "materials"
  | "real_estate"
  | "crypto"
  | "other";

const EXTRA_SECTORS: Record<string, { en: string; zh: string }> = {
  crypto: { en: "Crypto", zh: "加密资产" },
  materials: { en: "Materials", zh: "原材料" },
  real_estate: { en: "Real estate", zh: "房地产" },
};

/** Bilingual label for a grouping key; unknown keys (ETFs, funds) read as "Other stocks". */
export function sectorLabel(key: string): { en: string; zh: string } {
  return (
    STOCK_SECTORS.find((sector) => sector.key === key) ??
    EXTRA_SECTORS[key] ?? { en: "Other stocks", zh: "其他股票" }
  );
}

/** Group symbols by sector, keeping the input order; unresolved symbols go under "pending". */
export function groupBySector(
  symbols: readonly string[],
  sectors: Record<string, SectorKey>,
) {
  const groups = new Map<string, string[]>();
  for (const symbol of symbols) {
    const sector = sectors[symbol] ?? "pending";
    groups.set(sector, [...(groups.get(sector) ?? []), symbol]);
  }
  return [...groups];
}

const STORAGE_KEY = "kolvex:stock-sectors:v1";
const TTL = 30 * 24 * 60 * 60 * 1000;
const core = new Map<string, SectorKey>(
  CORE_STOCKS.map((stock) => [stock.symbol, stock.sector]),
);

/** Yahoo Finance sector names → our grouping keys. */
const YAHOO_SECTORS: Record<string, SectorKey> = {
  technology: "technology",
  "communication services": "communication",
  "consumer cyclical": "consumer",
  "consumer defensive": "consumer",
  "financial services": "financials",
  healthcare: "healthcare",
  energy: "energy",
  industrials: "industrials",
  utilities: "utilities",
  "basic materials": "materials",
  "real estate": "real_estate",
};

type Stored = Record<string, { sector: SectorKey; at: number }>;
async function readStored(): Promise<Stored> {
  try {
    return JSON.parse(
      (await AsyncStorage.getItem(STORAGE_KEY)) ?? "{}",
    ) as Stored;
  } catch {
    return {};
  }
}

const inflight = new Map<string, Promise<SectorKey | undefined>>();
function fetchSector(
  symbol: string,
  signal: AbortSignal,
): Promise<SectorKey | undefined> {
  let pending = inflight.get(symbol);
  if (!pending) {
    pending = stockFacts(symbol, signal)
      .then((data) => {
        const name = data.sector?.trim().toLowerCase();
        // A missing sector (ETFs, funds) is a real answer, not a failure.
        return (name && YAHOO_SECTORS[name]) || "other";
      })
      .catch(() => undefined)
      .finally(() => inflight.delete(symbol));
    inflight.set(symbol, pending);
  }
  return pending;
}

function known(symbol: string, stored: Stored): SectorKey | undefined {
  if (symbol.endsWith("-USD")) return "crypto";
  const fixed = core.get(symbol);
  if (fixed) return fixed;
  const entry = stored[symbol];
  return entry && Date.now() - entry.at < TTL ? entry.sector : undefined;
}

/** Resolve each symbol's sector: core list first, then a long-lived device cache, then the company profile. */
export function useStockSectors(symbols: readonly string[], enabled = true) {
  const key = enabled ? symbols.join(",") : "";
  const [sectors, setSectors] = useState<Record<string, SectorKey>>({});

  useEffect(() => {
    const list = key ? key.split(",") : [];
    if (!list.length) return;
    const controller = new AbortController();
    void (async () => {
      const stored = await readStored();
      const initial: Record<string, SectorKey> = {};
      const missing: string[] = [];
      for (const symbol of list) {
        const sector = known(symbol, stored);
        if (sector) initial[symbol] = sector;
        else missing.push(symbol);
      }
      if (controller.signal.aborted) return;
      setSectors(initial);
      // A few at a time, so the quotes on the same page are not starved.
      for (let start = 0; start < missing.length; start += 6) {
        if (controller.signal.aborted) return;
        const results = await Promise.all(
          missing
            .slice(start, start + 6)
            .map(
              async (symbol) =>
                [symbol, await fetchSector(symbol, controller.signal)] as const,
            ),
        );
        const resolved = results.filter(
          (entry): entry is readonly [string, SectorKey] =>
            entry[1] !== undefined,
        );
        if (!resolved.length || controller.signal.aborted) continue;
        const latest = await readStored();
        for (const [symbol, sector] of resolved)
          latest[symbol] = { sector, at: Date.now() };
        await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(latest)).catch(
          () => undefined,
        );
        setSectors((previous) => ({
          ...previous,
          ...Object.fromEntries(resolved),
        }));
      }
    })();
    return () => controller.abort();
  }, [key]);

  return useMemo(() => ({ sectors }), [sectors]);
}
