import { EyeOff } from "lucide-react";
import { formatCurrency, formatPercent } from "@/lib/portfolioApi";
import { useTranslation } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { withSign } from "@/lib/format";

interface PortfolioStatsGridProps {
  totalValue: number | string; // "***" if hidden
  totalPnL: number | string | null; // "***" if hidden, null if unknown
  pnlPercent: number | string | null; // "***" if hidden, null if it can't be worked out
  totalPositions: number | string; // "***" if hidden
  accountsCount: number | string; // "***" if hidden
  /** Broker cash across accounts; negative is margin debt. Omitted when unknown. */
  cashValue?: number | string;
  /** Number of hidden positions (only shown in public view) */
  hiddenPositionsCount?: number;
  /** Number of hidden accounts (only shown in public view) */
  hiddenAccountsCount?: number;
  /** Total value is already the chart headline */
  showTotalValue?: boolean;
}

const isHidden = (value: number | string): value is string => value === "***";

function Stat({
  label,
  value,
  note,
  tone,
  className,
}: {
  className?: string;
  label: string;
  value: React.ReactNode;
  note?: React.ReactNode;
  tone?: "positive" | "negative";
}) {
  return (
    <div className={cn("min-w-0 py-3 pr-4 sm:pr-6", className)}>
      <dt className="text-[0.8125rem] text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          "figure mt-1.5 truncate text-3xl font-semibold leading-tight tracking-tight",
          tone === "positive" && "text-positive",
          tone === "negative" && "text-negative",
        )}
      >
        {value}
      </dd>
      {note && <dd className="mt-0.5 text-xs text-muted-foreground">{note}</dd>}
    </div>
  );
}

export function PortfolioStatsGrid({
  totalValue,
  totalPnL,
  pnlPercent,
  totalPositions,
  accountsCount,
  cashValue,
  hiddenPositionsCount = 0,
  hiddenAccountsCount = 0,
  showTotalValue = false,
}: PortfolioStatsGridProps) {
  const { t } = useTranslation();
  const showCash = cashValue !== undefined && cashValue !== 0;
  const columns = (showTotalValue ? 1 : 0) + (showCash ? 1 : 0) + 3;
  const pnlTone =
    totalPnL == null || isHidden(totalPnL) ? undefined : totalPnL >= 0 ? "positive" : "negative";
  const hiddenNote = (count: number) =>
    count > 0 ? (
      <span className="inline-flex items-center gap-1">
        <EyeOff className="h-3 w-3" />+{count} {t("portfolio.stats.hidden")}
      </span>
    ) : undefined;

  return (
    <dl
      className={cn(
        "grid grid-cols-2",
        columns === 5 ? "sm:grid-cols-5" : columns === 4 ? "sm:grid-cols-4" : "sm:grid-cols-3",
      )}
    >
      {showTotalValue && (
        <Stat
          label={t("portfolio.stats.totalValue")}
          value={isHidden(totalValue) ? totalValue : formatCurrency(totalValue)}
        />
      )}
      <Stat
        // With three stats, P&L takes the full first row on phones so the two counts pair up.
        className={columns % 2 === 1 ? "col-span-2 sm:col-span-1" : undefined}
        label={t("portfolio.stats.unrealizedPnl")}
        tone={pnlTone}
        value={
          totalPnL == null
            ? "—"
            : isHidden(totalPnL)
              ? totalPnL
              : withSign(totalPnL, formatCurrency)
        }
        note={
          pnlPercent != null &&
          !isHidden(pnlPercent) && (
            <>
              <span
                className={cn("font-semibold", pnlPercent >= 0 ? "text-positive" : "text-negative")}
              >
                {formatPercent(pnlPercent)}
              </span>{" "}
              {t("portfolio.stats.allTime")}
            </>
          )
        }
      />
      {showCash && (
        <Stat
          label={
            !isHidden(cashValue!) && (cashValue as number) < 0
              ? t("portfolio.stats.marginDebt")
              : t("portfolio.stats.cash")
          }
          tone={!isHidden(cashValue!) && (cashValue as number) < 0 ? "negative" : undefined}
          value={isHidden(cashValue!) ? cashValue : formatCurrency(Math.abs(cashValue as number))}
        />
      )}
      <Stat
        label={t("portfolio.stats.positions")}
        value={totalPositions}
        note={hiddenNote(hiddenPositionsCount)}
      />
      <Stat
        label={t("portfolio.stats.accounts")}
        value={accountsCount}
        note={hiddenNote(hiddenAccountsCount)}
      />
    </dl>
  );
}
