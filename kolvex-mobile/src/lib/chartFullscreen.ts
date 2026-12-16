// 看盘 in full screen: the sidebar leaves and, on a Mac, the window takes the display.
import { Dimensions } from "react-native";
import { desktop } from "../../modules/kolvex-desktop";
import { setChartFillsWindow } from "./layout";

export const canFullscreen = desktop?.canFullscreen === true;

/** Only a full screen this page started is ended by it; the green button stays the reader's. */
let entered = false;
/** Drops the sidebar change that still waits for the window, if any. */
let cancelPending = () => {};

/**
 * Moves the sidebar in the same update as the window's new size. On its own it would lay out
 * the whole chart once more at the old size, while macOS is already animating the window.
 */
function fillWithWindow(on: boolean) {
  cancelPending();
  const apply = () => {
    cancelPending();
    setChartFillsWindow(on);
  };
  const resized = Dimensions.addEventListener("change", apply);
  const changed = desktop?.addListener("onFullscreenChange", apply);
  // A window that already had the size of the display reports no new one.
  const timer = setTimeout(apply, 1000);
  cancelPending = () => {
    cancelPending = () => {};
    resized.remove();
    changed?.remove();
    clearTimeout(timer);
  };
}

export async function setChartFullscreen(on: boolean) {
  cancelPending();
  if (!desktop || !canFullscreen) return setChartFillsWindow(on);
  try {
    if (on ? await desktop.isFullscreen() : !entered)
      return setChartFillsWindow(on);
    entered = on;
    fillWithWindow(on);
    if (await desktop.setFullscreen(on)) return;
    entered = false;
  } catch {
    // The chart still fills the window when macOS refuses.
  }
  cancelPending();
  setChartFillsWindow(on);
}

/** Leaving through the menu bar, ⌃⌘F or the green button also puts the sidebar back. */
export function watchFullscreen() {
  if (!desktop || !canFullscreen) return () => {};
  const subscription = desktop.addListener(
    "onFullscreenChange",
    ({ fullscreen }) => {
      if (fullscreen) return;
      entered = false;
      setChartFillsWindow(false);
    },
  );
  return () => subscription.remove();
}
