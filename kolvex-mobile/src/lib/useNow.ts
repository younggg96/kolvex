import { useSyncExternalStore } from "react";
import { AppState } from "react-native";

const MINUTE = 60_000;
const listeners = new Set<() => void>();
let now = Date.now();
let stop: (() => void) | undefined;

function read() {
  if (Date.now() - now >= MINUTE) now = Date.now();
  return now;
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!stop) {
    const tick = () => listeners.forEach((notify) => notify());
    const timer = setInterval(tick, MINUTE);
    const active = AppState.addEventListener("change", (state) => {
      if (state === "active") tick();
    });
    stop = () => {
      clearInterval(timer);
      active.remove();
    };
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size) return;
    stop?.();
    stop = undefined;
  };
}

/**
 * The current time in ms, at most a minute old. React Compiler keeps a rendered value until
 * its inputs change, so `Date.now()` during render freezes "3 分钟前", "今天" or a staleness
 * cutoff; read the clock here and pass it in instead.
 */
export function useNow() {
  return useSyncExternalStore(subscribe, read, read);
}
