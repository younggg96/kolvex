import { useState } from "react";
import { Image, View, type ImageSourcePropType } from "react-native";
import { FED_SEAL_AVATAR } from "../lib/personUpdates";
import { safeExternal } from "../lib/links";
import { useTheme } from "../lib/theme";
import { Copy } from "./UI";
/** The Web's public/person-updates portraits, bundled with the App. */
const BUNDLED: Record<string, ImageSourcePropType> = {
  "/person-updates/kevin-warsh.jpg": require("../../assets/person-updates/kevin-warsh.jpg"),
  "/person-updates/jensen-huang.jpg": require("../../assets/person-updates/jensen-huang.jpg"),
  "/person-updates/xi-jinping.jpg": require("../../assets/person-updates/xi-jinping.jpg"),
  "/person-updates/vladimir-putin.jpg": require("../../assets/person-updates/vladimir-putin.jpg"),
  [FED_SEAL_AVATAR]: require("../../assets/person-updates/fed-seal.jpg"),
};

function avatarSource(src: string | null): ImageSourcePropType | null {
  if (!src) return null;
  if (BUNDLED[src]) return BUNDLED[src];
  const safe = safeExternal(src);
  return safe ? { uri: safe } : null;
}

/** The Web's PersonUpdateAvatar: portrait, else FED for officials, else the first character. */
export function PersonAvatar({
  label,
  src,
  fedOfficial,
  size,
}: {
  label: string;
  src: string | null;
  fedOfficial: boolean;
  size: number;
}) {
  const t = useTheme();
  const [failed, setFailed] = useState(false);
  const source = failed ? null : avatarSource(src);
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        overflow: "hidden",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: fedOfficial && !source ? t.text : t.tint,
      }}
    >
      {source ? (
        <Image
          source={source}
          onError={() => setFailed(true)}
          style={{ width: size, height: size }}
        />
      ) : (
        <Copy
          size={fedOfficial ? 12 : 14}
          bold
          localize={false}
          color={fedOfficial ? t.background : t.text}
        >
          {fedOfficial ? "FED" : (Array.from(label)[0] ?? "")}
        </Copy>
      )}
    </View>
  );
}
