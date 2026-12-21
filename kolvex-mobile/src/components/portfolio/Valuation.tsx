// The Web's ValuationTable (components/portfolio/ValuationTable.tsx), in its phone layout:
// one card per held stock with the valuation figures two abreast. The Web's sortable desktop
// table is not ported, and prices come from the valuation read (the app has no batch quotes).
import { SymbolView } from "expo-symbols";
import { router } from "expo-router";
import { useMemo, useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { signedPercent, withSign } from "../../lib/format";
import {
  averageGap,
  compactDollars,
  loadValuations,
  type Multiple,
  type MultipleKey,
  type ValuationLine,
  type ValuationRow,
} from "../../lib/holdingValuation";
import { useText } from "../../lib/i18n";
import { money } from "../../lib/portfolio";
import { useTheme } from "../../lib/theme";
import { useResource } from "../../lib/useResource";
import { usePreferences } from "../../state/Preferences";
import { CompanyLogo } from "../CompanyLogo";
import { Button, Copy, Glass, PendingValue, phone } from "../UI";

const number = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
type Tone = "positive" | "negative" | "warning" | "outline";

function Tag({ tone, children }: { tone: Tone; children: string }) {
  const t = useTheme();
  const color = {
    positive: t.accent,
    negative: t.negative,
    warning: t.warning,
    outline: t.secondary,
  }[tone];
  return (
    <View
      style={{
        paddingHorizontal: 5,
        borderRadius: 6,
        borderWidth: tone === "outline" ? 1 : 0,
        borderColor: t.border,
        // The Web's badge: the tone's colour at 10% behind its text.
        backgroundColor: tone === "outline" ? "transparent" : `${color}1A`,
      }}
    >
      <Copy size={10} lineHeight={15} color={color}>
        {children}
      </Copy>
    </View>
  );
}

/** Figure with its tag; only the tag when the figure would be meaningless. */
function Figure({ value, tag }: { value: string | null; tag?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      {value !== null ? (
        <Copy size={12} lineHeight={16} localize={false}>
          {value}
        </Copy>
      ) : tag ? null : (
        <Copy size={12} lineHeight={16} color={t.secondary} localize={false}>
          —
        </Copy>
      )}
      {tag}
    </View>
  );
}

const STATUS = {
  low: ["positive", "偏低"],
  fair: ["outline", "适中"],
  high: ["negative", "偏高"],
  loss: ["warning", "亏损"],
  negative_equity: ["warning", "净资产为负"],
  net_cash: ["outline", "净现金"],
} as const;
const SIZES = {
  small: "小盘",
  mid: "中盘",
  large: "大盘",
  mega: "超大盘",
} as const;
const MULTIPLES: Record<MultipleKey, string> = {
  forward_pe: "远期市盈率",
  price_to_sales: "市销率",
  price_to_book: "市净率",
  ev_to_revenue: "EV/营收",
  ev_to_ebitda: "EV/EBITDA",
};

export function Valuation({
  stocks,
  revision,
}: {
  stocks: { symbol: string; name: string }[];
  revision: number;
}) {
  const t = useTheme();
  const text = useText();
  const { locale } = usePreferences();
  const [explained, explain] = useState(false);
  const symbols = useMemo(() => stocks.map((stock) => stock.symbol), [stocks]);
  const result = useResource(
    `portfolio-valuations:${[...symbols].sort().join(",")}:${revision}`,
    (signal) => loadValuations(symbols, signal),
    60_000,
    { cache: true },
  );
  const data = result.data;
  const loading = result.loading && !data;

  const lines: ValuationLine[] = stocks.map(({ symbol, name }) => {
    const valuation = data?.stocks[symbol];
    return {
      symbol,
      name: name || valuation?.name || "",
      price: valuation?.price ?? null,
      changePercent: valuation?.change_percent ?? null,
      valuation,
    };
  });

  const multiple = (cell: Multiple) => {
    const status = cell.status ? STATUS[cell.status] : undefined;
    return (
      <Figure
        value={cell.value === null ? null : number.format(cell.value)}
        tag={status ? <Tag tone={status[0]}>{status[1]}</Tag> : undefined}
      />
    );
  };
  const average = (line: ValuationLine, value: number | null) => {
    if (value === null) return <Figure value={null} />;
    const gap = averageGap(line.price, value);
    const size = gap === null ? "" : `${Math.abs(gap).toFixed(1)}%`;
    return (
      <Figure
        value={money(value)}
        tag={
          gap !== null && (
            <Tag tone={gap >= 0 ? "positive" : "negative"}>
              {gap >= 0 ? text(`高于 ${size}`) : text(`低于 ${size}`)}
            </Tag>
          )
        }
      />
    );
  };
  const columns: {
    key: string;
    label: string;
    wide?: boolean;
    cell: (row: ValuationRow, line: ValuationLine) => ReactNode;
  }[] = [
    {
      key: "market_cap",
      label: "市值",
      cell: (row) => (
        <Figure
          value={
            row.market_cap === null ? null : compactDollars(row.market_cap)
          }
          tag={
            row.size ? <Tag tone="outline">{SIZES[row.size]}</Tag> : undefined
          }
        />
      ),
    },
    {
      key: "forward_pe",
      label: "远期市盈率",
      cell: (row) => multiple(row.forward_pe),
    },
    {
      key: "trailing_pe",
      label: "市盈率 (TTM)",
      cell: (row) => multiple(row.trailing_pe),
    },
    {
      key: "price_to_sales",
      label: "市销率",
      cell: (row) => multiple(row.price_to_sales),
    },
    {
      key: "price_to_book",
      label: "市净率",
      cell: (row) => multiple(row.price_to_book),
    },
    {
      key: "profit_margin",
      label: "净利率",
      cell: (row) => (
        <Figure
          value={
            row.profit_margin === null
              ? null
              : withSign(row.profit_margin * 100, (v) => `${v.toFixed(1)}%`, {
                  digits: 1,
                  plus: false,
                })
          }
        />
      ),
    },
    {
      key: "ev_to_revenue",
      label: "EV/营收",
      cell: (row) => multiple(row.ev_to_revenue),
    },
    {
      key: "ev_to_ebitda",
      label: "EV/EBITDA",
      cell: (row) => multiple(row.ev_to_ebitda),
    },
    {
      key: "fifty_day",
      label: "50日均线",
      wide: true,
      cell: (row, line) => average(line, row.fifty_day_average),
    },
    {
      key: "two_hundred_day",
      label: "200日均线",
      wide: true,
      cell: (row, line) => average(line, row.two_hundred_day_average),
    },
  ];

  const direction = (value: number | null) =>
    !value ? t.secondary : value > 0 ? t.accent : t.negative;
  const failed = data?.unavailable.length ?? 0;
  const readAt =
    data &&
    new Date(data.as_of).toLocaleString(locale === "zh" ? "zh-CN" : "en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  const problem = result.error
    ? data
      ? text(`刷新失败，显示的是 ${readAt} 的数据。`)
      : text("估值数据暂时取不到。")
    : failed
      ? text(
          `${data!.unavailable.join(locale === "zh" ? "、" : ", ")} 的估值数据暂时取不到。`,
        )
      : null;

  return (
    <View style={{ gap: phone(8) }} accessibilityLabel={text("估值")}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Copy size={13} muted localize={false}>
          {text(`${stocks.length} 只股票`)}
        </Copy>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={text("标签说明")}
          accessibilityState={{ expanded: explained }}
          hitSlop={12}
          onPress={() => explain((open) => !open)}
        >
          <SymbolView
            name={{ ios: "info.circle", android: "info", web: "info" }}
            size={13}
            tintColor={t.secondary}
          />
        </Pressable>
      </View>
      {explained && (
        <View
          style={{
            gap: 8,
            padding: 10,
            borderRadius: 10,
            backgroundColor: t.tint,
          }}
        >
          <Copy size={12}>
            所有行业用同一把尺子，软件股容易偏高，硬件股容易偏低。
          </Copy>
          {data && (
            <View>
              {(Object.keys(MULTIPLES) as MultipleKey[]).map((key) => (
                <Copy key={key} size={12} localize={false}>
                  {text(
                    `${MULTIPLES[key]}：偏低 ≤ ${data.thresholds[key][0]}，偏高 > ${data.thresholds[key][1]}`,
                  )}
                </Copy>
              ))}
            </View>
          )}
          <Copy size={12}>
            EV = 市值 + 总债务 − 现金。外币财报按当前汇率换算。
          </Copy>
          {!!readAt && (
            <Copy size={12} localize={false}>
              {`Yahoo Finance · ${readAt}`}
            </Copy>
          )}
        </View>
      )}

      {!!problem && (
        <View
          accessibilityRole="alert"
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Copy size={13} muted localize={false}>
            {problem}
          </Copy>
          <Button size="sm" disabled={result.loading} onPress={result.refresh}>
            重试
          </Button>
        </View>
      )}

      <Glass clear style={{ paddingVertical: 4 }}>
        {lines.map((line, index) => (
          <View
            key={line.symbol}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 12,
              borderTopWidth: index ? 1 : 0,
              borderColor: t.border,
              gap: 10,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "flex-start",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <Pressable
                accessibilityRole="link"
                onPress={() =>
                  router.push(`/stock/${encodeURIComponent(line.symbol)}`)
                }
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  flexShrink: 1,
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <CompanyLogo symbol={line.symbol} size={32} />
                <View style={{ flexShrink: 1 }}>
                  <Copy size={14} lineHeight={20} bold localize={false}>
                    {line.symbol}
                  </Copy>
                  {!!line.name && (
                    <Copy
                      size={12}
                      lineHeight={16}
                      muted
                      lines={1}
                      localize={false}
                    >
                      {line.name}
                    </Copy>
                  )}
                </View>
              </Pressable>
              {line.price === null && loading ? (
                <View style={{ width: 120 }}>
                  <PendingValue />
                </View>
              ) : (
                <View style={{ flexDirection: "row", gap: 12 }}>
                  <Copy size={14} bold localize={false}>
                    {line.price === null ? "—" : money(line.price)}
                  </Copy>
                  <Copy
                    size={14}
                    bold
                    color={direction(line.changePercent)}
                    localize={false}
                  >
                    {signedPercent(line.changePercent)}
                  </Copy>
                </View>
              )}
            </View>
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                columnGap: 24,
                rowGap: 6,
              }}
            >
              {columns.map((column) => (
                <View
                  key={column.key}
                  style={{
                    // Two abreast; the moving averages take the full row for their tag.
                    width: column.wide ? "100%" : "47%",
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <Copy size={12} lineHeight={16} muted>
                    {column.label}
                  </Copy>
                  {line.valuation ? (
                    column.cell(line.valuation, line)
                  ) : loading ? (
                    <View style={{ width: 48 }}>
                      <PendingValue height={14} />
                    </View>
                  ) : (
                    <Figure value={null} />
                  )}
                </View>
              ))}
            </View>
          </View>
        ))}
      </Glass>
    </View>
  );
}
