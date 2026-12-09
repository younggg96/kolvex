// The Web's components/community/shared.tsx: the return figure, the synced label and the footer.
import { signedPercent } from "../lib/format";
import { useText } from "../lib/i18n";
import { useTheme } from "../lib/theme";
import { usePreferences } from "../state/Preferences";
import { Copy } from "./UI";

/** Return with sign and direction colour; 未公开 when the owner keeps it hidden. */
export function ReturnValue({
  value,
  shared,
  size = 14,
}: {
  value: number | null | undefined;
  shared: boolean;
  size?: number;
}) {
  const t = useTheme();
  if (!shared)
    return (
      <Copy size={size} muted>
        未公开
      </Copy>
    );
  const color =
    value == null || Math.abs(value) < 0.005
      ? t.text
      : value > 0
        ? t.accent
        : t.negative;
  return (
    <Copy size={size} bold color={color} localize={false}>
      {value == null ? "—" : signedPercent(value)}
    </Copy>
  );
}

export function useSyncedLabel() {
  const text = useText();
  const { locale } = usePreferences();
  return (stamp: string | null) => {
    if (!stamp) return text("尚未同步");
    const date = new Date(stamp);
    if (Number.isNaN(date.getTime())) return text("尚未同步");
    const day = date.toLocaleDateString(locale === "en" ? "en-US" : "zh-CN", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    return text(`同步于 ${day}`);
  };
}

export function CommunityDisclaimer() {
  return (
    <Copy size={12} muted>
      不构成投资建议。
    </Copy>
  );
}
