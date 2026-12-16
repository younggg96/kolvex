// 看盘 in full screen: the sidebar leaves and, on a Mac, the window takes the display.
import { desktop } from "../../modules/kolvex-desktop";
import { setChartFillsWindow } from "./layout";

export const canFullscreen = desktop?.canFullscreen === true;

/** Only a full screen this page started is ended by it; the green button stays the reader's. */
let entered = false;

export async function setChartFullscreen(on: boolean) {
  setChartFillsWindow(on);
  if (!desktop || !canFullscreen) return;
  try {
    if (on) {
      if (await desktop.isFullscreen()) return;
      entered = await desktop.setFullscreen(true);
    } else if (entered) {
      entered = false;
      await desktop.setFullscreen(false);
    }
  } catch {
    // The chart still fills the window when macOS refuses.
  }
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
