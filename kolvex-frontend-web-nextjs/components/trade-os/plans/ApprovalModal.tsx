"use client";

import { AlertTriangle, Check, ChevronDown, X } from "lucide-react";
import { useCopy } from "@/components/decision/shared";
import { reasonText } from "@/components/trade-os/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { RiskAssessment, RiskCheckItem } from "@/lib/tradeOsApi";

interface ApprovalModalProps {
  assessment: RiskAssessment | null;
  onClose: () => void;
}

const ruleLabels: Record<string, [english: string, chinese: string]> = {
  account_risk_state: ["Account risk status", "账户风险状态"],
  market_regime: ["Market regime", "市场状态"],
  account_drawdown_critical: ["Critical drawdown", "严重回撤"],
  account_drawdown_freeze: ["Drawdown limit", "回撤限制"],
  account_drawdown_warning: ["Drawdown warning", "回撤预警"],
  weekly_loss_limit: ["Weekly loss limit", "每周亏损上限"],
  monthly_loss_limit: ["Monthly loss limit", "每月亏损上限"],
  consecutive_losses: ["Consecutive losses", "连续亏损"],
  bracket_geometry: ["Entry, stop and target prices", "入场、止损与目标价"],
  stop_distance: ["Stop distance", "止损距离"],
  duplicate_position: ["Duplicate position", "重复持仓"],
  max_positions: ["Position count", "持仓数量"],
  sizing_calculation: ["Position sizing", "仓位计算"],
  single_trade_risk: ["Trade risk and share count", "单笔风险与股数"],
  single_stock_notional_limit: ["Single-stock exposure", "单股仓位上限"],
  theme_exposure_limit: ["Theme exposure", "主题仓位上限"],
  theme_risk_budget: ["Theme risk budget", "主题风险预算"],
  portfolio_risk_budget: ["Portfolio risk budget", "组合风险预算"],
  daily_loss_limit: ["Daily loss limit", "单日亏损上限"],
};

const comparisonRules = new Set([
  "single_stock_notional_limit",
  "portfolio_risk_budget",
  "single_trade_risk",
]);

function CheckRow({ check, c }: { check: RiskCheckItem; c: ReturnType<typeof useCopy> }) {
  const label = ruleLabels[check.rule];
  const isWarning = check.severity === "warning";
  const Icon = isWarning ? AlertTriangle : check.passed ? Check : X;
  const state = isWarning
    ? c("Warning", "警告")
    : check.passed
      ? c("Passed", "通过")
      : c("Failed", "未通过");
  const tone = isWarning
    ? "text-warning"
    : check.passed
      ? "text-muted-foreground"
      : "text-negative";
  const explanation = reasonText(check.code, c);
  const message =
    check.rule === "account_drawdown_warning"
      ? c("Account drawdown has reduced the permitted risk.", "账户回撤触发了更低的风险额度。")
      : check.passed || explanation === check.code
        ? check.message
        : (explanation ?? check.message);

  return (
    <li className="flex gap-2.5 py-2.5">
      <Icon aria-hidden="true" className={`mt-0.5 size-4 shrink-0 ${tone}`} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">
          <span className="sr-only">{state} · </span>
          {label ? c(...label) : check.rule.replace(/_/g, " ")}
        </p>
        {(!comparisonRules.has(check.rule) || check.passed || check.code === "INSUFFICIENT_CASH") &&
          message && (
            <p className="mt-0.5 break-words text-xs leading-relaxed text-muted-foreground">
              {message}
            </p>
          )}
        <p className="mt-0.5 break-words text-xs leading-relaxed tabular-nums text-muted-foreground">
          {[check.current_value, check.threshold].filter(Boolean).join(" / ")}
        </p>
      </div>
    </li>
  );
}

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function riskAmount(value: string | undefined) {
  return value?.trim() && Number.isFinite(Number(value)) ? usd.format(Number(value)) : "—";
}

