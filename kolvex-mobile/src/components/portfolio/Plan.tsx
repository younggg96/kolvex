import { useState, useEffect, useRef } from "react";
import { View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  applyPreset,
  buildPositionRows,
  checkPlan,
  EMPTY_PLAN,
  exposureAdjustment,
  matchingPreset,
  parsePctInput,
  parsePlan,
  PLAN_STORAGE_PREFIX,
  proportionalTargets,
  summarizeExposure,
  targetsTotal,
  type PositionPlan,
  type PlanPresetId,
} from "../../lib/positionManagement";
import { money, percent, type Account } from "../../lib/portfolio";
import { withSign } from "../../lib/format";
import { useTheme } from "../../lib/theme";
import { useContentDimensions } from "../../lib/layout";
import { useAuth } from "../../state/Auth";
import { Field, Filters } from "../Content";
import { Button, Copy, Glass, Skeleton } from "../UI";
import { Figures, line, Ticker } from "./Shared";
import { PlanAdvice } from "./Insights";

const presets = [
  ["conservative", "保守"],
  ["balanced", "均衡"],
  ["aggressive", "进取"],
] as const;
function PercentInput({
  label,
  value,
  max = 100,
  compact = false,
  onCommit,
}: {
  label: string;
  value: number | null;
  max?: number;
  compact?: boolean;
  onCommit: (v: number | null) => void;
}) {
  const formatted = value === null ? "" : String(value);
  const [draft, set] = useState<string>();
  const input = draft ?? formatted;
  const parsed = parsePctInput(input, max);
  return (
    <Field
      label={label}
      hideLabel={compact}
      value={input}
      placeholder="—"
      keyboardType="decimal-pad"
      onChangeText={(text) => {
        set(text);
        const next = parsePctInput(text, max);
        if (next !== undefined) onCommit(next);
      }}
      onBlur={() => set(undefined)}
      error={parsed === undefined ? "百分比超出范围" : undefined}
      trailing={
        <View style={{ paddingRight: 8 }}>
          <Copy muted>%</Copy>
        </View>
      }
    />
  );
}
export function Plan({ accounts }: { accounts: Account[] }) {
  const user = useAuth().session!.user.id;
  const key = PLAN_STORAGE_PREFIX + user;
  const [plan, setPlan] = useState<PositionPlan>();
  const [storageError, failed] = useState(false);
  const latest = useRef(EMPTY_PLAN);
  const [advice, show] = useState(false);
  const t = useTheme();
  const wide = useContentDimensions().width >= 755;
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(key)
      .then((raw) => {
        if (active) {
          latest.current = parsePlan(raw ? JSON.parse(raw) : null);
          setPlan(latest.current);
        }
      })
      .catch(() => {
        if (active) {
          failed(true);
          setPlan(EMPTY_PLAN);
        }
      });
    return () => {
      active = false;
    };
  }, [key]);
  function update(change: (p: PositionPlan) => PositionPlan) {
    const next = change(latest.current);
    latest.current = next;
    setPlan(next);
    void AsyncStorage.setItem(key, JSON.stringify(next)).catch(() =>
      failed(true),
    );
  }
  if (!plan) return <Skeleton height={110} />;
  const summary = summarizeExposure(accounts);
  const rows = buildPositionRows(accounts, summary.netValue, plan);
  const check = checkPlan(summary, rows);
  const total = targetsTotal(
    plan,
    rows.map((r) => r.symbol),
  );
  const missing = accounts.some(
    (a) =>
      !Number.isFinite(a.cash_balance) ||
      a.portfolio_positions?.some(
        (p) =>
          !p.is_hidden &&
          (!Number.isFinite(p.price) || !Number.isFinite(p.units)),
      ),
  );
  const canPlan = summary.netValue > 0 && !missing;
  return (
    <>
      <Glass clear style={{ padding: 18, gap: 16 }}>
        <Copy bold size={19}>
          仓位管理
        </Copy>
        <Copy muted size={13}>
          仅在本机保存计划，不会下单。隐藏的持仓不参与计算。
        </Copy>
        {storageError && (
          <Copy color={t.warning}>无法读写本地计划，请检查设备存储。</Copy>
        )}
        {missing ? (
          <Copy color={t.warning}>
            缺少价格、数量或现金余额，无法计算目标差额。
          </Copy>
        ) : (
          <>
            <Figures
              items={[
                ["净资产", money(summary.netValue)],
                ["证券市值", money(summary.securitiesValue)],
                ["现金余额", money(summary.cash)],
                ["股票仓位", percent(summary.exposurePct)],
              ]}
            />
            <Figures
              items={[
                ["融资占比", percent(check.marginPct)],
                [
                  "最大持仓",
                  check.largest
                    ? check.largest.symbol +
                      " · " +
                      percent(check.largest.weightPct)
                    : "—",
                ],
                ["前五大占多头", percent(check.top5Pct)],
                ["标的数量", check.holdings],
              ]}
            />
            {summary.netValue <= 0 && (
              <Copy muted>净资产须为正数才能制定计划。</Copy>
            )}
          </>
        )}
      </Glass>
      {canPlan && (
        <>
          <Glass clear style={{ padding: 18, gap: 16 }}>
            <View style={{ ...line, justifyContent: "space-between" }}>
              <Filters
                size="sm"
                values={[...presets, ["custom", "自定义"]]}
                value={matchingPreset(plan) ?? "custom"}
                onChange={(v) => {
                  if (v !== "custom")
                    update((p) => applyPreset(p, v as PlanPresetId));
                }}
              />
              <Button size="sm" onPress={() => show(!advice)} selected={advice}>
                AI 仓位建议
              </Button>
            </View>
            {advice && (
              <PlanAdvice
                plan={plan}
                apply={(next) => {
                  update(() => next);
                  show(false);
                }}
              />
            )}
            <View style={{ ...line, alignItems: "flex-end" }}>
              <View style={{ flexGrow: 1, minWidth: 135 }}>
                <PercentInput
                  label="目标股票仓位"
                  max={300}
                  value={plan.targetExposurePct}
                  onCommit={(v) =>
                    update((p) => ({ ...p, targetExposurePct: v }))
                  }
                />
              </View>
              <View style={{ flexGrow: 1, minWidth: 135 }}>
                <PercentInput
                  label="单只上限"
                  value={plan.maxPositionPct}
                  onCommit={(v) => update((p) => ({ ...p, maxPositionPct: v }))}
                />
              </View>
              <Button
                disabled={plan.targetExposurePct === null}
                onPress={() =>
                  update((p) =>
                    p.targetExposurePct === null
                      ? p
                      : {
                          ...p,
                          targets: proportionalTargets(
                            rows,
                            p.targetExposurePct,
                            p.maxPositionPct,
                          ),
                        },
                  )
                }
              >
                按当前比例分配
              </Button>
            </View>
            <Figures
              items={[
                ["目标合计", percent(total)],
                [
                  "未分配比例",
                  percent(
                    plan.targetExposurePct === null
                      ? null
                      : Math.max(0, plan.targetExposurePct - total),
                  ),
                ],
                ["仓位差额", money(exposureAdjustment(summary, plan), true)],
              ]}
            />
            {plan.targetExposurePct !== null &&
              plan.maxPositionPct !== null &&
              plan.targetExposurePct >
                plan.maxPositionPct * rows.filter((r) => r.value > 0).length +
                  0.005 &&
              total < plan.targetExposurePct && (
                <Copy muted size={13}>
                  按当前单只上限分配，现有多头无法覆盖目标股票仓位。
                </Copy>
              )}
            {plan.targetExposurePct !== null &&
              total > plan.targetExposurePct + 0.005 && (
                <Copy color={t.warning}>各标的目标合计超过目标股票仓位。</Copy>
              )}
          </Glass>
          <Glass clear style={{ padding: 18, gap: 18 }}>
            <Copy muted size={13}>
              差额为正表示增加，为负表示减少。股数按正股价格向零取整。
            </Copy>
            {wide && (
              <View style={line}>
                {[
                  "标的",
                  "市值",
                  "当前占比",
                  "目标占比",
                  "差额",
                  "股数差额",
                ].map((k) => (
                  <View key={k} style={{ flex: 1 }}>
                    <Copy size={12} muted>
                      {k}
                    </Copy>
                  </View>
                ))}
              </View>
            )}
            {rows.map((r) => {
              const title = (
                <View style={{ gap: 3 }}>
                  <Ticker symbol={r.symbol} />
                  {r.hasOptions && (
                    <Copy size={12} muted>
                      含期权
                    </Copy>
                  )}
                  {r.overCap && (
                    <Copy size={12} color={t.warning}>
                      超过上限
                    </Copy>
                  )}
                </View>
              );
              const field = (
                <PercentInput
                  compact={wide}
                  label="目标占比"
                  value={r.targetPct}
                  onCommit={(v) =>
                    update((p) => {
                      const targets = { ...p.targets };
                      if (v === null) delete targets[r.symbol];
                      else targets[r.symbol] = v;
                      return { ...p, targets };
                    })
                  }
                />
              );
              const shares =
                r.deltaShares === null ? "—" : withSign(r.deltaShares, String);
              return wide ? (
                <View key={r.symbol} style={line}>
                  {[
                    title,
                    money(r.value),
                    percent(r.weightPct),
                    field,
                    money(r.deltaValue, true),
                    shares,
                  ].map((v, i) => (
                    <View key={i} style={{ flex: 1 }}>
                      {typeof v === "string" ? <Copy size={13}>{v}</Copy> : v}
                    </View>
                  ))}
                </View>
              ) : (
                <View key={r.symbol} style={{ gap: 10 }}>
                  <View style={{ ...line, justifyContent: "space-between" }}>
                    {title}
                    <View style={{ width: 125 }}>{field}</View>
                  </View>
                  <Figures
                    items={[
                      ["市值", money(r.value)],
                      ["当前占比", percent(r.weightPct)],
                      ["差额", money(r.deltaValue, true)],
                      ["股数差额", shares],
                    ]}
                  />
                </View>
              );
            })}
          </Glass>
        </>
      )}
    </>
  );
}
