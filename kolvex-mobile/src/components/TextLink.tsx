import { useState } from "react";
import { Pressable } from "react-native";
import { useTheme } from "../lib/theme";
import { Copy, phone } from "./UI";

/** A quiet text link beside a section title ("查看全部") that brightens under the pointer. */
export function TextLink({
  children,
  label,
  onPress,
}: {
  children: string;
  /** Names the destination for screen readers. */
  label: string;
  onPress: () => void;
}) {
  const t = useTheme();
  const [hover, setHover] = useState(false);
  const size = phone(36);
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={onPress}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      hitSlop={Math.max(0, (44 - size) / 2)}
      style={({ pressed }) => ({
        minHeight: size,
        justifyContent: "center",
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Copy size={12} color={hover ? t.text : t.secondary}>
        {children}
      </Copy>
    </Pressable>
  );
}
