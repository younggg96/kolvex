import { SymbolView } from "expo-symbols";
import { Fragment, type ReactNode, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { router } from "expo-router";
import Svg, { Circle } from "react-native-svg";
import type { Position } from "../../lib/contentTypes";
import {
  money,
  positionFigures,
  type Account,
  type PlaidTransactionsResponse,
} from "../../lib/portfolio";
import { groupSymbol } from "../../lib/positionManagement";
import { isSymbol, number } from "../../lib/models";
import { useText } from "../../lib/i18n";
import { useTheme } from "../../lib/theme";
import { CompanyLogo } from "../CompanyLogo";
import { Sparkline } from "../MarketCards";
import { Button, Copy, Glass, phone } from "../UI";
import { Field, Filters } from "../Content";
import { Figures, line, Ticker, Status, usePrivate } from "./Shared";

type Align = "flex-start" | "center" | "flex-end";
type Sort =
  | "symbol"
  | "expiry"
  | "strike"
  | "price"
  | "cost"
  | "units"
  | "value"
  | "pnl"
  | "perShare"
  | "weight";
type Column = {
  key: Sort | "chart";
  label: string;
  flex: number;
  align: Align;
};
/** The Web's columns, in its order. `chart` is the only one that does not sort. */
const STOCK_COLUMNS: Column[] = [
  { key: "symbol", label: "代码", flex: 2.6, align: "flex-start" },
  { key: "chart", label: "走势", flex: 1.1, align: "center" },
  { key: "price", label: "价格", flex: 1, align: "flex-end" },
  { key: "cost", label: "成本", flex: 1, align: "flex-end" },
  { key: "units", label: "股数", flex: 1, align: "center" },
  { key: "value", label: "市值", flex: 1.1, align: "flex-end" },
  { key: "pnl", label: "总盈亏", flex: 1.1, align: "flex-end" },
  { key: "perShare", label: "每股盈亏", flex: 1, align: "flex-end" },
  { key: "weight", label: "仓位", flex: 1, align: "flex-end" },
];
const OPTION_COLUMNS: Column[] = [
  { key: "symbol", label: "代码", flex: 2, align: "flex-start" },
  { key: "expiry", label: "到期日", flex: 1, align: "center" },
  { key: "chart", label: "走势", flex: 1.1, align: "center" },
  { key: "strike", label: "行权价", flex: 1.5, align: "center" },
  { key: "price", label: "价格", flex: 0.9, align: "center" },
  { key: "cost", label: "成本", flex: 1, align: "center" },
  { key: "units", label: "合约数", flex: 0.8, align: "center" },
  { key: "value", label: "市值", flex: 1, align: "center" },
  { key: "pnl", label: "总盈亏", flex: 1.1, align: "flex-end" },
  { key: "perShare", label: "每股盈亏", flex: 1, align: "flex-end" },
  { key: "weight", label: "仓位", flex: 1, align: "flex-end" },
];

const sortValue = (p: Position, sort: Sort) =>
  sort === "symbol"
    ? groupSymbol(p)
    : sort === "expiry"
      ? p.expiration_date
      : sort === "strike"
        ? p.strike_price
        : positionFigures(p)[sort];

/** Five-minute closes for each ticker; a missing one leaves its cell without a line. */
export type Sparklines = Record<string, number[] | undefined>;

function Positions({
  positions,
  option,
  sparklines,
  width,
}: {
  positions: Position[];
  option: boolean;
  sparklines: Sparklines;
  width: number;
}) {
  // No choice keeps the order the account arrived in, as on the Web.
  const [sort, choose] = useState<Sort>();
  const [asc, direction] = useState(false);
  const t = useTheme();
  const columns = option ? OPTION_COLUMNS : STOCK_COLUMNS;
  const wide = width >= 640;
  const rows = sort
    ? [...positions].sort((a, b) => {
        const x = sortValue(a, sort);
        const y = sortValue(b, sort);
        if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
        return (
          (asc ? 1 : -1) *
          (typeof x === "number" && typeof y === "number"
            ? x - y
            : String(x).localeCompare(String(y)))
        );
      })
    : positions;
  /** Largest first, then smallest first, then back to the account's order. */
  function press(key: Sort) {
    if (key !== sort) {
      choose(key);
      direction(false);
    } else if (!asc) direction(true);
    else choose(undefined);
  }
  if (!rows.length) return null;
  const minWidth = option ? 1040 : 860;
  const table = (
    <View style={{ width: Math.max(width, minWidth) }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          minHeight: 36,
          paddingHorizontal: 16,
          gap: 8,
        }}
      >
        {columns.map(({ key, label, flex, align }) => (
          <View key={key} style={{ flex, minWidth: 0, alignItems: align }}>
            {key === "chart" ? (
              <Copy size={12} muted>
                {label}
              </Copy>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: key === sort }}
                hitSlop={8}
                onPress={() => press(key)}
                style={{ flexDirection: "row", alignItems: "center", gap: 3 }}
              >
                <Copy size={12} muted={key !== sort} bold={key === sort}>
                  {label}
                </Copy>
                <SymbolView
                  name={
                    key !== sort
                      ? {
                          ios: "arrow.up.arrow.down",
                          android: "swap_vert",
                          web: "swap_vert",
                        }
                      : asc
                        ? {
                            ios: "arrow.up",
                            android: "arrow_upward",
                            web: "arrow_upward",
                          }
                        : {
                            ios: "arrow.down",
                            android: "arrow_downward",
                            web: "arrow_downward",
                          }
                  }
                  size={9}
                  tintColor={key === sort ? t.text : t.secondary}
                />
              </Pressable>
            )}
          </View>
        ))}
      </View>
      {rows.map((p) => (
        <View
          key={p.id}
          style={{
            flexDirection: "row",
            alignItems: "center",
            minHeight: 56,
            paddingHorizontal: 16,
            paddingVertical: 8,
            gap: 8,
            borderTopWidth: 1,
            borderColor: t.border,
          }}
        >
          {columns.map(({ key, flex, align }) => (
            <View
              key={key}
              style={{
                flex,
                minWidth: 0,
                alignItems: align,
                justifyContent: "center",
              }}
            >
              <Cell position={p} column={key} sparklines={sparklines} />
            </View>
          ))}
        </View>
      ))}
    </View>
  );
  return (
    <View>
      {option && (
        <View
          style={{
            paddingHorizontal: 16,
            paddingVertical: phone(12),
            borderTopWidth: 1,
            borderBottomWidth: 1,
            borderColor: t.border,
            backgroundColor: t.field,
          }}
        >
          <Copy size={12} bold>
            期权合约
          </Copy>
        </View>
      )}
      {wide ? (
        width >= minWidth ? (
          table
        ) : (
          <ScrollView horizontal>{table}</ScrollView>
        )
      ) : (
        <>
          <View style={{ paddingHorizontal: 16, paddingVertical: phone(10) }}>
            <Filters
              size="sm"
              values={columns
                .filter(({ key }) => key !== "chart")
                .map(({ key, label }) => [key, label] as const)}
              value={sort ?? ""}
              onChange={(key) => press(key as Sort)}
            />
          </View>
          {rows.map((p) => (
            <PhoneRow key={p.id} position={p} />
          ))}
        </>
      )}
    </View>
  );
}

