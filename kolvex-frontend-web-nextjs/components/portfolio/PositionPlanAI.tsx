"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { AiModelSelect, aiModelName, useAiModelChoice } from "@/components/ai/AiModelSelect";
import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/info-tip";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useTranslation } from "@/lib/i18n";
import { suggestPositionPlan, type PositionPlanSuggestion } from "@/lib/portfolioApi";
import { PLAN_PRESETS, type PlanPresetId, type PositionPlan } from "@/lib/positionManagement";
import { cn } from "@/lib/utils";

const PORTFOLIO_AI_ERRORS = new Set([
  "ai_not_configured",
  "ai_key_rejected",
  "ai_rate_limited",
  "ai_analysis_invalid",
  "ai_analysis_timeout",
  "no_positions",
  "Unauthorized",
]);

const pct = (value: number) => `${value.toFixed(1)}%`;
type Risk = PlanPresetId | "any";

/** Converts a suggestion into the user's plan shape; holdings without a target are left out. */
export function suggestionToPlan(suggestion: PositionPlanSuggestion): PositionPlan {
  const targets: Record<string, number> = {};
  for (const row of suggestion.targets) {
    if (row.target_pct !== null) targets[row.symbol] = row.target_pct;
  }
  return {
    targetExposurePct: suggestion.target_exposure_pct,
    maxPositionPct: suggestion.max_position_pct,
    targets,
  };
}

function actionTone(action: string | null) {
  if (action === "add") return "text-positive";
  if (action === "trim" || action === "exit") return "text-negative";
  return "text-muted-foreground";
}

