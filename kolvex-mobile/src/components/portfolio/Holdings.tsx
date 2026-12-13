import { useState } from "react";
import { View, Pressable } from "react-native";
import type { Position } from "../../lib/contentTypes";
import {
  money,
  openPnl,
  percent,
  type Account,
  type PlaidTransactionsResponse,
} from "../../lib/portfolio";
import { groupSymbol } from "../../lib/positionManagement";
import { number } from "../../lib/models";
import { useContentDimensions } from "../../lib/layout";
import { useTheme } from "../../lib/theme";
import { Button, Copy, Glass } from "../UI";
import { Field, Filters } from "../Content";
import { Figures, line, Ticker, Status, usePrivate } from "./Shared";

const columns = {
  symbol: "标的",
  units: "数量",
  average_purchase_price: "平均成本",
  price: "现价",
  market_value: "市值",
  pnl: "浮动盈亏",
  weight_percent: "权重",
};
type Sort = keyof typeof columns;
function Positions({
  positions,
  option,
}: {
  positions: Position[];
  option: boolean;
}) {
  const [sort, choose] = useState<Sort>("market_value");
  const [asc, direction] = useState(false);
  const wide = useContentDimensions().width >= 760;
  const t = useTheme();
  const value = (p: Position) => (sort === "pnl" ? openPnl(p) : p[sort]);
  const rows = [...positions].sort((a, b) => {
    const x = value(a),
      y = value(b);
    if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
    return (
      (asc ? 1 : -1) *
      (typeof x === "number" && typeof y === "number"
        ? x - y
        : String(x).localeCompare(String(y)))
    );
  });
  const keys = Object.keys(columns) as Sort[];
  const flex = [1.75, 0.8, 1, 1.15, 1.1, 1.1, 0.8];
  if (!rows.length) return null;
  return (
    <View style={{ gap: 15 }}>
      <Copy bold size={16}>
        {option ? "期权" : "股票"} · {rows.length}
      </Copy>
      {wide ? (
        <View style={{ ...line, gap: 8 }}>
          {keys.map((k, i) => (
            <Pressable
              accessibilityRole="button"
              key={k}
              style={{ flex: flex[i] }}
              onPress={() => {
                direction(k === sort ? !asc : k === "symbol");
                choose(k);
              }}
            >
              <Copy muted size={12}>
                {columns[k]}
                {sort === k ? (asc ? " ↑" : " ↓") : ""}
              </Copy>
            </Pressable>
          ))}
        </View>
      ) : (
        <Filters
          size="sm"
          values={keys.map((k) => [k, columns[k]])}
          value={sort}
          onChange={(k) => {
            direction(k === sort ? !asc : k === "symbol");
            choose(k as Sort);
          }}
        />
      )}
      {rows.map((p) => {
        const currency = p.currency || "USD";
        const pnl = openPnl(p);
        const code = groupSymbol(p);
        const symbol = (
          <View style={{ gap: 3 }}>
            <Ticker symbol={code} />
            {option ? (
              <Copy size={12} muted localize={false}>
                {p.option_type} · {p.strike_price} · {p.expiration_date}
              </Copy>
            ) : (
              <Copy size={12} localize={false} muted lines={1}>
                {p.security_name}
              </Copy>
            )}
            {p.is_hidden === true && (
              <Copy muted size={12}>
                已隐藏
              </Copy>
            )}
          </View>
        );
        const price = (
          <View style={{ gap: 2 }}>
            <Copy size={13}>{money(p.price, false, currency)}</Copy>
            {p.price_source === "broker" ? (
              <Copy muted size={11}>
                券商价 {p.price_as_of?.slice(0, 10)}
              </Copy>
            ) : p.price_session === "pre" || p.price_session === "post" ? (
              <Copy muted size={11}>
                {p.price_session === "pre" ? "盘前" : "盘后"}
              </Copy>
            ) : null}
          </View>
        );
        const units = number(p.units, Number.isInteger(p.units) ? 0 : 4);
        const cost = money(p.average_purchase_price, false, currency);
        const market = money(
          typeof p.price === "number" ? p.market_value : null,
          false,
          currency,
        );
        const gain = (
          <Copy
            size={13}
            color={
              pnl == null || pnl === 0
                ? t.text
                : pnl < 0
                  ? t.negative
                  : t.accent
            }
          >
            {money(pnl, true, currency)}
          </Copy>
        );
        const weight = percent(
          typeof p.price === "number" ? p.weight_percent : null,
        );
        return wide ? (
          <View key={p.id} style={{ ...line, gap: 8 }}>
            {[symbol, units, cost, price, market, gain, weight].map((v, i) => (
              <View key={i} style={{ flex: flex[i], minWidth: 0 }}>
                {typeof v === "string" ? <Copy size={13}>{v}</Copy> : v}
              </View>
            ))}
          </View>
        ) : (
          <View style={{ gap: 10 }} key={p.id}>
            <View style={{ ...line, justifyContent: "space-between" }}>
              <View style={{ flex: 1 }}>{symbol}</View>
              {price}
            </View>
            <Figures
              items={[
                ["数量", units],
                ["平均成本", cost],
                ["市值", market],
                ["浮动盈亏", money(pnl, true, currency)],
                ["权重", weight],
              ]}
            />
          </View>
        );
      })}
    </View>
  );
}
export function AccountCard({
  account,
  remove,
}: {
  account: Account;
  remove: () => void;
}) {
  const [expanded, toggle] = useState(true);
  const positions = account.portfolio_positions ?? [];
  return (
    <Glass clear style={{ padding: 18, gap: 20 }}>
      <View style={line}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          style={{ flex: 1, minWidth: 140, gap: 4 }}
          onPress={() => toggle(!expanded)}
        >
          <Copy bold size={17} localize={false}>
            {expanded ? "⌄" : "›"}{" "}
            {account.account_name || account.brokerage_name || "—"}
          </Copy>
          <Copy size={12} muted>
            {account.brokerage_name} ·{" "}
            {account.source === "manual" ? "手动导入" : "Plaid"} ·{" "}
            {positions.length}
          </Copy>
        </Pressable>
        <Copy size={13} muted>
          现金 {money(account.cash_balance)}
        </Copy>
        <Button size="sm" onPress={remove}>
          移除账户
        </Button>
      </View>
      {expanded && (
        <>
          {!positions.length && <Copy muted>此账户暂无持仓。</Copy>}
          <Positions
            option={false}
            positions={positions.filter((p) => p.position_type !== "option")}
          />
          <Positions
            option
            positions={positions.filter((p) => p.position_type === "option")}
          />
        </>
      )}
    </Glass>
  );
}
export function Transactions({ revision }: { revision: number }) {
  const [offset, move] = useState(0);
  const [input, set] = useState("");
  const [symbol, search] = useState("");
  const response = usePrivate<PlaidTransactionsResponse>(
    "/plaid/transactions?limit=30&offset=" +
      offset +
      (symbol ? "&symbol=" + encodeURIComponent(symbol) : ""),
    revision,
  );
  const data = response.data;
  function submit() {
    search(input.trim().toUpperCase());
    move(0);
  }
  return (
    <Glass clear style={{ padding: 18, gap: 16 }}>
      <View style={line}>
        <View style={{ maxWidth: 300, flexGrow: 1, minWidth: 135 }}>
          <Field
            label="股票代码"
            hideLabel
            placeholder="AAPL"
            value={input}
            onChangeText={set}
            onSubmitEditing={submit}
          />
        </View>
        <Button onPress={submit}>搜索</Button>
      </View>
      <Status result={response} />
      {data && (
        <>
          {!data.transactions.length && <Copy muted>暂无交易记录</Copy>}
          {data.transactions.map((tr) => (
            <View key={tr.id} style={line}>
              <View
                style={{ flexGrow: 1, flexBasis: "23%", minWidth: 135, gap: 3 }}
              >
                {tr.symbol ? (
                  <Ticker symbol={tr.symbol} />
                ) : (
                  <Copy bold localize={false}>
                    {tr.name}
                  </Copy>
                )}
                <Copy muted size={12} localize={false}>
                  {tr.date} · {tr.account_name} · {tr.subtype || tr.type}
                </Copy>
              </View>
              <View style={{ flexGrow: 1, flexBasis: "68%" }}>
                <Figures
                  items={[
                    ["数量", number(tr.quantity, 4)],
                    ["价格", money(tr.price, false, tr.currency ?? "USD")],
                    ["金额", money(tr.amount, false, tr.currency ?? "USD")],
                    ["费用", money(tr.fees, false, tr.currency ?? "USD")],
                  ]}
                />
              </View>
            </View>
          ))}
          <View style={line}>
            <Button
              size="sm"
              disabled={!offset}
              onPress={() => move(Math.max(0, offset - 30))}
            >
              上一页
            </Button>
            <Copy muted size={13}>
              {offset + data.transactions.length} / {data.total}
            </Copy>
            <Button
              size="sm"
              disabled={!data.has_more}
              onPress={() => move(offset + 30)}
            >
              下一页
            </Button>
          </View>
        </>
      )}
    </Glass>
  );
}
