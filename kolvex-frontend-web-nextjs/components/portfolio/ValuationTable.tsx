"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import CompanyLogo from "@/components/ui/company-logo";
import { PendingValue } from "@/components/ui/content-loading";
import { InfoTip } from "@/components/ui/info-tip";
import { ListCard } from "@/components/ui/list-card";
import { SortableHeader } from "@/components/ui/sortable-header";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { useCopy } from "@/components/decision/shared";
import { useCachedResource } from "@/hooks/useCachedResource";
import { useMarketQuotes } from "@/hooks/useMarketQuotes";
import { latestChartQuote, sessionLabel } from "@/lib/chart/quote";
import { signedPercent, withSign } from "@/lib/format";
import {
  averageGap,
  compactDollars,
  loadValuations,
  sortValuations,
  type Multiple,
  type MultipleKey,
  type ValuationLine,
  type ValuationResponse,
  type ValuationSortKey,
} from "@/lib/holdingValuation";
import { useTranslation } from "@/lib/i18n";
import { formatCurrency } from "@/lib/portfolioApi";
import { marketStockHref } from "@/lib/stockLinks";
import { cn } from "@/lib/utils";

const number = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const direction = (value: number | null) =>
  !value ? "text-muted-foreground" : value > 0 ? "text-positive" : "text-negative";

function Tag({ variant, children }: { variant: BadgeProps["variant"]; children: ReactNode }) {
  return (
    <Badge
      variant={variant}
      size="xxs"
      className={cn("whitespace-nowrap", variant === "outline" && "text-muted-foreground")}
    >
      {children}
    </Badge>
  );
}

/** Figure with its tag; only the tag when the figure would be meaningless. */
function Figure({ value, tag }: { value: string | null; tag?: ReactNode }) {
  return (
    <span className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap tabular-nums">
      {value ?? (tag ? null : <span className="text-muted-foreground">—</span>)}
      {tag}
    </span>
  );
}

