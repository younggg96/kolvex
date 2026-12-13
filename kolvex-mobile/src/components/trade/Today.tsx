import {
  DEFAULT_SORT,
  nextSort,
  scannerResults,
  relativeStrength,
  scannerReason,
  stopDistance,
  pullbackLabel,
  SIGNALS,
} from "../../lib/scannerResults";
import { useTheme } from "../../lib/theme";
import { useText } from "../../lib/i18n";
import { useState } from "react";
import { View } from "react-native";
import {
  amount,
  entryStatus,
  type AccountRiskState,
  type MarketRegimeResponse,
  type PortfolioRiskSummary,
  type ScannerRunResponse,
  type Signal,
  type TradingAccount,
  type BacktestResult,
  type Strategy,
} from "../../lib/tradeOs";
import { Button, Copy } from "../UI";
import { Field, Filters } from "../Content";
import { Metrics, Panel, row, Status, useAction, useTrade } from "./Shared";

type TodayProps = { account?: TradingAccount; create: (s: Signal) => void };
export function Today({ account, create }: TodayProps) {
  const market = useTrade<MarketRegimeResponse>("/market/regime");
  const m = market.error ? undefined : market.data;
  const [expanded, expand] = useState(false);
  return (
    <>
      <Panel>
        <Status request={market} />
        {m && (
          <Copy muted bold size={14}>
            {
              {
                risk_on: "进攻",
                risk_off: "防守",
                cautious: "谨慎",
                unknown: "未知",
              }[m.regime]
            }
          </Copy>
        )}
        {account ? (
          <Headline id={account.id} market={m} />
        ) : (
          <Copy muted>请选择交易账户</Copy>
        )}
        {m && (
          <>
            <Metrics
              items={[
                ["单笔风险", amount(m.effective_risk_pct, "%", 100)],
                ["最多持仓", m.max_positions],
                ["合计止损风险", amount(m.max_open_risk_pct, "%", 100)],
                ["依据收盘日", m.data_as_of],
              ]}
            />
            <Button size="sm" onPress={() => expand(!expanded)}>
              {expanded ? "收起" : "市场详情"}
            </Button>
            {expanded && (
              <>
                <Copy size={14} localize={false}>
                  {m.summary}
                </Copy>
                {[m.spy, m.qqq].map(
                  (b) =>
                    b && (
                      <View key={b.symbol} style={{ gap: 8 }}>
                        <Copy bold>
                          {b.symbol} · {b.last_bar_date ?? "—"}
                        </Copy>
                        <Metrics
                          items={[
                            ["现价", amount(b.price)],
                            ["SMA50", amount(b.sma50)],
                            ["SMA200", amount(b.sma200)],
                            ["Δ SMA200", amount(b.distance_to_sma200_pct, "%")],
                          ]}
                        />
                      </View>
                    ),
                )}
                {m.conditions.map((c) => (
                  <Copy key={c.code} size={13}>
                    {c.passed ? "通过" : "未通过"} · {c.code}
                  </Copy>
                ))}
              </>
            )}
          </>
        )}
      </Panel>
      {account && <Portfolio id={account.id} />}
      <Scanner create={create} />
    </>
  );
}
function Headline({
  id,
  market,
}: {
  id: string;
  market?: MarketRegimeResponse;
}) {
  const risk = useTrade<AccountRiskState>("/risk/state/" + id);
  return (
    <>
      <Status request={risk} />
      {!risk.loading && (
        <Copy bold size={23}>
          {entryStatus(market, risk.error ? undefined : risk.data)}
        </Copy>
      )}
      {!!risk.data?.reason && (
        <Copy size={13} muted localize={false}>
          {risk.data.reason}
        </Copy>
      )}
    </>
  );
}
function Portfolio({ id }: { id: string }) {
  const summary = useTrade<PortfolioRiskSummary>(
    "/portfolio/risk-summary/" + id,
  );
  const dd = useTrade<{ current_drawdown_pct: string }>(
    "/portfolio/drawdown/" + id,
  );
  const s = summary.data;
  return (
    <Panel title="账户风险">
      <Status request={summary} />
      <Status request={dd} />
      {s && (
        <Metrics
          items={[
            ["账户权益", amount(s.account_equity)],
            ["持仓数量", s.position_count],
            ["持仓风险", amount(s.portfolio_risk_pct, "%")],
            ["当前回撤", amount(dd.data?.current_drawdown_pct, "%")],
            ["总敞口", amount(s.total_exposure)],
            ["敞口占比", amount(s.portfolio_exposure_pct, "%")],
            ["合计止损风险", amount(s.total_open_risk)],
          ]}
        />
      )}
    </Panel>
  );
}
const labels = {
  SIGNAL_CONFIRMED: "信号确认",
  ENTRY_PENDING: "等待入场",
  INELIGIBLE: "不符合条件",
  TREND_VALID: "趋势有效",
  PULLBACK_ACTIVE: "回调中",
  TRIGGERED: "已触发",
  EXPIRED: "已过期",
  INVALIDATED: "已失效",
  BLOCKED: "已拦截",
};
function Scanner({ create }: Pick<TodayProps, "create">) {
  const logics = useTrade<{ key: string; name: string }[]>("/scanner/logics");
  const [logic, select] = useState("default");
  return (
    <Panel title="机会扫描">
      <Status request={logics} />
      {!!logics.data?.length && (
        <Filters
          size="sm"
          values={logics.data.map((l) => [l.key, l.name])}
          value={logic}
          onChange={select}
        />
      )}
      <Results key={logic} logic={logic} create={create} />
    </Panel>
  );
}
function Results({
  logic,
  create,
}: {
  logic: string;
  create: TodayProps["create"];
}) {
  const text = useText();
  const t = useTheme();
  const latest = useTrade<ScannerRunResponse | null>(
    "/scanner/latest?logic=" + encodeURIComponent(logic),
  );
  const [manual, save] = useState<ScannerRunResponse>();
  const run = manual ?? latest.data;
  const [query, search] = useState("");
  const [limit, setLimit] = useState(25);
  const [filter, change] = useState("signals");
  const action = useAction();
  const [source, setSource] = useState("all");
  const [sort, setSort] = useState(DEFAULT_SORT);
  const { counts, rows } = scannerResults(
    run?.candidates ?? [],
    source,
    filter,
    query,
    sort,
  );
  const names: Record<string, string> = {
    youtube: text("YouTube 热议"),
    reddit: text("Reddit 热榜"),
    etf: "ETF",
    core: text("核心"),
    sector: text("行业"),
    manual: text("手动"),
  };
  const reset = (set: (v: string) => void) => (value: string) => {
    set(value);
    setLimit(25);
  };
  return (
    <>
      <View style={{ ...row, justifyContent: "space-between" }}>
        <Filters
          size="sm"
          values={[
            ["signals", text("信号") + " " + counts.signals],
            ["watch", text("观察") + " " + counts.watch],
            ["all", text("全部") + " " + counts.all],
          ]}
          value={filter}
          onChange={reset(change)}
        />
        <View style={{ minWidth: 140, flexGrow: 1, maxWidth: 260 }}>
          <Field
            label="搜索股票"
            placeholder={text("搜索股票")}
            hideLabel
            value={query}
            onChangeText={reset(search)}
          />
        </View>
        <Button
          size="sm"
          disabled={action.busy}
          onPress={() =>
            action.run(async (post) =>
              save(
                await post<ScannerRunResponse>("/scanner/run", {
                  logic,
                  save_to_db: true,
                }),
              ),
            )
          }
        >
          {action.busy ? "扫描中" : "运行扫描"}
        </Button>
      </View>
      <View style={row}>
        <Filters
          size="sm"
          values={[
            ["all", "全部来源"],
            ["youtube", "YouTube"],
            ["reddit", "Reddit"],
            ["etf", "ETF"],
            ["stocks", "个股"],
          ]}
          value={source}
          onChange={reset(setSource)}
        />
      </View>
      {!manual && <Status request={latest} />}
      {!!action.error && <Copy>{action.error}</Copy>}
      {run === null && <Copy muted>暂无扫描记录</Copy>}
      {run && (
        <>
          <Copy size={13} muted>
            {run.run_at} · 已扫描 {run.total_scanned} · 信号{" "}
            {run.candidates_count}
          </Copy>
          {!!run.failed_symbols?.length && (
            <Copy muted>扫描失败 {run.failed_symbols.join(", ")}</Copy>
          )}
          <View style={row}>
            {(
              [
                ["symbol", "股票"],
                ["status", "状态"],
                ["rs", "相对 SPY"],
                ["pullback", "回调"],
              ] as const
            ).map(([key, name]) => (
              <Button
                key={key}
                size="sm"
                selected={sort.key === key}
                onPress={() => {
                  setSort(nextSort(sort, key));
                  setLimit(25);
                }}
              >
                {text(name)}
                {sort.key === key ? (sort.dir === "asc" ? " ↑" : " ↓") : ""}
              </Button>
            ))}
          </View>
          {rows.length === 0 && <Copy muted>暂无匹配结果</Copy>}
          {rows.slice(0, limit).map((c) => (
            <View key={c.symbol} style={row}>
              <View style={{ minWidth: 110 }}>
                <Copy bold>{c.symbol}</Copy>
                {!!c.sources?.length && (
                  <Copy size={12} muted localize={false}>
                    {c.sources.map((k) => names[k] ?? k).join(" · ")}
                  </Copy>
                )}
                <Copy muted size={13}>
                  {labels[c.status]}
                </Copy>
              </View>
              <View
                style={{ flexGrow: 1, flexBasis: 380, flexShrink: 1, gap: 5 }}
              >
                <Metrics
                  compact
                  items={[
                    ["相对 SPY", relativeStrength(c)],
                    ["回调", pullbackLabel(c, text("天"))],
                    ["现价", amount(c.current_price)],
                    ...(c.suggested_entry
                      ? ([
                          ["入场价", amount(c.suggested_entry)],
                          [
                            "止损价",
                            amount(c.suggested_stop) + stopDistance(c),
                          ],
                          ["目标价", amount(c.suggested_target)],
                        ] as [string, string][])
                      : []),
                  ]}
                />
                {!!c.status_reason && !SIGNALS.has(c.status) && (
                  <Copy muted size={13}>
                    {scannerReason(c.status_reason)}
                  </Copy>
                )}
                {!!c.suggested_entry &&
                  !!c.earnings_status &&
                  c.earnings_status !== "not_applicable" && (
                    <Copy
                      size={13}
                      color={
                        c.earnings_status === "clear" ? t.secondary : t.warning
                      }
                    >
                      下次财报 {c.earnings_date || text("未知")}
                    </Copy>
                  )}
              </View>
              {SIGNALS.has(c.status) && (
                <Button
                  size="sm"
                  onPress={() =>
                    create({
                      symbol: c.symbol,
                      entry: c.suggested_entry,
                      stop: c.suggested_stop,
                      target: c.suggested_target,
                    })
                  }
                >
                  生成计划
                </Button>
              )}
            </View>
          ))}
          {rows.length > limit && (
            <Button onPress={() => setLimit(limit + 25)}>加载更多</Button>
          )}
        </>
      )}
    </>
  );
}
export function StrategyView() {
  const text = useText();
  const strategies = useTrade<Strategy[]>("/strategies");
  const [symbol, setSymbol] = useState("");
  const [period, setPeriod] = useState("2y");
  const [filter, setFilter] = useState("on");
  const [result, save] = useState<BacktestResult>();
  const action = useAction();
  const s = result?.summary;
  return (
    <>
      <Panel title="单股回测">
        <View style={row}>
          <View style={{ minWidth: 155, flexGrow: 1, maxWidth: 300 }}>
            <Field
              label="股票代码"
              hideLabel
              placeholder={text("股票代码")}
              value={symbol}
              onChangeText={setSymbol}
            />
          </View>
          <Filters
            size="sm"
            values={[
              ["1y", "1Y"],
              ["2y", "2Y"],
              ["5y", "5Y"],
            ]}
            value={period}
            onChange={setPeriod}
          />
          <Filters
            size="sm"
            values={[
              ["on", "市场过滤"],
              ["off", "不过滤"],
            ]}
            value={filter}
            onChange={setFilter}
          />
          <Button
            size="sm"
            variant="primary"
            block={false}
            disabled={!symbol.trim() || action.busy}
            onPress={() =>
              action.run(async (post) => {
                save(undefined);
                save(
                  await post<BacktestResult>("/backtests/run", {
                    symbol: symbol.trim().toUpperCase(),
                    period,
                    use_market_filter: filter === "on",
                  }),
                );
              })
            }
          >
            {action.busy ? "回测中" : "运行回测"}
          </Button>
        </View>
        {!!(action.error || result?.error) && (
          <Copy>{action.error || result?.error}</Copy>
        )}
        {s && (
          <>
            <Copy bold>{s.symbol}</Copy>
            <Metrics
              items={[
                ["总收益率", amount(s.total_return_pct, "%")],
                ["最大回撤", amount(s.max_drawdown_pct, "%")],
                ["交易次数", s.total_trades],
                ["胜率", amount(s.win_rate_pct, "%")],
                ["净盈亏", amount(s.net_pnl)],
                ["盈亏因子", amount(s.profit_factor)],
                ["期望值", amount(s.expectancy_r, "R")],
                ["夏普比率", amount(s.sharpe_ratio)],
              ]}
            />
            {result?.trades.map((trade, i) => (
              <Copy key={i} size={13}>
                {trade.entry_date} → {trade.exit_date} · {trade.exit_reason} ·{" "}
                {amount(trade.pnl)} · {amount(trade.r_multiple, "R")}
              </Copy>
            ))}
          </>
        )}
      </Panel>
      <Panel title="策略版本">
        <Status request={strategies} />
        {strategies.data?.map((v) => (
          <View key={v.id} style={{ gap: 6 }}>
            <Copy bold localize={false}>
              {v.display_name} · {v.version}
            </Copy>
            <Copy muted size={14} localize={false}>
              {v.description}
            </Copy>
          </View>
        ))}
        {strategies.data?.length === 0 && <Copy muted>暂无策略</Copy>}
      </Panel>
    </>
  );
}
