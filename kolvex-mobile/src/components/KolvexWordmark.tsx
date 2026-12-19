// The "kolvex." wordmark, as the Web's KolvexWordmark: dark green letters on the light theme,
// off-white on the dark one; the green dot stays.
import { Image } from "react-native";
import { useTheme } from "../lib/theme";

const LIGHT = require("../../assets/brand/kolvex-wordmark-light.png");
const DARK = require("../../assets/brand/kolvex-wordmark-dark.png");
const ASPECT = 480 / 125;

/** Decorative: the parent carries the "Kolvex" label. */
export function KolvexWordmark({ height = 22 }: { height?: number }) {
  const t = useTheme();
  return (
    <Image
      source={t.dark ? DARK : LIGHT}
      style={{ height, width: height * ASPECT }}
      resizeMode="contain"
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}
