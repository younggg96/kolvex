// The Web's desktop page grid: the main column and a 320pt right rail beside it, or
// one column (main, then rail) where the page area is narrower than the Web's `xl`.
import type { ReactNode } from "react";
import { View } from "react-native";
import { RAIL_GAP, RAIL_WIDTH, useRail } from "../lib/layout";

export function DesktopColumns({
  main,
  rail,
  gap = 24,
}: {
  main: ReactNode;
  rail: ReactNode;
  /** Space between the sections inside each column. */
  gap?: number;
}) {
  const wide = useRail();
  if (!wide)
    return (
      <View style={{ gap }}>
        {main}
        {rail}
      </View>
    );
  return (
    <View
      style={{ flexDirection: "row", alignItems: "flex-start", gap: RAIL_GAP }}
    >
      <View style={{ flex: 1, minWidth: 0, gap }}>{main}</View>
      <View style={{ width: RAIL_WIDTH, gap: 32 }}>{rail}</View>
    </View>
  );
}