const openStock = (symbol: string) =>
  router.push("/stock/" + encodeURIComponent(symbol));

function Cell({
  position: p,
  column,
  sparklines,
}: {
  position: Position;
  column: Column["key"];
  sparklines: Sparklines;
}) {
  const t = useTheme();
  const currency = p.currency || "USD";
  const option = p.position_type === "option";
  const symbol = groupSymbol(p);
  const f = positionFigures(p);
  const cash = (value: number | null) => money(value, false, currency);
  switch (column) {
    case "symbol":
      return (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={symbol}
          disabled={!isSymbol(symbol)}
          onPress={() => openStock(symbol)}
          style={{
            maxWidth: "100%",
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
          }}
        >
          <CompanyLogo symbol={symbol} size={32} />
          <View style={{ flexShrink: 1 }}>
            <Copy size={14} lineHeight={20} bold localize={false}>
              {symbol}
            </Copy>
            <Copy size={12} lineHeight={16} muted lines={1} localize={false}>
              {p.security_name}
            </Copy>
            {p.is_hidden === true && (
              <Copy size={11} lineHeight={15} muted>
                已隐藏
              </Copy>
            )}
          </View>
        </Pressable>
      );
    case "chart": {
      const values = sparklines[symbol.toUpperCase()] ?? [];
      return (
        <View style={{ width: 80, height: 20, justifyContent: "center" }}>
          {values.length > 1 ? (
            <Sparkline
              values={values}
              height={20}
              color={
                values[values.length - 1] >= values[0] ? t.chartUp : t.chartDown
              }
            />
          ) : (
            <View style={{ height: 1, backgroundColor: t.border }} />
          )}
        </View>
      );
    }
    case "expiry":
      return (
        <Copy size={12} muted localize={false}>
          {p.expiration_date ?? "—"}
        </Copy>
      );
    case "strike":
      return (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Badge strong={!f.short} label={f.short ? "卖出" : "买入"} />
          <Copy size={14} localize={false}>
            {contract(p)}
          </Copy>
        </View>
      );
    case "price":
      return (
        <View style={{ alignItems: option ? "center" : "flex-end" }}>
          <Copy size={14} localize={false}>
            {cash(f.price)}
          </Copy>
          {!option && <PriceSource position={p} />}
        </View>
      );
    case "cost":
      return (
        <Copy size={14} muted localize={false}>
          {cash(f.cost)}
        </Copy>
      );
    case "units":
      return (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          {f.short && !option && <Badge label="做空" danger />}
          <Copy size={14} localize={false}>
            {shares(f.units)}
          </Copy>
        </View>
      );
    case "value":
      return (
        <Copy size={14} bold localize={false}>
          {cash(f.value)}
        </Copy>
      );
    case "pnl":
      return <Gain value={f.pnl} currency={currency} />;
    case "perShare":
      return <Gain value={f.perShare} currency={currency} />;
    case "weight":
      return <Weight percent={f.weight} />;
  }
}

