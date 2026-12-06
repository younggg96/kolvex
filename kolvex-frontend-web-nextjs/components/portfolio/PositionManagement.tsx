"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Briefcase } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { InfoTip } from "@/components/ui/info-tip";
import { EmptyState } from "@/components/common/EmptyState";
import { formatCurrency } from "@/lib/portfolioApi";
import { withSign } from "@/lib/format";
import { useTranslation } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
  EMPTY_PLAN,
  PLAN_PRESETS,
  PLAN_STORAGE_PREFIX,
  applyPreset,
  buildPositionRows,
  checkPlan,
  exposureAdjustment,
  matchingPreset,
  parsePctInput,
  parsePlan,
  proportionalTargets,
  summarizeExposure,
  targetsTotal,
  type PlanAccount,
  type PlanPresetId,
  type PositionPlan,
  type PositionRow,
} from "@/lib/positionManagement";
import { PositionPlanAI } from "./PositionPlanAI";

interface PositionManagementProps {
  accounts: PlanAccount[];
  /** Scopes the saved targets to the signed-in user on this device. */
  userId?: string;
}

const pct = (value: number) => `${value.toFixed(1)}%`;
const money = (value: number) => formatCurrency(value);

function usePlan(userId?: string) {
  const key = `${PLAN_STORAGE_PREFIX}${userId ?? "me"}`;
  const [plan, setPlan] = useState<PositionPlan>(EMPTY_PLAN);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(key);
      setPlan(saved ? parsePlan(JSON.parse(saved)) : EMPTY_PLAN);
    } catch {
      setPlan(EMPTY_PLAN);
    }
  }, [key]);

  const update = useCallback(
    (next: PositionPlan) => {
      setPlan(next);
      try {
        window.localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Storage full or blocked: the plan still applies for this visit.
      }
    },
    [key],
  );
  return [plan, update] as const;
}

/** Percent box that commits on blur or Enter; an empty box clears the value. */
function PctInput({
  value,
  max,
  label,
  onCommit,
  className,
}: {
  value: number | null;
  max: number;
  label: string;
  onCommit: (value: number | null) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState(value === null ? "" : String(value));
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    setText(value === null ? "" : String(value));
    setInvalid(false);
  }, [value]);

  const commit = () => {
    const parsed = parsePctInput(text, max);
    if (parsed === undefined) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    if (parsed !== value) onCommit(parsed);
  };

  return (
    <div className={cn("relative", className)}>
      <Input
        inputMode="decimal"
        aria-label={label}
        aria-invalid={invalid || undefined}
        title={invalid ? t("portfolio.positionMgmt.invalid", { max: String(max) }) : undefined}
        placeholder="—"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
        className="h-8 pr-7 text-right figure"
      />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
        %
      </span>
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
  extra,
}: {
  label: string;
  value: string;
  tone?: "negative";
  extra?: React.ReactNode;
}) {
  return (
    <div className="min-w-0 py-3 pr-4">
      <dt className="text-[0.8125rem] text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          "figure mt-0.5 flex items-center gap-2 truncate text-lg font-semibold",
          tone === "negative" && "text-negative",
        )}
      >
        {value}
        {extra}
      </dd>
    </div>
  );
}

function DeltaText({ row }: { row: PositionRow }) {
  const { t } = useTranslation();
  if (row.deltaValue === null) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="figure">
      {withSign(row.deltaValue, money)}
      {row.deltaShares ? (
        <span className="ml-1 text-xs text-muted-foreground">
          {t("portfolio.positionMgmt.deltaShares", {
            shares: withSign(row.deltaShares, (n) => String(n)),
          })}
        </span>
      ) : null}
    </span>
  );
}