export function PositionPlanAI({
  plan,
  onApply,
}: {
  plan: PositionPlan;
  onApply: (plan: PositionPlan) => void;
}) {
  const { t, locale } = useTranslation();
  const modelChoice = useAiModelChoice();
  const [risk, setRisk] = useState<Risk>("any");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PositionPlanSuggestion | null>(null);
  const [applied, setApplied] = useState(false);

  const noApiKey = !modelChoice.loading && modelChoice.eligibleModels.length === 0;
  const model = modelChoice.model;

  const generate = async () => {
    if (!model) return;
    setLoading(true);
    setError(null);
    setApplied(false);
    try {
      setResult(
        await suggestPositionPlan({
          model,
          locale,
          riskProfile: risk === "any" ? undefined : risk,
          userContext: notes.trim() || undefined,
          currentPlan: {
            targetExposurePct: plan.targetExposurePct,
            maxPositionPct: plan.maxPositionPct,
          },
        }),
      );
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      setError(
        code === "non_positive_net_value"
          ? t("portfolio.positionMgmt.ai.errors.non_positive_net_value")
          : t(`portfolio.ai.errors.${PORTFOLIO_AI_ERRORS.has(code) ? code : "ai_unavailable"}`),
      );
    } finally {
      setLoading(false);
    }
  };

  const apply = () => {
    if (!result) return;
    const hasPlan =
      plan.targetExposurePct !== null ||
      plan.maxPositionPct !== null ||
      Object.keys(plan.targets).length > 0;
    if (hasPlan && !window.confirm(t("portfolio.positionMgmt.ai.applyConfirm"))) return;
    onApply(suggestionToPlan(result));
    setApplied(true);
  };

  return (
    <section
      aria-labelledby="position-plan-ai"
      className="space-y-4 rounded-lg border border-border p-4"
    >
      <h3 id="position-plan-ai" className="flex items-center gap-1.5 text-base font-semibold">
        <Sparkles className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        {t("portfolio.positionMgmt.ai.title")}
        <InfoTip label={t("portfolio.positionMgmt.ai.infoLabel")}>
          {t("portfolio.positionMgmt.ai.info")}
        </InfoTip>
      </h3>

      {noApiKey ? (
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          {t("portfolio.positionMgmt.ai.noApiKey")}
          <Button asChild size="sm" variant="outline">
            <Link href="/dashboard/settings?tab=api-keys">
              {t("portfolio.positionMgmt.ai.openSettings")}
            </Link>
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-end gap-3">
            <AiModelSelect choice={modelChoice} disabled={loading} className="sm:w-52" />
            <label className="flex flex-col gap-1 text-[0.8125rem] text-muted-foreground">
              {t("portfolio.positionMgmt.ai.risk")}
              <Select value={risk} onValueChange={(v) => setRisk(v as Risk)} disabled={loading}>
                <SelectTrigger
                  className="h-9 w-36"
                  aria-label={t("portfolio.positionMgmt.ai.risk")}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="any">{t("portfolio.positionMgmt.ai.riskAny")}</SelectItem>
                  {(Object.keys(PLAN_PRESETS) as PlanPresetId[]).map((id) => (
                    <SelectItem key={id} value={id}>
                      {t(`portfolio.positionMgmt.presets.${id}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className="flex min-w-[12rem] flex-1 flex-col gap-1 text-[0.8125rem] text-muted-foreground">
              {t("portfolio.positionMgmt.ai.notes")}
              <Input
                value={notes}
                maxLength={500}
                disabled={loading}
                placeholder={t("portfolio.positionMgmt.ai.notesPlaceholder")}
                onChange={(e) => setNotes(e.target.value)}
                className="h-9"
              />
            </label>
            <Button className="h-9 gap-2" onClick={generate} disabled={!model || loading}>
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {loading
                ? t("portfolio.positionMgmt.ai.generating")
                : result
                  ? t("portfolio.positionMgmt.ai.regenerate")
                  : t("portfolio.positionMgmt.ai.generate")}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">{t("portfolio.positionMgmt.ai.cost")}</p>
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-negative">
          {error}
        </p>
      )}

      {result && (
        <div className="space-y-4" aria-busy={loading || undefined}>
          <dl className="grid grid-cols-2 gap-4 sm:max-w-md">
            <div>
              <dt className="text-[0.8125rem] text-muted-foreground">
                {t("portfolio.positionMgmt.ai.suggestedExposure")}
              </dt>
              <dd className="figure mt-0.5 text-lg font-semibold">
                {pct(result.target_exposure_pct)}
                <span className="ml-2 text-xs font-normal text-muted-foreground">
                  {t("portfolio.positionMgmt.ai.currentExposure", {
                    pct: pct(result.current_exposure_pct),
                  })}
                </span>
              </dd>
            </div>
            <div>
              <dt className="text-[0.8125rem] text-muted-foreground">
                {t("portfolio.positionMgmt.ai.suggestedCap")}
              </dt>
              <dd className="figure mt-0.5 text-lg font-semibold">
                {pct(result.max_position_pct)}
              </dd>
            </div>
          </dl>

          <p className="text-sm leading-6">{result.summary}</p>

          <ul className="divide-y divide-border/60">
            {result.targets.map((row) => (
              <li
                key={row.symbol}
                className="grid grid-cols-[5.5rem_1fr] gap-x-3 gap-y-0.5 py-2 text-sm sm:grid-cols-[7rem_9rem_4rem_1fr]"
              >
                <span className="font-semibold">{row.symbol}</span>
                <span className="figure text-right sm:text-left">
                  {pct(row.current_pct)}
                  <span aria-hidden="true" className="mx-1 text-muted-foreground">
                    →
                  </span>
                  <span className="sr-only">{t("portfolio.positionMgmt.ai.suggested")}</span>
                  {row.target_pct === null ? (
                    <span className="text-muted-foreground">
                      {t("portfolio.positionMgmt.ai.noTarget")}
                    </span>
                  ) : (
                    pct(row.target_pct)
                  )}
                </span>
                <span className={cn("text-xs sm:text-sm", actionTone(row.action))}>
                  {row.action ? t(`portfolio.positionMgmt.ai.action.${row.action}`) : ""}
                </span>
                <span className="col-span-2 text-xs text-muted-foreground sm:col-span-1 sm:text-sm">
                  {row.reason}
                </span>
              </li>
            ))}
          </ul>

          {result.risks.length > 0 && (
            <div>
              <h4 className="mb-1 text-sm font-semibold">{t("portfolio.positionMgmt.ai.risks")}</h4>
              <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                {result.risks.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          )}
          {result.steps.length > 0 && (
            <div>
              <h4 className="mb-1 text-sm font-semibold">{t("portfolio.positionMgmt.ai.steps")}</h4>
              <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
                {result.steps.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ol>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" size="sm" onClick={apply} disabled={loading}>
              {t("portfolio.positionMgmt.ai.apply")}
            </Button>
            {applied && (
              <span role="status" className="text-sm text-muted-foreground">
                {t("portfolio.positionMgmt.ai.applied")}
              </span>
            )}
          </div>

          <p className="text-xs text-muted-foreground">
            {aiModelName(result.model)} · {t("portfolio.positionMgmt.ai.disclaimer")}
          </p>
        </div>
      )}
    </section>
  );
}