export function ValuationTable({ stocks }: { stocks: { symbol: string; name: string }[] }) {
  const c = useCopy();
  const { locale } = useTranslation();
  const [sort, setSort] = useState<{ key: ValuationSortKey; direction: "asc" | "desc" } | null>(
    null,
  );
  const symbols = useMemo(() => stocks.map((stock) => stock.symbol), [stocks]);
  const { quotes, loading: quotesLoading } = useMarketQuotes(symbols);
  const { data, loading, refreshing, error, refresh } = useCachedResource<ValuationResponse>(
    `portfolio-valuations:${[...symbols].sort().join(",")}`,
    (signal) => loadValuations(symbols, signal),
    { ttl: 5 * 60_000, timeout: 60_000, enabled: symbols.length > 0 },
  );

  const lines = useMemo<ValuationLine[]>(
    () =>
      stocks.map(({ symbol, name }) => {
        const valuation = data?.stocks[symbol];
        const quote = quotes[symbol];
        return {
          symbol,
          name: name || valuation?.name || "",
          price: quote?.price ?? valuation?.price ?? null,
          changePercent: quote?.changePercent ?? valuation?.change_percent ?? null,
          valuation,
        };
      }),
    [stocks, data, quotes],
  );
  const rows = sortValuations(lines, sort?.key ?? null, sort?.direction ?? "desc");

  const onSort = (key: ValuationSortKey) =>
    setSort((current) =>
      current?.key !== key
        ? { key, direction: "desc" }
        : current.direction === "desc"
          ? { key, direction: "asc" }
          : null,
    );

  const multiple = (cell: Multiple) => {
    const tag = {
      low: ["positive", c("Low", "偏低")],
      fair: ["outline", c("Fair", "适中")],
      high: ["negative", c("High", "偏高")],
      loss: ["warning", c("Loss", "亏损")],
      negative_equity: ["warning", c("Neg. equity", "净资产为负")],
      net_cash: ["outline", c("Net cash", "净现金")],
    } as const;
    const [variant, label] = cell.status ? tag[cell.status] : [];
    return (
      <Figure
        value={cell.value === null ? null : number.format(cell.value)}
        tag={label && <Tag variant={variant}>{label}</Tag>}
      />
    );
  };
  const average = (line: ValuationLine, value: number) => {
    const gap = averageGap(line.price, value);
    const size = gap === null ? "" : `${Math.abs(gap).toFixed(1)}%`;
    return (
      <Figure
        value={formatCurrency(value)}
        tag={
          gap !== null && (
            <Tag variant={gap >= 0 ? "positive" : "negative"}>
              {gap >= 0 ? c(`${size} above`, `高于 ${size}`) : c(`${size} below`, `低于 ${size}`)}
            </Tag>
          )
        }
      />
    );
  };
  const sizes = {
    small: c("Small", "小盘"),
    mid: c("Mid", "中盘"),
    large: c("Large", "大盘"),
    mega: c("Mega", "超大盘"),
  };

  const columns: {
    key: ValuationSortKey;
    label: string;
    cell: (row: NonNullable<ValuationLine["valuation"]>, line: ValuationLine) => ReactNode;
  }[] = [
    {
      key: "market_cap",
      label: c("Market cap", "市值"),
      cell: (row) => (
        <Figure
          value={row.market_cap === null ? null : compactDollars(row.market_cap)}
          tag={row.size && <Tag variant="outline">{sizes[row.size]}</Tag>}
        />
      ),
    },
    {
      key: "forward_pe",
      label: c("Forward P/E", "远期市盈率"),
      cell: (row) => multiple(row.forward_pe),
    },
    {
      key: "trailing_pe",
      label: c("P/E (TTM)", "市盈率 (TTM)"),
      cell: (row) => multiple(row.trailing_pe),
    },
    {
      key: "price_to_sales",
      label: c("Price / sales", "市销率"),
      cell: (row) => multiple(row.price_to_sales),
    },
    {
      key: "price_to_book",
      label: c("Price / book", "市净率"),
      cell: (row) => multiple(row.price_to_book),
    },
    {
      key: "profit_margin",
      label: c("Net margin", "净利率"),
      cell: (row) => (
        <Figure
          value={
            row.profit_margin === null
              ? null
              : withSign(row.profit_margin * 100, (value) => `${value.toFixed(1)}%`, {
                  digits: 1,
                  plus: false,
                })
          }
        />
      ),
    },
    {
      key: "ev_to_revenue",
      label: c("EV / revenue", "EV/营收"),
      cell: (row) => multiple(row.ev_to_revenue),
    },
    {
      key: "ev_to_ebitda",
      label: "EV/EBITDA",
      cell: (row) => multiple(row.ev_to_ebitda),
    },
    {
      key: "fifty_day",
      label: c("50-day avg", "50日均线"),
      cell: (row, line) =>
        row.fifty_day_average === null ? (
          <Figure value={null} />
        ) : (
          average(line, row.fifty_day_average)
        ),
    },
    {
      key: "two_hundred_day",
      label: c("200-day avg", "200日均线"),
      cell: (row, line) =>
        row.two_hundred_day_average === null ? (
          <Figure value={null} />
        ) : (
          average(line, row.two_hundred_day_average)
        ),
    },
  ];
  const multipleLabels: Record<MultipleKey, string> = {
    forward_pe: c("Forward P/E", "远期市盈率"),
    price_to_sales: c("Price / sales", "市销率"),
    price_to_book: c("Price / book", "市净率"),
    ev_to_revenue: c("EV / revenue", "EV/营收"),
    ev_to_ebitda: "EV/EBITDA",
  };

  /** Regular price and change, with a newer pre-market, after-hours or overnight price below. */
  const quoteCells = (line: ValuationLine) => {
    const latest = latestChartQuote(quotes[line.symbol]);
    const extended = latest && latest.session !== "regular" ? latest : null;
    const pending = line.price === null && (quotesLoading || loading);
    const session = extended && sessionLabel(extended.session, locale);
    return {
      price: pending ? (
        <PendingValue />
      ) : (
        <>
          <span className="block">{line.price === null ? "—" : formatCurrency(line.price)}</span>
          {extended && (
            <span className="block whitespace-nowrap text-xs text-muted-foreground">
              {session} {formatCurrency(extended.price)}
            </span>
          )}
        </>
      ),
      change: pending ? (
        <PendingValue />
      ) : (
        <>
          <span className={cn("block", direction(line.changePercent))}>
            {signedPercent(line.changePercent)}
          </span>
          {extended && (
            <span className={cn("block text-xs", direction(extended.changePercent))}>
              {signedPercent(extended.changePercent)}
            </span>
          )}
        </>
      ),
    };
  };
  const valuationCell = (line: ValuationLine, column: (typeof columns)[number]) =>
    line.valuation ? (
      column.cell(line.valuation, line)
    ) : loading ? (
      <PendingValue />
    ) : (
      <Figure value={null} />
    );
  const identity = (line: ValuationLine) => (
    <Link
      href={marketStockHref(line.symbol)}
      className="flex min-w-0 items-center gap-2.5 rounded-2xl hover:opacity-90"
    >
      <CompanyLogo symbol={line.symbol} name={line.name || line.symbol} size="sm" border="light" />
      <span className="min-w-0">
        <span className="block font-semibold">{line.symbol}</span>
        <span className="block max-w-[9.375rem] truncate text-xs text-muted-foreground">
          {line.name}
        </span>
      </span>
    </Link>
  );

  const failed = data?.unavailable.length ?? 0;
  const readAt =
    data &&
    new Date(data.as_of).toLocaleString(locale === "zh" ? "zh-CN" : "en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  const problem = error
    ? data
      ? c(`Refresh failed. Showing ${readAt} figures.`, `刷新失败，显示的是 ${readAt} 的数据。`)
      : c("Valuation figures are unavailable.", "估值数据暂时取不到。")
    : failed
      ? c(
          `No valuation figures for ${data!.unavailable.join(", ")}.`,
          `${data!.unavailable.join("、")} 的估值数据暂时取不到。`,
        )
      : null;

  return (
    <section aria-label={c("Valuation", "估值")} className="space-y-2">
      <div className="flex min-h-9 items-center gap-2 text-sm text-muted-foreground">
        <span>{c(`${stocks.length} stocks`, `${stocks.length} 只股票`)}</span>
        <InfoTip label={c("How the labels work", "标签说明")}>
          <span className="block">
            {c(
              "The same scale applies to every industry, so software tends to read high and hardware low.",
              "所有行业用同一把尺子，软件股容易偏高，硬件股容易偏低。",
            )}
          </span>
          {data && (
            <span className="mt-2 block tabular-nums">
              {(Object.keys(multipleLabels) as MultipleKey[]).map((key) => (
                <span key={key} className="block">
                  {c(
                    `${multipleLabels[key]}: low ≤ ${data.thresholds[key][0]}, high > ${data.thresholds[key][1]}`,
                    `${multipleLabels[key]}：偏低 ≤ ${data.thresholds[key][0]}，偏高 > ${data.thresholds[key][1]}`,
                  )}
                </span>
              ))}
            </span>
          )}
          <span className="mt-2 block">
            {c(
              "EV = market cap + total debt − cash. Foreign-currency statements are converted at the current rate.",
              "EV = 市值 + 总债务 − 现金。外币财报按当前汇率换算。",
            )}
          </span>
          {readAt && <span className="mt-2 block">Yahoo Finance · {readAt}</span>}
        </InfoTip>
      </div>

      {problem && (
        <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="text-muted-foreground">{problem}</span>
          <Button variant="outline" size="sm" disabled={refreshing} onClick={refresh}>
            {c("Retry", "重试")}
          </Button>
        </div>
      )}

      <ListCard className="overflow-hidden !p-0 sm:!p-0">
        <ul className="divide-y divide-border sm:hidden">
          {rows.map((line) => {
            const quote = quoteCells(line);
            return (
              <li key={line.symbol} className="px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  {identity(line)}
                  <div className="flex shrink-0 gap-3 text-right text-sm font-medium tabular-nums">
                    <div>{quote.price}</div>
                    <div>{quote.change}</div>
                  </div>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs">
                  {columns.map((column) => (
                    <div
                      key={column.key}
                      className={cn(
                        "flex items-center justify-between gap-2",
                        (column.key === "fifty_day" || column.key === "two_hundred_day") &&
                          "col-span-2",
                      )}
                    >
                      <dt className="shrink-0 text-muted-foreground">{column.label}</dt>
                      <dd>{valuationCell(line, column)}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            );
          })}
        </ul>
        <div className="hidden overflow-x-auto sm:block">
          <Table className="[&_td]:py-2 [&_th]:h-9">
            <TableHeader>
              <TableRow>
                {[
                  { key: "symbol" as const, label: c("Symbol", "代码") },
                  { key: "price" as const, label: c("Price", "价格") },
                  { key: "change" as const, label: c("Day change", "日涨跌") },
                  ...columns,
                ].map((column) => (
                  <SortableHeader
                    key={column.key}
                    label={column.label}
                    sortKey={column.key}
                    currentSortKey={sort?.key}
                    sortDirection={sort?.direction}
                    onSort={onSort}
                    align={column.key === "symbol" ? "left" : "right"}
                    type={column.key === "symbol" ? "alpha" : "numeric"}
                    className={column.key === "symbol" ? "sticky left-0 z-10 bg-muted pl-4" : ""}
                  />
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((line) => {
                const quote = quoteCells(line);
                return (
                  <TableRow key={line.symbol}>
                    <TableCell className="sticky left-0 z-10 bg-card pl-4">
                      {identity(line)}
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {quote.price}
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {quote.change}
                    </TableCell>
                    {columns.map((column) => (
                      <TableCell key={column.key} className="text-right last:pr-4">
                        {valuationCell(line, column)}
                      </TableCell>
                    ))}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </ListCard>
    </section>
  );
}
