import { useState } from "react";
import { View } from "react-native";
import { useAuth } from "../../state/Auth";
import { usePreferences } from "../../state/Preferences";
import { MODEL_CONFIGS, providerId } from "../../lib/aiModels";
import { apiRequest } from "../../lib/http";
import { useMutation } from "../../lib/useMutation";
import { parsePlan, type PositionPlan } from "../../lib/positionManagement";
import type {
  PortfolioAnalysisResponse,
  PortfolioAnalysisRunItem,
  PositionPlanSuggestion,
} from "../../lib/portfolioAnalysis";
import { percent } from "../../lib/portfolio";
import { Button, Copy, Glass } from "../UI";
import { Filters, Field } from "../Content";
import { Figures, Status, Ticker, usePrivate, line } from "./Shared";

function Generate({
  plan,
  onResult,
}:
  | { plan: PositionPlan; onResult: (result: PositionPlanSuggestion) => void }
  | {
      plan?: undefined;
      onResult: (result: PortfolioAnalysisResponse) => void;
    }) {
  const { locale } = usePreferences();
  const user = useAuth().session!.user.id;
  const providers = usePrivate<{ available_providers: string[] }>(
    "/user-api-keys/available-providers",
  );
  const models = MODEL_CONFIGS.filter((m) =>
    providers.data?.available_providers.includes(providerId[m.provider]),
  );
  const [choice, choose] = useState("");
  const [risk, setRisk] = useState("any");
  const [context, set] = useState("");
  const model = models.find((m) => m.id === choice)?.id ?? models[0]?.id;
  const task = useMutation();
  return (
    <>
      <Status result={providers} />
      {providers.data && !model && (
        <Copy muted>请先在设置中配置模型 API Key。</Copy>
      )}
      {!!model && (
        <>
          <Filters
            size="sm"
            disabled={task.busy}
            value={model}
            values={models.map((m) => [m.id, m.name])}
            onChange={choose}
          />
          {plan && (
            <Filters
              disabled={task.busy}
              size="sm"
              value={risk}
              values={[
                ["any", "不限"],
                ["conservative", "保守"],
                ["balanced", "均衡"],
                ["aggressive", "进取"],
              ]}
              onChange={setRisk}
            />
          )}
          <Field
            label="补充说明（可选）"
            value={context}
            editable={!task.busy}
            maxLength={plan ? 500 : 1000}
            onChangeText={set}
          />
          <Copy size={12} muted>
            使用你自己的模型密钥，可能产生费用。
          </Copy>
          <Button
            disabled={task.busy}
            variant="primary"
            onPress={() =>
              task.run(async (signal) => {
                const options = {
                  signal,
                  expectedUser: user,
                  authenticated: true,
                  method: "POST",
                  timeout: 180000,
                };
                const body = {
                  model,
                  locale,
                  user_context: context.trim() || undefined,
                };
                if (plan)
                  onResult(
                    await apiRequest<PositionPlanSuggestion>(
                      "/portfolio/analysis/position-plan",
                      {
                        ...options,
                        body: {
                          ...body,
                          risk_profile: risk === "any" ? undefined : risk,
                          current_plan: {
                            target_exposure_pct: plan.targetExposurePct,
                            max_position_pct: plan.maxPositionPct,
                          },
                        },
                      },
                    ),
                  );
                else
                  onResult(
                    await apiRequest<PortfolioAnalysisResponse>(
                      "/portfolio/analysis",
                      { ...options, body },
                    ),
                  );
              })
            }
          >
            {task.busy ? "生成中" : plan ? "生成仓位建议" : "生成组合分析"}
          </Button>
          {!!task.error && <Copy>{task.error}</Copy>}
        </>
      )}
    </>
  );
}
export function PlanAdvice({
  plan,
  apply,
}: {
  plan: PositionPlan;
  apply: (p: PositionPlan) => void;
}) {
  const [result, save] = useState<PositionPlanSuggestion>();
  const [confirm, ask] = useState(false);
  return (
    <>
      <Generate
        plan={plan}
        onResult={(r) => {
          save(r);
          ask(false);
        }}
      />
      {result && (
        <>
          <Copy localize={false}>{result.summary}</Copy>
          <Figures
            items={[
              ["目标股票仓位", percent(result.target_exposure_pct)],
              ["单只上限", percent(result.max_position_pct)],
            ]}
          />
          {result.targets.map((r) => (
            <View key={r.symbol} style={{ gap: 5 }}>
              <Copy bold>
                {r.symbol} · {percent(r.current_pct)} → {percent(r.target_pct)}
              </Copy>
              <Copy size={14} localize={false}>
                {r.reason}
              </Copy>
            </View>
          ))}
          <Notes title="风险" items={result.risks} />
          <Notes title="调整步骤" items={result.steps} />
          {confirm ? (
            <View style={line}>
              <Button onPress={() => ask(false)}>取消</Button>
              <Button
                onPress={() =>
                  apply(
                    parsePlan({
                      targetExposurePct: result.target_exposure_pct,
                      maxPositionPct: result.max_position_pct,
                      targets: Object.fromEntries(
                        result.targets
                          .filter((r) => r.target_pct !== null)
                          .map((r) => [r.symbol, r.target_pct]),
                      ),
                    }),
                  )
                }
              >
                确认覆盖本机计划
              </Button>
            </View>
          ) : (
            <Button onPress={() => ask(true)}>应用建议</Button>
          )}
        </>
      )}
    </>
  );
}
function Notes({ title, items }: { title: string; items?: string[] }) {
  if (!items?.length) return null;
  return (
    <View style={{ gap: 8 }}>
      <Copy bold>{title}</Copy>
      {items.map((s, i) => (
        <Copy size={14} localize={false} key={i}>
          {s}
        </Copy>
      ))}
    </View>
  );
}
function Report({ result }: { result: PortfolioAnalysisResponse }) {
  const a = result.overall_analysis,
    s = result.portfolio_suggestions;
  return (
    <Glass clear style={{ padding: 20, gap: 16 }}>
      <Copy muted size={13}>
        {result.model} · {result.analyzed_at}
      </Copy>
      {result.saved === false && <Copy muted>本次分析未保存到历史记录。</Copy>}
      <Copy localize={false} selectable>
        {a.summary}
      </Copy>
      <Figures
        items={[
          ["风险等级", a.risk_level],
          ["分散度评分", a.diversification_score],
          ["分析标的数", result.positions_analyzed],
        ]}
      />
      <Notes title="优势" items={a.strengths} />
      <Notes title="不足" items={a.weaknesses} />
      {result.stock_analyses.map((stock, i) => (
        <View key={i} style={{ gap: 6 }}>
          <Ticker symbol={stock.symbol} />
          <Copy localize={false}>{stock.recommendation}</Copy>
          <Copy size={14} localize={false}>
            {stock.analysis}
          </Copy>
          <Notes title="要点" items={stock.key_points} />
        </View>
      ))}
      <Notes title="再平衡" items={s.rebalancing} />
      <Notes title="风险管理" items={s.risk_management} />
      <Notes title="机会" items={s.opportunities} />
      <Notes title="税务事项" items={s.tax_considerations} />
    </Glass>
  );
}
function Saved({ id }: { id: string }) {
  const report = usePrivate<PortfolioAnalysisResponse>(
    "/portfolio/analysis/runs/" + encodeURIComponent(id),
  );
  return report.data ? (
    <Report result={report.data} />
  ) : (
    <Status result={report} />
  );
}
export function Insights() {
  const history = usePrivate<{ items: PortfolioAnalysisRunItem[] }>(
    "/portfolio/analysis/runs?limit=20",
  );
  const [selected, show] = useState<string | PortfolioAnalysisResponse>();
  return (
    <>
      <Glass clear style={{ padding: 20, gap: 14 }}>
        <Copy bold size={18}>
          AI 洞察
        </Copy>
        <Generate
          onResult={(result) => {
            show(result);
            history.refresh();
          }}
        />
      </Glass>
      {selected !== undefined &&
        (typeof selected === "string" ? (
          <Saved id={selected} />
        ) : (
          <Report result={selected} />
        ))}
      <Glass clear style={{ padding: 20, gap: 14 }}>
        <Copy bold size={18}>
          历史分析
        </Copy>
        <Status result={history} />
        {history.data?.items.length === 0 && <Copy muted>暂无分析记录</Copy>}
        {history.data?.items.map((r) => (
          <View key={r.id} style={{ gap: 6 }}>
            <Copy role="link" bold onPress={() => show(r.id)}>
              {r.created_at} · {r.model_id}
            </Copy>
            <Copy size={14} localize={false} lines={3}>
              {r.summary}
            </Copy>
          </View>
        ))}
      </Glass>
    </>
  );
}
