import { useText } from "../../lib/i18n";
import { useState } from "react";
import { View } from "react-native";
import { useContentDimensions } from "../../lib/layout";
import { useTheme } from "../../lib/theme";
import {
  amount,
  planPayload,
  validPrices,
  type TradePlan,
  type TradingAccount,
  type RiskAssessment,
  type Signal,
  type Strategy,
  type Sizing,
} from "../../lib/tradeOs";
import { Field, Filters } from "../Content";
import { Button, Copy } from "../UI";
import { Sheet } from "../PaperTrading";
import { Metrics, Panel, Status, row, useTrade, useAction } from "./Shared";

const statuses = {
  approved: "已批准",
  draft: "草稿",
  blocked: "已拦截",
  cancelled: "已取消",
  validating: "审批中",
  open: "持仓中",
  closed: "已平仓",
  expired: "已过期",
  executed: "已执行",
  review_required: "需复核",
};
const fields = {
  symbol: "股票代码",
  entry: "入场价",
  stop: "止损价",
  target: "目标价",
  quantity: "股数",
  reason: "入场理由",
  invalid: "失效条件",
};

function SizingPreview({
  equity,
  entry,
  stop,
  apply,
}: {
  equity: number;
  entry: string;
  stop: string;
  apply: (q: string) => void;
}) {
  const preview = useTrade<Sizing>("/plans/calculate-sizing", {
    account_equity: equity,
    entry_price: Number(entry),
    stop_price: Number(stop),
  });
  const result = preview.data;
  return (
    <>
      <Status request={preview} />
      {result && (
        <>
          <Metrics
            items={[
              ["每股风险", amount(result.risk_per_share)],
              ["风险预算", amount(result.risk_budget)],
              ["最多股数", result.max_allowed_quantity],
              ["预计金额", amount(result.planned_notional)],
            ]}
          />
          <Button
            size="sm"
            disabled={Number(result.max_allowed_quantity) <= 0}
            onPress={() => apply(result.max_allowed_quantity)}
          >
            填入试算股数
          </Button>
        </>
      )}
    </>
  );
}
function Builder({
  account,
  signal,
  busy,
  submit,
}: {
  account: TradingAccount;
  signal: Signal;
  busy: boolean;
  submit: (data: NonNullable<ReturnType<typeof planPayload>>) => void;
}) {
  const text = useText();
  const strategies = useTrade<Strategy[]>("/strategies");
  const [choice, choose] = useState("");
  const strategy = choice || strategies.data?.[0]?.id || "";
  const [data, set] = useState({
    symbol: signal.symbol ?? "",
    entry: signal.entry ?? "",
    stop: signal.stop ?? "",
    target: signal.target ?? "",
    quantity: "",
    reason: "",
    invalid: "",
  });
  const payload = planPayload(account.id, strategy, data);
  const equity = Number(account.initial_equity);
  return (
    <Panel title="新建计划">
      <Status request={strategies} />
      {!!strategies.data?.length && (
        <Filters
          size="sm"
          values={strategies.data.map((s) => [s.id, s.display_name])}
          value={strategy}
          onChange={choose}
        />
      )}
      <View style={{ ...row, alignItems: "flex-start" }}>
        {(Object.keys(fields) as (keyof typeof fields)[]).map((k) => {
          const note = k === "reason" || k === "invalid";
          return (
            <View
              key={k}
              style={{
                flexGrow: 1,
                flexBasis: note ? "46%" : "17%",
                minWidth: note ? 220 : 116,
              }}
            >
              <Field
                label={fields[k]}
                value={data[k]}
                editable={!busy}
                autoCapitalize={k === "symbol" ? "characters" : "none"}
                keyboardType={
                  note || k === "symbol" ? "default" : "decimal-pad"
                }
                placeholder={note ? text("至少三个字符") : undefined}
                onChangeText={(v) => set((old) => ({ ...old, [k]: v }))}
              />
            </View>
          );
        })}
      </View>
      {equity > 0 ? (
        <>
          <Copy muted size={13}>
            按初始权益试算，审批以最新账户状态为准。
          </Copy>
          {validPrices(data.entry, data.stop) ? (
            <SizingPreview
              equity={equity}
              entry={data.entry}
              stop={data.stop}
              apply={(quantity) => set({ ...data, quantity })}
            />
          ) : (
            <Copy muted size={13}>
              止损价必须严格低于入场价。
            </Copy>
          )}
        </>
      ) : (
        <Copy muted>缺少初始权益，无法试算股数。</Copy>
      )}
      <Button
        variant="primary"
        disabled={busy || !payload || strategies.loading || !!strategies.error}
        onPress={() => payload && submit(payload)}
      >
        创建并提交审批
      </Button>
    </Panel>
  );
}
function Decision({ result }: { result: RiskAssessment }) {
  const [more, toggle] = useState(false);
  const t = useTheme();
  const limits = result.calculated_limits;
  const decision = {
    approved: "已批准",
    blocked: "已拦截",
    needs_review: "需复核",
  }[result.decision];
  return (
    <>
      <Copy
        bold
        size={22}
        color={
          result.decision === "approved"
            ? t.chartUp
            : result.decision === "blocked"
              ? t.negative
              : t.warning
        }
      >
        {decision}
      </Copy>
      {limits && (
        <Metrics
          items={[
            ["提交股数", limits.planned_quantity],
            ["最多股数", limits.max_allowed_quantity],
            ["计划风险", amount(limits.planned_risk_amount)],
            ["风险预算", amount(limits.allowed_risk_budget)],
          ]}
        />
      )}
      {result.checks
        .filter((c) => !c.passed || more)
        .map((c, i) => (
          <View key={i} style={{ gap: 5 }}>
            <Copy
              size={14}
              bold
              color={
                c.passed
                  ? t.chartUp
                  : c.severity === "warning"
                    ? t.warning
                    : t.negative
              }
            >
              {c.passed ? "通过" : c.severity === "warning" ? "警告" : "未通过"}{" "}
              · {c.code || c.rule}
            </Copy>
            <Copy size={14} localize={false}>
              {c.message}
            </Copy>
            <Copy muted size={13}>
              提交值 {c.current_value} · 上限或条件 {c.threshold}
            </Copy>
          </View>
        ))}
      <Button size="sm" onPress={() => toggle(!more)}>
        {more ? "收起" : "查看已通过的校验和审计信息"}
      </Button>
      {more && (
        <Copy muted selectable size={12}>
          {result.rule_version} · {result.input_hash}
        </Copy>
      )}
    </>
  );
}
function Details({ id }: { id: string }) {
  const detail = useTrade<TradePlan>("/plans/" + encodeURIComponent(id));
  const p = detail.data;
  return (
    <>
      <Status request={detail} />
      {p && (
        <>
          <Copy bold>
            {p.symbol} · {statuses[p.status]}
          </Copy>
          <Copy muted size={13}>
            入场理由
          </Copy>
          <Copy localize={false}>{p.setup_reason}</Copy>
          <Copy muted size={13}>
            失效条件
          </Copy>
          <Copy localize={false}>{p.invalidation_reason}</Copy>
          {p.expires_at && (
            <Copy muted size={13}>
              到期时间 {p.expires_at}
            </Copy>
          )}
          {p.latest_assessment && <Decision result={p.latest_assessment} />}
        </>
      )}
    </>
  );
}

