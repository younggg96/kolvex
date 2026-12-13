import { useText } from "../../lib/i18n";
import { useState } from "react";
import { View } from "react-native";
import { File } from "expo-file-system";
import {
  amount,
  type TradingAccount,
  type AccountAnalytics,
  type EquitySnapshot,
  type JournalEntry,
} from "../../lib/tradeOs";
import { Button, Copy } from "../UI";
import { Field, Filters } from "../Content";
import { Metrics, Panel, Status, row, useTrade, useAction } from "./Shared";

export function Accounts({
  account,
  created,
}: {
  account?: TradingAccount;
  created: (id: string) => void;
}) {
  const [name, setName] = useState("");
  const [broker, setBroker] = useState("robinhood");
  const [initial, setInitial] = useState("");
  const action = useAction();
  return (
    <>
      {account && (
        <>
          <Equity id={account.id} />
          <Imports account={account} />
        </>
      )}
      <Panel title="创建交易账户">
        <Filters
          size="sm"
          values={[
            ["robinhood", "Robinhood"],
            ["manual", "手动"],
            ["ibkr", "IBKR"],
            ["schwab", "Schwab"],
          ]}
          value={broker}
          onChange={setBroker}
        />
        <View style={row}>
          <View style={{ flexGrow: 1, minWidth: 180 }}>
            <Field
              label="账户名称"
              maxLength={100}
              value={name}
              onChangeText={setName}
            />
          </View>
          <View style={{ flexGrow: 1, minWidth: 180 }}>
            <Field
              label="初始权益（美元）"
              keyboardType="decimal-pad"
              value={initial}
              onChangeText={setInitial}
            />
          </View>
        </View>
        {!!action.error && <Copy>{action.error}</Copy>}
        <Button
          disabled={
            action.busy ||
            !name.trim() ||
            (!!initial && !(Number.isFinite(+initial) && +initial > 0))
          }
          onPress={() =>
            action.run(async (post) => {
              const next = await post<TradingAccount>("/accounts", {
                account_name: name.trim(),
                broker,
                account_type: "manual",
                initial_equity: initial ? Number(initial) : null,
                execution_capability: "manual",
              });
              setName("");
              setInitial("");
              created(next.id);
            })
          }
        >
          创建账户
        </Button>
      </Panel>
    </>
  );
}
function Equity({ id }: { id: string }) {
  const text = useText();
  const values = useTrade<EquitySnapshot[]>("/equity/" + id + "/history");
  const action = useAction();
  const [net, set] = useState("");
  return (
    <Panel title="权益快照">
      <View style={row}>
        <View style={{ flexGrow: 1, minWidth: 165 }}>
          <Field
            label="账户净值（美元）"
            placeholder={text("账户净值（美元）")}
            hideLabel
            keyboardType="decimal-pad"
            value={net}
            onChangeText={set}
          />
        </View>
        <Button
          disabled={action.busy || !Number.isFinite(+net) || +net <= 0}
          onPress={() =>
            action.run(async (post) => {
              await post("/equity/" + id + "/snapshots", {
                net_liquidation_value: +net,
              });
              set("");
              values.refresh();
            })
          }
        >
          记录快照
        </Button>
      </View>
      {!!action.error && <Copy>{action.error}</Copy>}
      <Status request={values} />
      {values.data?.map((v) => (
        <Copy key={v.id} size={14}>
          {v.snapshot_at} · {amount(v.net_liquidation_value)}
        </Copy>
      ))}
    </Panel>
  );
}
function Imports({ account }: { account: TradingAccount }) {
  const batches = useTrade<
    {
      id: string;
      file_name: string;
      status: string;
      imported_count: number;
      duplicate_count: number;
      error_count: number;
    }[]
  >("/imports/batches/" + account.id);
  const issues = useTrade<
    { id: string; description: string; resolution: string }[]
  >("/imports/issues/" + account.id);
  const action = useAction();
  const [file, setFile] = useState<File>();
  const [summary, save] = useState<{
    imported_executions_count: number;
    duplicate_executions_count: number;
    issues_count: number;
  }>();
  return (
    <Panel title="导入成交">
      <Copy muted size={13} localize={false}>
        {account.account_name} · {account.broker}
      </Copy>
      <View style={row}>
        <Button
          disabled={action.busy}
          onPress={() =>
            action.run(async () => {
              const pick = await File.pickFileAsync({ mimeTypes: "text/csv" });
              if (!pick.canceled) {
                setFile(pick.result);
                save(undefined);
              }
            })
          }
        >
          选择 Robinhood CSV
        </Button>
        {file && (
          <>
            <Copy localize={false}>{file.name}</Copy>
            <Button
              disabled={action.busy}
              onPress={() =>
                action.run(async (post) => {
                  const form = new FormData();
                  form.append("file", {
                    uri: file.uri,
                    name: file.name,
                    type: "text/csv",
                  } as unknown as Blob);
                  save(
                    await post<NonNullable<typeof summary>>(
                      "/imports/robinhood-csv/" + account.id,
                      form,
                    ),
                  );
                  setFile(undefined);
                  batches.refresh();
                  issues.refresh();
                })
              }
            >
              确认导入
            </Button>
          </>
        )}
      </View>
      {!!action.error && <Copy>{action.error}</Copy>}
      {!!summary && (
        <Metrics
          items={[
            ["已导入", summary.imported_executions_count],
            ["重复", summary.duplicate_executions_count],
            ["对账问题", summary.issues_count],
          ]}
        />
      )}
      <Status request={batches} />
      {batches.data?.map((b) => (
        <Copy key={b.id} size={13}>
          {b.file_name} · {b.status} · 已导入 {b.imported_count} · 重复{" "}
          {b.duplicate_count} · 错误 {b.error_count}
        </Copy>
      ))}
      <Status request={issues} />
      {issues.data?.map((i) => (
        <Copy key={i.id} size={14} localize={false}>
          {i.resolution} · {i.description}
        </Copy>
      ))}
    </Panel>
  );
}
export function Journal({ id }: { id: string }) {
  const journal = useTrade<JournalEntry[]>("/journal/" + id);
  const [edit, set] = useState("");
  return (
    <Panel title="交易复盘">
      <Status request={journal} />
      {journal.data?.length === 0 && <Copy muted>暂无成交记录</Copy>}
      {journal.data?.map((j) => (
        <View key={j.trade_group_id} style={{ gap: 12 }}>
          <View style={row}>
            <Copy bold>{j.symbol}</Copy>
            <Copy size={13}>{j.planned ? "计划内" : "计划外"}</Copy>
            <Copy muted size={13}>
              {j.opened_at}
            </Copy>
            <Button
              size="sm"
              onPress={() =>
                set(edit === j.trade_group_id ? "" : j.trade_group_id)
              }
            >
              {edit === j.trade_group_id ? "收起" : "复盘"}
            </Button>
          </View>
          <Metrics
            items={[
              ["平均成本", amount(j.average_cost)],
              ["剩余股数", j.remaining_quantity],
              ["已实现盈亏", amount(j.realized_pnl)],
              ["实际 R", amount(j.realized_r, "R")],
            ]}
          />
          {edit === j.trade_group_id && (
            <Review
              entry={j}
              done={() => {
                set("");
                journal.refresh();
              }}
            />
          )}
        </View>
      ))}
    </Panel>
  );
}
function Review({ entry, done }: { entry: JournalEntry; done: () => void }) {
  const r = entry.review;
  const [rating, rate] = useState<string>(r?.execution_rating || "good");
  const [score, setScore] = useState(String(r?.discipline_score ?? 5));
  const [tags, setTags] = useState(r?.mistake_tags?.join(", ") || "");
  const [notes, setNotes] = useState(r?.notes || "");
  const action = useAction();
  return (
    <>
      <Filters
        size="sm"
        values={[
          ["excellent", "优秀"],
          ["good", "良好"],
          ["fair", "一般"],
          ["poor", "较差"],
        ]}
        value={rating}
        onChange={rate}
      />
      <Copy muted size={13}>
        纪律评分
      </Copy>
      <Filters
        size="sm"
        values={["1", "2", "3", "4", "5"].map((s) => [s, s])}
        value={score}
        onChange={setScore}
      />
      <Field label="错误标签（逗号分隔）" value={tags} onChangeText={setTags} />
      <Field label="复盘笔记" multiline value={notes} onChangeText={setNotes} />
      {!!r?.ai_review && (
        <Copy localize={false} size={14}>
          {r.ai_review}
        </Copy>
      )}
      {!!action.error && <Copy>{action.error}</Copy>}
      <Button
        disabled={action.busy}
        onPress={() =>
          action.run(async (post) => {
            await post("/journal/review", {
              trade_group_id: entry.trade_group_id,
              execution_rating: rating,
              discipline_score: Number(score),
              mistake_tags: tags
                .split(/[,，]/)
                .map((x) => x.trim())
                .filter(Boolean),
              notes,
            });
            done();
          })
        }
      >
        保存复盘
      </Button>
    </>
  );
}
export function Stats({ id }: { id: string }) {
  const report = useTrade<AccountAnalytics>("/analytics/" + id);
  const s = report.data;
  return (
    <Panel title="交易统计">
      <Status request={report} />
      {s && (
        <>
          <Metrics
            items={[
              ["已平仓", s.total_closed_trades],
              ["胜率", amount(s.win_rate_pct, "%")],
              ["净盈亏", amount(s.net_realized_pnl)],
              ["期望值", amount(s.expectancy_r, "R")],
              ["计划覆盖率", amount(s.plan_coverage_pct, "%")],
              ["计划外", s.outside_plan_count],
              ["盈亏因子", amount(s.profit_factor)],
              ["平均盈利", amount(s.average_win_pnl)],
              ["平均亏损", amount(s.average_loss_pnl)],
            ]}
          />
          <Copy bold>R 分布</Copy>
          <Metrics
            items={[
              ["< −2R", s.r_distribution.loss_gt_2r],
              ["−2R ~ −1R", s.r_distribution.loss_1_to_2r],
              ["−1R ~ 0", s.r_distribution.loss_0_to_1r],
              ["0 ~ 1R", s.r_distribution.win_0_to_1r],
              ["1R ~ 2R", s.r_distribution.win_1_to_2r],
              ["2R ~ 3R", s.r_distribution.win_2_to_3r],
              ["> 3R", s.r_distribution.win_gt_3r],
            ]}
          />
          {Object.entries(s.mistake_tag_counts).map(([tag, n]) => (
            <Copy key={tag} localize={false}>
              {tag} · {n}
            </Copy>
          ))}
        </>
      )}
    </Panel>
  );
}