export function PositionManagement({ accounts, userId }: PositionManagementProps) {
  const { t } = useTranslation();
  const [plan, setPlan] = usePlan(userId);

  const summary = useMemo(() => summarizeExposure(accounts), [accounts]);
  const rows = useMemo(
    () => buildPositionRows(accounts, summary.netValue, plan),
    [accounts, summary.netValue, plan],
  );
  const adjustment = exposureAdjustment(summary, plan);
  const symbols = rows.map((row) => row.symbol);
  const totalTargets = targetsTotal(plan, symbols);
  const hasTargets = Object.keys(plan.targets).some((symbol) => symbols.includes(symbol));
  const overCap = rows.filter((row) => row.overCap).length;
  const canPlan = summary.exposurePct !== null;
  const check = checkPlan(summary, rows);
  const preset = matchingPreset(plan);

  const fillProportional = () => {
    if (plan.targetExposurePct === null) return;
    const count = Object.keys(plan.targets).length;
    if (
      count > 0 &&
      !window.confirm(t("portfolio.positionMgmt.fillConfirm", { count: String(count) }))
    )
      return;
    setPlan({
      ...plan,
      targets: proportionalTargets(rows, plan.targetExposurePct, plan.maxPositionPct),
    });
  };

  const setTarget = (symbol: string, value: number | null) => {
    const targets = { ...plan.targets };
    if (value === null) delete targets[symbol];
    else targets[symbol] = value;
    setPlan({ ...plan, targets });
  };

  if (rows.length === 0) {
    return <EmptyState icon={Briefcase} title={t("portfolio.positionMgmt.empty")} />;
  }

  const cashLabel =
    summary.cash < 0 ? t("portfolio.positionMgmt.marginDebt") : t("portfolio.positionMgmt.cash");

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 border-b border-border sm:grid-cols-4">
        <Stat label={t("portfolio.positionMgmt.netValue")} value={money(summary.netValue)} />
        <Stat
          label={t("portfolio.positionMgmt.securities")}
          value={money(summary.securitiesValue)}
        />
        <Stat
          label={cashLabel}
          value={money(Math.abs(summary.cash))}
          tone={summary.cash < 0 ? "negative" : undefined}
        />
        <Stat
          label={t("portfolio.positionMgmt.exposure")}
          value={summary.exposurePct === null ? "—" : pct(summary.exposurePct)}
          extra={
            summary.usesMargin ? (
              <Badge variant="outline" className="text-xs font-medium">
                {t("portfolio.positionMgmt.margin")}
              </Badge>
            ) : null
          }
        />
      </dl>

      <p className="flex flex-wrap gap-x-4 gap-y-1 text-[0.8125rem] text-muted-foreground">
        {check.marginPct !== null && check.marginPct > 0 && (
          <span className="text-negative">
            {t("portfolio.positionMgmt.checkMargin", { pct: pct(check.marginPct) })}
          </span>
        )}
        {check.largest && (
          <span
            className={cn(
              plan.maxPositionPct !== null &&
                check.largest.weightPct > plan.maxPositionPct + 0.005 &&
                "text-negative",
            )}
          >
            {t("portfolio.positionMgmt.checkLargest", {
              symbol: check.largest.symbol,
              pct: pct(check.largest.weightPct),
            })}
          </span>
        )}
        {check.top5Pct !== null && check.holdings > 5 && (
          <span>{t("portfolio.positionMgmt.checkTop5", { pct: pct(check.top5Pct) })}</span>
        )}
        <span>{t("portfolio.positionMgmt.checkHoldings", { count: String(check.holdings) })}</span>
      </p>

      {canPlan && <PositionPlanAI plan={plan} onApply={setPlan} />}

      {!canPlan ? (
        <p className="text-sm text-muted-foreground">{t("portfolio.positionMgmt.noNetValue")}</p>
      ) : (
        <div className="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap sm:gap-x-6">
          <label className="col-span-2 flex flex-col gap-1 text-[0.8125rem] text-muted-foreground">
            {t("portfolio.positionMgmt.preset")}
            <Select
              value={preset ?? "custom"}
              onValueChange={(value) => {
                if (value !== "custom") setPlan(applyPreset(plan, value as PlanPresetId));
              }}
            >
              <SelectTrigger
                className="h-8 w-full sm:w-56"
                aria-label={t("portfolio.positionMgmt.preset")}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(PLAN_PRESETS) as PlanPresetId[]).map((id) => (
                  <SelectItem key={id} value={id}>
                    {t("portfolio.positionMgmt.presetOption", {
                      name: t(`portfolio.positionMgmt.presets.${id}`),
                      exposure: `${PLAN_PRESETS[id].targetExposurePct}%`,
                      cap: `${PLAN_PRESETS[id].maxPositionPct}%`,
                    })}
                  </SelectItem>
                ))}
                <SelectItem value="custom" disabled>
                  {t("portfolio.positionMgmt.presetCustom")}
                </SelectItem>
              </SelectContent>
            </Select>
          </label>
          <label className="flex flex-col gap-1 text-[0.8125rem] text-muted-foreground">
            {t("portfolio.positionMgmt.targetExposure")}
            <PctInput
              className="w-full sm:w-28"
              value={plan.targetExposurePct}
              max={300}
              label={t("portfolio.positionMgmt.targetExposure")}
              onCommit={(value) => setPlan({ ...plan, targetExposurePct: value })}
            />
          </label>
          <label className="flex flex-col gap-1 text-[0.8125rem] text-muted-foreground">
            {t("portfolio.positionMgmt.maxPosition")}
            <PctInput
              className="w-full sm:w-28"
              value={plan.maxPositionPct}
              max={100}
              label={t("portfolio.positionMgmt.maxPosition")}
              onCommit={(value) => setPlan({ ...plan, maxPositionPct: value })}
            />
          </label>
          {adjustment !== null && (
            <p className="col-span-2 text-sm font-medium text-foreground sm:pb-1.5">
              {Math.abs(adjustment) < 0.5
                ? t("portfolio.positionMgmt.onTarget")
                : t(
                    adjustment > 0
                      ? "portfolio.positionMgmt.toTargetAdd"
                      : "portfolio.positionMgmt.toTargetReduce",
                    { amount: money(Math.abs(adjustment)) },
                  )}
            </p>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 justify-self-start"
            disabled={plan.targetExposurePct === null}
            title={
              plan.targetExposurePct === null
                ? t("portfolio.positionMgmt.fillNeedsExposure")
                : undefined
            }
            onClick={fillProportional}
          >
            {t("portfolio.positionMgmt.fillProportional")}
          </Button>
          <InfoTip
            label={t("portfolio.positionMgmt.infoLabel")}
            className="mb-2 justify-self-end sm:ml-auto"
          >
            {t("portfolio.positionMgmt.info")}
          </InfoTip>
        </div>
      )}

      {/* Desktop table */}
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-xs text-muted-foreground">
              <th className="py-2 pr-4 text-left font-medium">
                {t("portfolio.positionMgmt.symbol")}
              </th>
              <th className="py-2 pr-4 text-right font-medium">
                {t("portfolio.positionMgmt.value")}
              </th>
              <th className="py-2 pr-4 text-right font-medium">
                {t("portfolio.positionMgmt.weight")}
              </th>
              <th className="w-32 py-2 pr-4 text-right font-medium">
                {t("portfolio.positionMgmt.target")}
              </th>
              <th className="py-2 text-right font-medium">{t("portfolio.positionMgmt.delta")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.symbol} className="border-b border-border/60 last:border-0">
                <td className="py-2 pr-4">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{row.symbol}</span>
                    {row.hasOptions && (
                      <span className="text-xs text-muted-foreground">
                        {t("portfolio.positionMgmt.withOptions")}
                      </span>
                    )}
                    {row.overCap && (
                      <Badge variant="outline" className="border-negative/40 text-xs text-negative">
                        {t("portfolio.positionMgmt.overCap")}
                      </Badge>
                    )}
                  </div>
                </td>
                <td className="figure py-2 pr-4 text-right">{money(row.value)}</td>
                <td className="figure py-2 pr-4 text-right">
                  {row.weightPct === null ? "—" : pct(row.weightPct)}
                </td>
                <td className="py-2 pr-4">
                  {canPlan ? (
                    <PctInput
                      className="ml-auto w-24"
                      value={row.targetPct}
                      max={100}
                      label={t("portfolio.positionMgmt.targetFor", { symbol: row.symbol })}
                      onCommit={(value) => setTarget(row.symbol, value)}
                    />
                  ) : (
                    <span className="block text-right text-muted-foreground">—</span>
                  )}
                </td>
                <td className="py-2 text-right">
                  <DeltaText row={row} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Phone list */}
      <ul className="divide-y divide-border/60 sm:hidden">
        {rows.map((row) => (
          <li key={row.symbol} className="flex items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold">{row.symbol}</span>
                {row.overCap && (
                  <Badge variant="outline" className="border-negative/40 text-xs text-negative">
                    {t("portfolio.positionMgmt.overCap")}
                  </Badge>
                )}
              </div>
              <div className="figure mt-0.5 text-xs text-muted-foreground">
                {money(row.value)} · {row.weightPct === null ? "—" : pct(row.weightPct)}
                {row.hasOptions && ` · ${t("portfolio.positionMgmt.withOptions")}`}
              </div>
              {row.deltaValue !== null && (
                <div className="mt-0.5 text-xs">
                  <DeltaText row={row} />
                </div>
              )}
            </div>
            {canPlan && (
              <PctInput
                className="w-24 shrink-0"
                value={row.targetPct}
                max={100}
                label={t("portfolio.positionMgmt.targetFor", { symbol: row.symbol })}
                onCommit={(value) => setTarget(row.symbol, value)}
              />
            )}
          </li>
        ))}
      </ul>

      {(hasTargets || overCap > 0) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
          {hasTargets && (
            <span
              className={cn(
                plan.targetExposurePct !== null &&
                  totalTargets > plan.targetExposurePct + 0.005 &&
                  "text-negative",
              )}
            >
              {plan.targetExposurePct !== null && totalTargets > plan.targetExposurePct + 0.005
                ? t("portfolio.positionMgmt.targetsOverExposure", {
                    total: pct(totalTargets),
                    exposure: pct(plan.targetExposurePct),
                  })
                : t("portfolio.positionMgmt.targetsTotal", { total: pct(totalTargets) })}
            </span>
          )}
          {overCap > 0 && (
            <span className="text-negative">
              {t("portfolio.positionMgmt.overCapCount", { count: String(overCap) })}
            </span>
          )}
          {hasTargets && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="ml-auto"
              onClick={() => setPlan({ ...plan, targets: {} })}
            >
              {t("portfolio.positionMgmt.clearTargets")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