export function Plans({
  account,
  signal,
  close,
}: {
  account: TradingAccount;
  signal: Signal | null;
  close: () => void;
}) {
  const plans = useTrade<TradePlan[]>(
    "/plans?account_id=" + encodeURIComponent(account.id),
  );
  const [filter, setFilter] = useState("all");
  const [detail, show] = useState("");
  const [cancel, confirm] = useState("");
  const [result, setResult] = useState<RiskAssessment | null>(null);
  const action = useAction();
  const wide = useContentDimensions().width >= 850;
  const t = useTheme();
  const rows = plans.data?.filter(
    (p) => filter === "all" || p.status === filter,
  );
  function approve(
    input: string | NonNullable<ReturnType<typeof planPayload>>,
  ) {
    action.run(async (post) => {
      const id =
        typeof input === "string"
          ? input
          : (await post<TradePlan>("/plans", input)).id;
      if (typeof input !== "string") {
        close();
        setFilter("all");
      }
      try {
        const res = await post<{ assessment: RiskAssessment }>(
          "/plans/" + encodeURIComponent(id) + "/approve",
        );
        setResult(res.assessment);
      } finally {
        plans.refresh();
      }
    });
  }
  const disabled = action.busy || plans.loading || !!plans.error;
  return (
    <>
      {signal && (
        <Builder
          account={account}
          signal={signal}
          busy={action.busy}
          submit={approve}
        />
      )}
      {!!action.error && <Copy color={t.negative}>{action.error}</Copy>}
      <Panel title="交易计划">
        <Filters
          size="sm"
          values={[
            ["all", "全部"],
            ["approved", "已批准"],
            ["blocked", "已拦截"],
            ["draft", "草稿"],
            ["executed", "已执行"],
          ]}
          value={filter}
          onChange={setFilter}
        />
        <Status request={plans} />
        {rows?.length === 0 && <Copy muted>暂无交易计划</Copy>}
        {wide && !!rows?.length && (
          <View style={row}>
            {[
              "股票",
              "入场 / 止损 / 目标",
              "股数",
              "计划风险",
              "状态",
              "操作",
            ].map((v, i) => (
              <View key={v} style={{ flex: [1, 2.5, 0.7, 1, 1, 2.6][i] }}>
                <Copy muted size={12}>
                  {v}
                </Copy>
              </View>
            ))}
          </View>
        )}
        {rows?.map((p) => {
          const controls = (
            <View style={{ ...row, gap: 6 }}>
              {p.status === "draft" && (
                <Button
                  size="sm"
                  disabled={disabled}
                  onPress={() => approve(p.id)}
                >
                  审批
                </Button>
              )}
              {(p.status === "approved" || p.status === "draft") && (
                <Button
                  size="sm"
                  disabled={disabled}
                  onPress={() => confirm(p.id)}
                >
                  取消计划
                </Button>
              )}
            </View>
          );
          const title = (
            <Copy bold role="link" onPress={() => show(p.id)}>
              {p.symbol}
            </Copy>
          );
          const status = (
            <Copy
              size={13}
              color={
                p.status === "blocked"
                  ? t.negative
                  : p.status === "approved"
                    ? t.chartUp
                    : t.text
              }
            >
              {statuses[p.status] ?? p.status}
            </Copy>
          );
          return wide ? (
            <View key={p.id} style={row}>
              <View style={{ flex: 1 }}>{title}</View>
              <View style={{ flex: 2.5 }}>
                <Copy size={13}>
                  {amount(p.planned_entry)} /{" "}
                  <Copy size={13} color={t.negative}>
                    {amount(p.planned_stop)}
                  </Copy>{" "}
                  / {amount(p.planned_target)}
                </Copy>
              </View>
              <View style={{ flex: 0.7 }}>
                <Copy size={13}>{p.planned_quantity}</Copy>
              </View>
              <View style={{ flex: 1 }}>
                <Copy size={13}>{amount(p.planned_risk_amount)}</Copy>
              </View>
              <View style={{ flex: 1 }}>{status}</View>
              <View style={{ flex: 2.6 }}>{controls}</View>
            </View>
          ) : (
            <View key={p.id} style={{ gap: 12 }}>
              <View style={row}>
                {title}
                {status}
              </View>
              <Metrics
                items={[
                  ["入场价", amount(p.planned_entry)],
                  ["止损价", amount(p.planned_stop)],
                  ["目标价", amount(p.planned_target)],
                  ["股数", p.planned_quantity],
                  ["计划风险", amount(p.planned_risk_amount)],
                ]}
              />
              {controls}
            </View>
          );
        })}
      </Panel>
      <Sheet
        title={cancel ? "取消计划" : result ? "风控审批" : "计划详情"}
        visible={!!(detail || result || cancel)}
        onClose={() => {
          show("");
          setResult(null);
          confirm("");
        }}
      >
        {!!detail && <Details id={detail} />}
        {result && <Decision result={result} />}
        {!!cancel && (
          <>
            <Copy>{plans.data?.find((p) => p.id === cancel)?.symbol}</Copy>
            <Button
              disabled={disabled}
              onPress={() => {
                confirm("");
                action.run(async (post) => {
                  try {
                    await post(
                      "/plans/" + encodeURIComponent(cancel) + "/cancel",
                    );
                  } finally {
                    plans.refresh();
                  }
                });
              }}
            >
              确认取消该交易计划？
            </Button>
          </>
        )}
      </Sheet>
    </>
  );
}