const shares = (units: number | null) =>
  units === null ? "—" : number(units, Number.isInteger(units) ? 0 : 4);

const contract = (p: Position) =>
  typeof p.strike_price === "number"
    ? `$${p.strike_price.toLocaleString("en-US")} ${p.option_type ?? ""}`.trim()
    : "—";

/** Where a price came from, when it is not a regular-session quote. */
function PriceSource({ position: p }: { position: Position }) {
  const label =
    p.price_source === "broker"
      ? `券商价 · ${p.price_as_of?.slice(5, 10) ?? "—"}`
      : p.price_session === "pre"
        ? "盘前"
        : p.price_session === "post"
          ? "盘后"
          : undefined;
  return label ? (
    <Copy size={11} lineHeight={15} muted>
      {label}
    </Copy>
  ) : null;
}

/** An amount gained or lost: the arrow and the sign for VoiceOver carry the direction. */
function Gain({
  value,
  currency,
  size = 14,
  signed = false,
}: {
  value: number | null;
  currency: string;
  size?: number;
  signed?: boolean;
}) {
  const t = useTheme();
  if (value === null)
    return (
      <Copy size={size} muted localize={false}>
        —
      </Copy>
    );
  const up = value >= 0;
  const color = up ? t.accent : t.negative;
  return (
    <View
      accessible
      accessibilityLabel={money(value, true, currency)}
      style={{ flexDirection: "row", alignItems: "center", gap: 3 }}
    >
      <SymbolView
        name={
          up
            ? {
                ios: "arrow.up.right",
                android: "north_east",
                web: "north_east",
              }
            : {
                ios: "arrow.down.right",
                android: "south_east",
                web: "south_east",
              }
        }
        size={10}
        tintColor={color}
      />
      <Copy size={size} bold color={color} localize={false}>
        {money(signed ? value : Math.abs(value), signed, currency)}
      </Copy>
    </View>
  );
}

/** Share of the portfolio as a ring and a number. */
function Weight({ percent }: { percent: number | null }) {
  const t = useTheme();
  const length = 2 * Math.PI * 8;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      {percent !== null && (
        <Svg width={20} height={20}>
          <Circle
            cx={10}
            cy={10}
            r={8}
            fill="none"
            stroke={t.border}
            strokeWidth={3}
          />
          <Circle
            cx={10}
            cy={10}
            r={8}
            fill="none"
            stroke={t.text}
            strokeOpacity={0.7}
            strokeWidth={3}
            strokeLinecap="round"
            strokeDasharray={[(Math.min(100, percent) / 100) * length, length]}
            transform="rotate(-90 10 10)"
          />
        </Svg>
      )}
      <View style={{ minWidth: 36, alignItems: "flex-end" }}>
        <Copy size={12} muted localize={false}>
          {percent === null ? "—" : `${percent.toFixed(1)}%`}
        </Copy>
      </View>
    </View>
  );
}

function Badge({
  label,
  strong = false,
  danger = false,
}: {
  label: string;
  /** Filled rather than outlined. */
  strong?: boolean;
  danger?: boolean;
}) {
  const t = useTheme();
  return (
    <View
      style={{
        borderRadius: 999,
        borderWidth: 1,
        borderColor: strong ? t.text : t.border,
        backgroundColor: strong ? t.text : undefined,
        paddingHorizontal: phone(9),
        paddingVertical: 1,
      }}
    >
      <Copy
        size={12}
        bold
        color={strong ? t.background : danger ? t.negative : t.text}
      >
        {label}
      </Copy>
    </View>
  );
}

