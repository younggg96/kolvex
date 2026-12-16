// The device's colour palette choice and the Web's MarketPaletteSync
// (components/theme/MarketPaletteSync.tsx). Kept on this device only, as the Web keeps it
// in the browser; nothing is sent to the account.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { quote } from "../lib/api";
import { usRegularSessionOpen } from "../lib/pollingSchedule";
import {
  DEFAULT_PALETTE_SETTINGS,
  MARKET_PALETTE_INDEX,
  marketPalette,
  parsePaletteSettings,
  type MarketPalette,
  type PaletteMode,
  type PaletteSettings,
  type ThemePalette,
} from "../lib/themePalettes";

const KEY = "kolvex:themePalette";
const listeners = new Set<() => void>();
let state: PaletteSettings = DEFAULT_PALETTE_SETTINGS;
let loading = false;
// A choice made before the saved one is read wins over it.
let touched = false;

function emit(next: PaletteSettings) {
  state = next;
  listeners.forEach((listener) => listener());
}
function save(next: PaletteSettings) {
  touched = true;
  emit(next);
  // A blocked store still applies the change until the app closes.
  AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!loading) {
    loading = true;
    AsyncStorage.getItem(KEY).then(
      (raw) => {
        if (!touched && raw) emit(parsePaletteSettings(raw));
      },
      () => {},
    );
  }
  return () => {
    listeners.delete(listener);
  };
}
export function usePaletteSettings() {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );
}
export function choosePalette(mode: PaletteMode, id: ThemePalette) {
  save({ ...state, chosen: { ...state.chosen, [mode]: id } });
}
export function setFollowMarket(on: boolean) {
  save({ ...state, followMarket: on, market: null });
}
function paintMarket(market: MarketPalette | null) {
  if (state.followMarket && state.market !== market) save({ ...state, market });
}

const CHECK_MS = 60_000;
const FETCH_MS = 5 * 60_000;
/** A reading older than this is not trusted to colour the app. */
const STALE_MS = 15 * 60_000;

/**
 * While "follow the market" is on, colours the app by the S&P 500's move today: green when
 * up or flat, red when down, mono outside the regular session. With no fresh quote it falls
 * back to the user's own palette instead of guessing.
 */
export function MarketPaletteSync() {
  const { followMarket } = usePaletteSettings();
  useEffect(() => {
    if (!followMarket) return;
    const controller = new AbortController();
    let lastFetch = 0;
    let lastReading: { change: number; at: number } | null = null;
    let running = false;
    const tick = async () => {
      if (running) return;
      if (!usRegularSessionOpen()) {
        paintMarket("mono");
        return;
      }
      const now = Date.now();
      if (now - lastFetch >= FETCH_MS) {
        running = true;
        lastFetch = now;
        const change = await quote(
          MARKET_PALETTE_INDEX,
          controller.signal,
        ).then(
          (result) => result.change_percent,
          () => null,
        );
        running = false;
        if (controller.signal.aborted) return;
        if (typeof change === "number" && Number.isFinite(change))
          lastReading = { change, at: Date.now() };
      }
      paintMarket(
        lastReading && Date.now() - lastReading.at < STALE_MS
          ? marketPalette(true, lastReading.change)
          : null,
      );
    };
    void tick();
    const timer = setInterval(() => {
      if (AppState.currentState !== "background") void tick();
    }, CHECK_MS);
    const active = AppState.addEventListener("change", (next) => {
      if (next === "active") void tick();
    });
    return () => {
      controller.abort();
      clearInterval(timer);
      active.remove();
    };
  }, [followMarket]);
  return null;
}
