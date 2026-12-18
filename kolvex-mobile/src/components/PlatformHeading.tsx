// The KOL opinion pages' heading: the source's own logo, then the title.
import { View } from "react-native";
import { SvgXml } from "react-native-svg";
import { PLATFORM_LOGOS, type PlatformLogoName } from "../lib/platformLogos";
import { useTheme } from "../lib/theme";
import { Copy } from "./UI";

export function PlatformHeading({
  platform,
  title,
  size = 24,
}: {
  platform: PlatformLogoName;
  title: string;
  size?: number;
}) {
  const t = useTheme();
  // X's mark has no plate around it, so it is drawn smaller to weigh the same.
  const logo = Math.round(size * (platform === "x" ? 0.95 : 1.15));
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        flexShrink: 1,
      }}
    >
      <View
        aria-hidden
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        <SvgXml
          xml={PLATFORM_LOGOS[platform]}
          width={logo}
          height={logo}
          color={t.text}
        />
      </View>
      <View style={{ flexShrink: 1 }}>
        <Copy size={size} bold>
          {title}
        </Copy>
      </View>
    </View>
  );
}