/** One position on a narrow screen: name and value, name and P&L, then the rest in a line. */
function PhoneRow({ position: p }: { position: Position }) {
  const t = useTheme();
  const currency = p.currency || "USD";
  const option = p.position_type === "option";
  const symbol = groupSymbol(p);
  const f = positionFigures(p);
  const cash = (value: number | null) => money(value, false, currency);
  const facts: [string, ReactNode][] = [
    [option ? "合约数" : "股数", shares(f.units)],
    ["价格", cash(f.price)],
    ["成本", cash(f.cost)],
    ["仓位", f.weight === null ? "—" : `${f.weight.toFixed(1)}%`],
  ];
  const between = {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  } as const;
  return (
    <Pressable
      accessibilityRole="link"
      disabled={!isSymbol(symbol)}
      onPress={() => openStock(symbol)}
      style={{
        flexDirection: "row",
        gap: 12,
        paddingHorizontal: 16,
        paddingVertical: 12,
        borderTopWidth: 1,
        borderColor: t.border,
      }}
    >
      <CompanyLogo symbol={symbol} size={32} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={between}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Copy bold localize={false}>
              {symbol}
            </Copy>
            {option ? (
              <Badge strong={!f.short} label={f.short ? "卖出" : "买入"} />
            ) : (
              f.short && <Badge label="做空" danger />
            )}
          </View>
          <Copy bold localize={false}>
            {cash(f.value)}
          </Copy>
        </View>
        <View style={between}>
          <View style={{ flexShrink: 1 }}>
            <Copy size={12} muted lines={1} localize={false}>
              {option
                ? [contract(p), p.expiration_date].filter(Boolean).join(" · ")
                : p.security_name}
            </Copy>
          </View>
          <Gain value={f.pnl} currency={currency} size={12} signed />
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 12 }}>
          {facts.map(([label, value]) => (
            <View key={label} style={{ flexDirection: "row", gap: 4 }}>
              <Copy size={12} muted>
                {label}
              </Copy>
              <Copy size={12} muted localize={false}>
                {value}
              </Copy>
            </View>
          ))}
          {!option && <PriceSource position={p} />}
          {p.is_hidden === true && (
            <Copy size={12} muted>
              已隐藏
            </Copy>
          )}
        </View>
      </View>
    </Pressable>
  );
}

export function AccountCard({
  account,
  sparklines,
  remove,
}: {
  account: Account;
  sparklines: Sparklines;
  remove: () => void;
}) {
  const t = useTheme();
  const text = useText();
  const [expanded, toggle] = useState(true);
  const [width, setWidth] = useState(0);
  const positions = account.portfolio_positions ?? [];
  const stocks = positions.filter((p) => p.position_type !== "option");
  const options = positions.filter((p) => p.position_type === "option");
  const cash = account.cash_balance;
  const badges = (
    <Fragment>
      {typeof cash === "number" && cash !== 0 && (
        <Badge
          danger={cash < 0}
          label={
            cash < 0
              ? `融资欠款 ${money(Math.abs(cash))}`
              : `现金 ${money(cash)}`
          }
        />
      )}
      {account.source === "manual" && <Badge label="手动导入" />}
      {(stocks.length > 0 || !options.length) && (
        <Badge strong label={`${stocks.length} 个持仓`} />
      )}
      {options.length > 0 && <Badge label={`${options.length} 个期权`} />}
    </Fragment>
  );
  const wide = width >= 640;
  const badgeRow = {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
  } as const;
  return (
    <Glass clear style={{ overflow: "hidden" }}>
      <View
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingHorizontal: 16,
          paddingVertical: 10,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          style={{
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
          }}
          onPress={() => toggle(!expanded)}
        >
          <SymbolView
            name={
              expanded
                ? {
                    ios: "chevron.down",
                    android: "expand_more",
                    web: "expand_more",
                  }
                : {
                    ios: "chevron.right",
                    android: "chevron_right",
                    web: "chevron_right",
                  }
            }
            size={12}
            tintColor={t.secondary}
          />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Copy bold size={14} lineHeight={20} lines={1} localize={false}>
              {account.account_name ||
                account.brokerage_name ||
                text("券商账户")}
            </Copy>
            <Copy size={12} lineHeight={16} muted localize={false}>
              {account.account_number
                ? `•••• ${account.account_number.slice(-4)}`
                : account.brokerage_name || account.id.slice(0, 8)}
            </Copy>
            {!wide && (
              <View style={[badgeRow, { marginTop: 6 }]}>{badges}</View>
            )}
          </View>
          {wide && <View style={badgeRow}>{badges}</View>}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={text("移除账户")}
          hitSlop={4}
          onPress={remove}
          style={({ pressed }) => ({
            width: 36,
            height: 36,
            borderRadius: 18,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: pressed ? t.wash : "transparent",
          })}
        >
          <SymbolView
            name={{ ios: "trash", android: "delete", web: "delete" }}
            size={15}
            tintColor={t.secondary}
          />
        </Pressable>
      </View>
      {expanded && width > 0 && (
        <View style={{ borderTopWidth: 1, borderColor: t.border }}>
          {!positions.length && (
            <View style={{ padding: 18 }}>
              <Copy muted>此账户暂无持仓。</Copy>
            </View>
          )}
          <Positions
            option={false}
            positions={stocks}
            sparklines={sparklines}
            width={width}
          />
          <Positions
            option
            positions={options}
            sparklines={sparklines}
            width={width}
          />
        </View>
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
