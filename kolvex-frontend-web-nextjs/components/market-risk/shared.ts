import { useTranslation } from "@/lib/i18n/LanguageProvider";

export function useDate() {
  const { locale } = useTranslation();
  const intl = locale === "zh" ? "zh-CN" : "en-US";
  return (value: string | null | undefined, short = false) =>
    value
      ? new Date(`${value.slice(0, 10)}T12:00:00Z`).toLocaleDateString(intl, {
          timeZone: "UTC",
          year: short ? undefined : "numeric",
          month: "short",
          day: "numeric",
        })
      : "—";
}

export const TOOLTIP_STYLE = {
  background: "rgb(var(--background))",
  color: "rgb(var(--foreground))",
  borderColor: "rgb(var(--border))",
  borderRadius: 12,
};

/** Charts with this id move their cursor together; they must share one row per session. */
export const HISTORY_SYNC_ID = "market-risk-history";
export const HISTORY_AXIS_WIDTH = 44;
export const HISTORY_MARGIN = { top: 8, right: 4, bottom: 0, left: -4 };