export function ApprovalModal({ assessment, onClose }: ApprovalModalProps) {
  const c = useCopy();
  if (!assessment) return null;

  const { checks, calculated_limits: limits } = assessment;
  const issues = checks.filter((check) => !check.passed || check.severity === "warning");
  const passed = checks.filter((check) => check.passed && check.severity !== "warning");
  const title = {
    approved: c("Trade plan approved", "交易计划已批准"),
    blocked: c("Trade plan rejected", "交易计划未通过"),
    needs_review: c("Trade plan needs review", "交易计划待复核"),
  }[assessment.decision];
  const shares = (quantity: number | undefined) =>
    quantity == null ? "—" : c(quantity === 1 ? "1 share" : `${quantity} shares`, `${quantity} 股`);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        className="flex max-h-[90dvh] max-w-xl flex-col gap-0 overflow-hidden !border-border !bg-card !shadow-none !backdrop-blur-none px-0 pb-0 pt-0"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 py-3 pl-5 pr-3 sm:pl-6 sm:pr-4">
          <DialogTitle className="pr-0 text-xl">{title}</DialogTitle>
          <DialogClose asChild>
            <Button
              type="button"
              variant="toolbar"
              size="icon"
              className="size-11 focus-visible:bg-muted"
              aria-label={c("Close", "关闭")}
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          </DialogClose>
        </header>

        <div
          className="min-h-0 overflow-y-auto overscroll-contain px-5 sm:px-6"
          key={assessment.id}
        >
          <table className="mb-5 w-full table-fixed text-sm tabular-nums">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="w-[38%]">
                  <span className="sr-only">{c("Metric", "指标")}</span>
                </th>
                <th scope="col" className="py-2 text-right font-normal">
                  {c("Submitted", "本次提交")}
                </th>
                <th scope="col" className="py-2 pl-2 text-right font-normal">
                  {c("Limit", "风控上限")}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row" className="py-2.5 pr-2 text-left font-medium">
                  {c("Shares", "股数")}
                </th>
                <td className="break-words text-right">{shares(limits?.planned_quantity)}</td>
                <td className="break-words pl-2 text-right font-semibold">
                  {shares(limits?.max_allowed_quantity)}
                </td>
              </tr>
              <tr>
                <th scope="row" className="py-2.5 pr-2 text-left font-medium">
                  {c("Trade risk", "单笔风险")}
                </th>
                <td className="break-words text-right">
                  {riskAmount(limits?.planned_risk_amount)}
                </td>
                <td className="break-words pl-2 text-right font-semibold">
                  {riskAmount(limits?.allowed_risk_budget)}
                </td>
              </tr>
            </tbody>
          </table>

          {issues.length > 0 && (
            <section>
              <h3 className="text-sm font-semibold">
                {assessment.decision === "blocked"
                  ? c("Why it was rejected", "未通过的原因")
                  : c("Checks that need attention", "需留意的风控项目")}
              </h3>
              <ul className="mt-1">
                {issues.map((check) => (
                  <CheckRow key={check.rule} check={check} c={c} />
                ))}
              </ul>
            </section>
          )}

          <details className="group mt-2">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium hover:text-muted-foreground focus-visible:underline [&::-webkit-details-marker]:hidden">
              {c("Checks and audit details", "校验与审计明细")}
              <ChevronDown
                className="size-4 shrink-0 text-muted-foreground group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            {passed.length > 0 && (
              <ul className="pb-2" aria-label={c("Passed checks", "已通过的校验")}>
                {passed.map((check) => (
                  <CheckRow key={check.rule} check={check} c={c} />
                ))}
              </ul>
            )}
            <dl className="space-y-1 pb-4 pt-2 text-xs text-muted-foreground">
              <div className="flex flex-wrap gap-x-2">
                <dt>{c("Rule version", "规则版本")}</dt>
                <dd className="tabular-nums">{assessment.rule_version}</dd>
              </div>
              <div className="flex flex-wrap gap-x-2">
                <dt>{c("Audit hash", "审计指纹")}</dt>
                <dd className="min-w-0 break-all font-mono">{assessment.input_hash}</dd>
              </div>
            </dl>
          </details>
        </div>

        <footer className="flex shrink-0 justify-end border-t border-border px-5 py-3 sm:px-6">
          <DialogClose asChild>
            <Button
              type="button"
              variant="toolbar"
              className="bg-muted px-5 !text-foreground focus-visible:underline"
            >
              {c("Back to plans", "返回计划")}
            </Button>
          </DialogClose>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
