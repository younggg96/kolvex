"use client";

import { useState } from "react";
import { useCopy } from "@/components/decision/shared";
import { TradePlan, approveTradePlan, cancelTradePlan, RiskAssessment } from "@/lib/tradeOsApi";
import { ListCard, ListEmptyState, ListRows } from "@/components/ui/list-card";
import { ListRowsSkeleton } from "@/components/ui/content-loading";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Button } from "@/components/ui/button";
import {
  FileSpreadsheet,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  RefreshCw,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface PlanListProps {
  plans: TradePlan[];
  loading: boolean;
  onPlanUpdated: (assessment?: RiskAssessment) => void;
}

export function PlanList({ plans, loading, onPlanUpdated }: PlanListProps) {
  const c = useCopy();
  const dateFormatter = new Intl.DateTimeFormat(c("en-US", "zh-CN"), {
    timeZone: "America/New_York",
  });
  const [activeTab, setActiveTab] = useState<string>("all");
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const filteredPlans = activeTab === "all" ? plans : plans.filter((p) => p.status === activeTab);

  const handleApprove = async (planId: string) => {
    setActionLoading(planId);
    try {
      const res = await approveTradePlan(planId);
      onPlanUpdated(res.assessment);
    } catch (err: any) {
      alert(err?.message || "Failed to assess plan");
    } finally {
      setActionLoading(null);
    }
  };

  const handleCancel = async (planId: string) => {
    if (!confirm(c("Are you sure you want to cancel this plan?", "确认取消该交易计划？"))) return;
    setActionLoading(planId);
    try {
      await cancelTradePlan(planId);
      onPlanUpdated();
    } catch (err: any) {
      alert(err?.message || "Failed to cancel plan");
    } finally {
      setActionLoading(null);
    }
  };

  const renderActions = (plan: TradePlan) => {
    const isDraft = plan.status === "draft";
    if (!isDraft && plan.status !== "approved") return null;

    const busy = actionLoading === plan.id;
    const approveLabel = c("Approve", "审批");
    const cancelLabel = c("Cancel Plan", "取消计划");

    return (
      <div className="flex items-center justify-end gap-2">
        {isDraft && (
          <Button
            size="sm"
            onClick={() => handleApprove(plan.id)}
            disabled={busy}
            aria-label={approveLabel}
            className="h-[44px] rounded-full px-4 text-xs font-medium lg:h-7 lg:px-2.5"
          >
            {busy ? <RefreshCw className="h-3 w-3 animate-spin" /> : approveLabel}
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          onClick={() => handleCancel(plan.id)}
          disabled={busy}
          className="h-[44px] w-[44px] rounded-full text-muted-foreground hover:text-foreground lg:h-7 lg:w-7"
          aria-label={cancelLabel}
          title={cancelLabel}
        >
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>
    );
  };

  const getStatusBadge = (status: TradePlan["status"]) => {
    switch (status) {
      case "approved":
        return (
          <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-positive/10 px-2 py-0.5 text-xs font-medium lg:text-[0.625rem] text-positive">
            <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
            {c("Approved", "已批准")}
          </span>
        );
      case "blocked":
        return (
          <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-negative/10 px-2 py-0.5 text-xs font-medium lg:text-[0.625rem] text-negative">
            <XCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
            {c("Blocked", "风控拒绝")}
          </span>
        );
      case "review_required":
        return (
          <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-warning-fill/15 px-2 py-0.5 text-xs font-medium lg:text-[0.625rem] text-warning">
            <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
            {c("Needs Review", "待复核")}
          </span>
        );
      case "executed":
      case "open":
        return (
          <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-muted px-2 py-0.5 text-xs font-medium lg:text-[0.625rem] text-foreground">
            <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
            {c("Executed", "已成交")}
          </span>
        );
      default: {
        const label =
          {
            draft: c("Draft", "草稿"),
            validating: c("Validating", "评估中"),
            closed: c("Closed", "已结束"),
            expired: c("Expired", "已过期"),
            cancelled: c("Cancelled", "已取消"),
          }[status] ?? status;
        return (
          <span className="inline-flex items-center whitespace-nowrap rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground lg:text-[0.625rem]">
            {label}
          </span>
        );
      }
    }
  };

  const filterOptions = [
    { value: "all", label: c("All", "全部") },
    { value: "approved", label: c("Approved", "已批准") },
    { value: "blocked", label: c("Blocked", "已拦截") },
    { value: "draft", label: c("Draft", "草稿") },
    { value: "executed", label: c("Executed", "已执行") },
  ];

  return (
    <section className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between px-1">
        <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
          <FileSpreadsheet className="h-4 w-4 text-primary" />
          {c("Managed Trade Plans", "已记录交易计划")}
        </h3>

        {/* Filter pills via SegmentedControl */}
        <div className="min-w-0 w-full sm:w-auto">
          <SegmentedControl
            size="sm"
            label={c("Plan Status Filter", "交易计划状态筛选")}
            value={activeTab}
            onChange={(val) => setActiveTab(val)}
            options={filterOptions}
          />
        </div>
      </div>

      <ListCard className="max-lg:border-0 max-lg:bg-transparent max-lg:p-0 max-lg:shadow-none">
        {loading ? (
          <ListRowsSkeleton label={c("Loading trade plans", "正在加载交易计划")} />
        ) : filteredPlans.length === 0 ? (
          <ListEmptyState
            title={c("No trade plans found", "未找到交易计划")}
            description={c(
              "Submit a plan using the builder above to run pre-trade risk evaluation.",
              "使用上方的表单提交交易计划，风控引擎将自动执行仓位上限与开仓校验。",
            )}
          />
        ) : (
          <>
            <ListRows role="list" className="divide-y divide-border/60 lg:hidden">
              {filteredPlans.map((plan) => (
                <li key={plan.id} className="space-y-3 py-4">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <h4 className="text-base font-semibold text-foreground">{plan.symbol}</h4>
                    {getStatusBadge(plan.status)}
                    <span className="ml-auto whitespace-nowrap text-xs text-muted-foreground">
                      <span className="sr-only">{c("Created", "创建时间")} </span>
                      <time dateTime={plan.created_at}>
                        {dateFormatter.format(new Date(plan.created_at))}
                      </time>
                    </span>
                  </div>
                  <dl className="grid grid-cols-3 gap-x-2 gap-y-3 [overflow-wrap:anywhere]">
                    <PlanMetric label={c("Entry", "入场")}>
                      ${Number(plan.planned_entry).toFixed(2)}
                    </PlanMetric>
                    <PlanMetric label={c("Stop", "止损")} className="text-negative">
                      ${Number(plan.planned_stop).toFixed(2)}
                    </PlanMetric>
                    <PlanMetric label={c("Target", "目标")} className="text-positive">
                      ${Number(plan.planned_target).toFixed(2)}
                    </PlanMetric>
                    <PlanMetric label={c("Shares", "股数")}>{plan.planned_quantity}</PlanMetric>
                    <PlanMetric label={c("Planned Risk", "计划风险")} className="text-negative">
                      ${Number(plan.planned_risk_amount).toFixed(2)}
                    </PlanMetric>
                    <PlanMetric label={c("R:R Ratio", "盈亏比")}>
                      {formatRewardRisk(plan.reward_risk_ratio)}
                    </PlanMetric>
                  </dl>
                  {renderActions(plan)}
                </li>
              ))}
            </ListRows>
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border/50 text-muted-foreground font-medium">
                    <th className="pb-3 px-3">{c("Symbol", "标的")}</th>
                    <th className="pb-3 px-3">{c("Status", "状态")}</th>
                    <th className="pb-3 px-3">
                      {c("Entry / Stop / Target", "入场 / 止损 / 目标")}
                    </th>
                    <th className="pb-3 px-3">{c("Qty", "股数")}</th>
                    <th className="pb-3 px-3">{c("Planned Risk", "计划风险")}</th>
                    <th className="pb-3 px-3">{c("R:R Ratio", "盈亏比")}</th>
                    <th className="pb-3 px-3">{c("Created", "创建时间")}</th>
                    <th className="pb-3 px-3 text-right">{c("Actions", "操作")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40 font-mono">
                  {filteredPlans.map((p) => (
                    <tr key={p.id} className="hover:bg-muted/30 transition-colors">
                      <td className="py-3 px-3 font-semibold text-foreground text-sm tracking-tight">
                        {p.symbol}
                      </td>
                      <td className="py-3 px-3 font-sans">{getStatusBadge(p.status)}</td>
                      <td className="py-3 px-3 text-foreground figure">
                        ${Number(p.planned_entry).toFixed(2)} /{" "}
                        <span className="text-negative">${Number(p.planned_stop).toFixed(2)}</span>{" "}
                        /{" "}
                        <span className="text-positive">
                          ${Number(p.planned_target).toFixed(2)}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-medium text-foreground figure">
                        {p.planned_quantity} shs
                      </td>
                      <td className="py-3 px-3 text-negative font-medium figure">
                        ${Number(p.planned_risk_amount).toFixed(2)}
                      </td>
                      <td className="py-3 px-3 text-foreground font-medium figure">
                        {formatRewardRisk(p.reward_risk_ratio)}
                      </td>
                      <td className="py-3 px-3 text-muted-foreground font-sans text-xs">
                        {dateFormatter.format(new Date(p.created_at))}
                      </td>
                      <td className="py-3 px-3 text-right font-sans">{renderActions(p)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </ListCard>
    </section>
  );
}

function formatRewardRisk(ratio: TradePlan["reward_risk_ratio"]) {
  return ratio != null ? `${Number(ratio).toFixed(1)}R` : "—";
}

function PlanMetric({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("figure mt-0.5 text-sm font-medium text-foreground", className)}>
        {children}
      </dd>
    </div>
  );
}
