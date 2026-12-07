import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { AppState } from "react-native";

/**
 * The Web's useVisiblePolling: refresh every `interval` while the screen is focused and the
 * app is in the foreground, and once on returning to the foreground. Unlike
 * useMarketPolling it does not slow down outside US market hours, for sources that trade
 * around the clock (CME futures, Polymarket).
 */
export function useVisiblePolling(
  refresh: () => void,
  interval: number,
  enabled = true,
) {
  useFocusEffect(
    useCallback(() => {
      if (!enabled) return;
      const timer = setInterval(() => {
        if (AppState.currentState === "active") refresh();
      }, interval);
      const subscription = AppState.addEventListener("change", (state) => {
        if (state === "active") refresh();
      });
      return () => {
        clearInterval(timer);
        subscription.remove();
      };
    }, [refresh, interval, enabled]),
  );
}
