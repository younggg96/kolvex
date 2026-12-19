"use client";

import { useEffect, useRef, useState } from "react";
import { useCopy } from "@/components/decision/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ChipButton } from "@/components/ui/chip-button";
import { PendingValue } from "@/components/ui/content-loading";
import { InfoTip } from "@/components/ui/info-tip";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { signedPercent } from "@/lib/format";
import {
  priceAt,
  priceLadder,
  stockBasis,
  type BasisIssue,
  type PriceStep,
} from "@/lib/freeValuation";
import { loadValuations } from "@/lib/holdingValuation";
import { chineseName } from "@/lib/publicDiscovery";
import type { MarketStock } from "@/lib/searchStocks";
import { cn } from "@/lib/utils";
import { ReadingQuotesIcon } from "./ReadingElements";
import { StockPicker } from "./StockPicker";

const EXAMPLES: MarketStock[] = [
  { symbol: "NVDA", name: "NVIDIA" },
  { symbol: "AAPL", name: "Apple" },
  { symbol: "MSFT", name: "Microsoft" },
  { symbol: "GOOGL", name: "Alphabet" },
  { symbol: "KO", name: "Coca-Cola" },
];

type Mode = "pe" | "peg";
type Read =
  | { state: "loading" | "failed" }
  | { state: "ready"; price: number | null; issue: BasisIssue | null };

const dollars = (value: number) =>
  value >= 1e9 || value < 0.01
    ? `$${value.toExponential(2)}`
    : `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const multipleText = (value: number) =>
  value.toLocaleString("en-US", { maximumFractionDigits: value < 10 ? 2 : 1 });

export function FreeValuation() {
  const c = useCopy();
  const [stock, setStock] = useState<MarketStock | null>(null);
  const [read, setRead] = useState<Read | null>(null);
  const [mode, setMode] = useState<Mode>("pe");
  const [eps, setEps] = useState("");
  const [growth, setGrowth] = useState("");
  const [own, setOwn] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const pick = async (next: MarketStock) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setStock(next);
    setRead({ state: "loading" });
    setEps("");
    setGrowth("");
    setOwn("");
    try {
      const row = (await loadValuations([next.symbol], controller.signal)).stocks[next.symbol];
      if (controller.signal.aborted) return;
      if (!row) throw new Error("Valuation unavailable");
      const basis = stockBasis(row);
      setEps(basis.eps);
      setRead({ state: "ready", price: basis.price, issue: basis.issue });
    } catch {
      if (!controller.signal.aborted) setRead({ state: "failed" });
    }
  };

  const peg = mode === "peg";
  const loading = read?.state === "loading";
  const price = read?.state === "ready" ? read.price : null;
  const rate = peg ? growth : undefined;
  const steps = priceLadder(eps, price, rate);
  const ownStep = priceAt(eps, own, price, rate);
  const current = steps.find((step) => step.current);
  const positive = (text: string) => Number(text) > 0;
  const invalid = (text: string) => text !== "" && !positive(text);

  const issueText = (issue: BasisIssue, symbol: string) =>
    ({
      loss: c(
        `${symbol} lost money over the past 12 months, so it has no P/E. Enter the earnings per share you expect.`,
        `${symbol} 过去 12 个月亏损，没有市盈率。可以填入你预期的每股收益。`,
      ),
      fund: c(
        `${symbol} is a fund, not a company, so it can't be valued on earnings.`,
        `${symbol} 是基金，不是公司，不能用市盈率估值。`,
      ),
      currency: c(
        `${symbol} isn't quoted in US dollars. Pick a US-listed stock.`,
        `${symbol} 不是美元报价，请换一只美股。`,
      ),
      missing: c(
        `No earnings per share for ${symbol} right now. Enter it yourself.`,
        `暂时没有 ${symbol} 的每股收益，请自己填写。`,
      ),
    })[issue];

  const hint = loading
    ? null
    : invalid(eps) || (peg && invalid(growth))
      ? c("Enter a number above zero.", "请填大于零的数字。")
      : !positive(eps)
        ? read?.state === "ready" && (read.issue === "fund" || read.issue === "currency")
          ? c("Pick another stock to see prices.", "换一只美股公司，就能看到对应价格。")
          : stock
            ? c("Enter earnings per share to see prices.", "填入每股收益，就能看到对应价格。")
            : c("Pick a stock to see prices.", "先选一只股票，就能看到对应价格。")
        : peg && !positive(growth)
          ? c("Enter the growth you expect to see prices.", "填入预计增长率，就能看到对应价格。")
          : !steps.length
            ? c("These numbers are too large.", "数字太大，算不出来。")
            : null;

  const cells = (step: PriceStep) => (
    <>
      <td className="figure px-2 py-3 text-right font-semibold">{dollars(step.value)}</td>
      {price !== null && (
        <td
          className={cn(
            "figure px-2 py-3 text-right",
            step.current || !step.gap
              ? "text-muted-foreground"
              : step.gap > 0
                ? "text-positive"
                : "text-negative",
          )}
        >
          {step.current
            ? c("Today", "现价")
            : signedPercent(step.gap, Math.abs(step.gap ?? 0) >= 100 ? 0 : 1)}
        </td>
      )}
    </>
  );

  return (
    <div className="grid max-w-5xl items-start gap-8 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="space-y-6">
        <div className="space-y-3">
          <StockPicker onPick={pick} />
          <div className="flex flex-wrap gap-2">
            {EXAMPLES.map((example) => (
              <ChipButton
                key={example.symbol}
                type="button"
                className="min-h-11 md:min-h-8"
                aria-pressed={stock?.symbol === example.symbol}
                variant={stock?.symbol === example.symbol ? "primary" : "outline"}
                onClick={() => pick(example)}
              >
                {example.symbol}
              </ChipButton>
            ))}
          </div>
        </div>

        {stock && (
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <ReadingQuotesIcon ticker={stock.symbol} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{stock.symbol}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {c(stock.name, chineseName(stock.symbol, stock.name) ?? stock.name)}
                </p>
              </div>
              {loading ? (
                <PendingValue />
              ) : (
                price !== null && (
                  <p className="text-right">
                    <span className="figure block font-semibold">{dollars(price)}</span>
                    <span className="block text-xs text-muted-foreground">
                      {c("Price", "现价")}
                    </span>
                  </p>
                )
              )}
            </div>
            <div aria-live="polite" className="text-sm leading-6 text-muted-foreground">
              {loading && <span className="sr-only">{c("Loading…", "正在读取…")}</span>}
              {read?.state === "failed" && (
                <div className="space-y-2">
                  <p>{c(`Couldn't load ${stock.symbol}.`, `没有读到 ${stock.symbol} 的数据。`)}</p>
                  <Button variant="outline" size="sm" onClick={() => pick(stock)}>
                    {c("Retry", "重试")}
                  </Button>
                </div>
              )}
              {read?.state === "ready" && read.issue && (
                <p>{issueText(read.issue, stock.symbol)}</p>
              )}
            </div>
          </div>
        )}

        {stock && (
          <div className="space-y-5">
            <SegmentedControl<Mode>
              label={c("Method", "估值方法")}
              semantics="radio"
              value={mode}
              onChange={(next) => {
                setMode(next);
                setOwn("");
              }}
              options={[
                { value: "pe", label: c("By P/E", "按市盈率") },
                { value: "peg", label: c("By growth (PEG)", "按增长率（PEG）") },
              ]}
            />
            <div>
              <div className="flex items-center gap-1.5 text-sm font-medium">
                <label htmlFor="valuation-eps">
                  {c("Earnings per share (USD)", "每股收益（美元）")}
                </label>
                <InfoTip label={c("About earnings per share", "每股收益说明")}>
                  {c(
                    "Profit over the past 12 months divided by shares. Change it to the figure you expect.",
                    "过去 12 个月的利润除以股数。也可以改成你预期的数字。",
                  )}
                </InfoTip>
              </div>
              <Input
                id="valuation-eps"
                className="figure mt-2 h-11 text-base md:text-sm"
                type="number"
                min="0"
                step="any"
                inputMode="decimal"
                disabled={loading}
                aria-invalid={invalid(eps)}
                value={eps}
                onChange={(event) => setEps(event.target.value)}
              />
            </div>
            {peg && (
              <div>
                <label htmlFor="valuation-growth" className="text-sm font-medium">
                  {c("Expected yearly earnings growth (%)", "预计每股收益每年增长（%）")}
                </label>
                <Input
                  id="valuation-growth"
                  className="figure mt-2 h-11 text-base md:text-sm"
                  type="number"
                  min="0"
                  step="any"
                  inputMode="decimal"
                  placeholder={c("e.g. 20", "例如 20")}
                  aria-invalid={invalid(growth)}
                  value={growth}
                  onChange={(event) => setGrowth(event.target.value)}
                />
              </div>
            )}
          </div>
        )}
      </div>

      <Card className="min-w-0 p-4 sm:p-6">
        <div className="flex items-center gap-1.5">
          <h2 className="text-[1.0625rem] font-semibold">
            {peg
              ? c("Value per share at each PEG", "不同 PEG 下，每股值多少")
              : c("Value per share at each P/E", "不同市盈率下，每股值多少")}
          </h2>
          <InfoTip label={peg ? c("About PEG", "PEG 说明") : c("About P/E", "市盈率说明")}>
            {peg
              ? c(
                  "PEG = P/E ÷ yearly growth. At PEG 1 and 20% growth, the P/E is 20.",
                  "PEG = 市盈率 ÷ 每年增长率。PEG 为 1、每年增长 20% 时，对应 20 倍市盈率。",
                )
              : c(
                  "P/E = price ÷ earnings per share. A higher P/E means paying more for the same profit.",
                  "市盈率 = 股价 ÷ 每股收益。倍数越高，等于为同样的利润付更多钱。",
                )}
          </InfoTip>
        </div>
        <div aria-live="polite">
          {current && (
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {peg
                ? c(
                    `Today's price equals a PEG of ${multipleText(current.multiple)}.`,
                    `现价相当于 PEG ${multipleText(current.multiple)}。`,
                  )
                : c(
                    `Today's price is ${multipleText(current.multiple)} times earnings.`,
                    `现价相当于 ${multipleText(current.multiple)} 倍市盈率。`,
                  )}
            </p>
          )}
          {hint && <p className="py-8 text-sm text-muted-foreground">{hint}</p>}
          {loading && (
            <div className="py-10">
              <PendingValue className="justify-start" />
            </div>
          )}
        </div>
        {!hint && !loading && (
          <table className="mt-4 w-full text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th scope="col" className="px-2 pb-2 text-left font-medium">
                  {peg ? "PEG" : c("P/E", "市盈率")}
                </th>
                <th scope="col" className="px-2 pb-2 text-right font-medium">
                  {c("Value per share", "每股价值")}
                </th>
                {price !== null && (
                  <th scope="col" className="px-2 pb-2 text-right font-medium">
                    {c("vs. price", "比现价")}
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {steps.map((step) => (
                <tr
                  key={step.current ? "current" : step.multiple}
                  className={step.current ? "bg-muted" : undefined}
                >
                  <th scope="row" className="figure px-2 py-3 text-left font-medium">
                    {peg
                      ? multipleText(step.multiple)
                      : c(
                          `${multipleText(step.multiple)}×`,
                          `${multipleText(step.multiple)} 倍`,
                        )}{" "}
                    {peg && (
                      <span className="ml-2 text-xs font-normal text-muted-foreground">
                        {c(`P/E ${multipleText(step.pe)}`, `${multipleText(step.pe)} 倍市盈率`)}
                      </span>
                    )}
                  </th>
                  {cells(step)}
                </tr>
              ))}
              <tr>
                <th scope="row" className="px-2 py-2 text-left font-medium">
                  <div className="w-28">
                    <Input
                      className="figure h-11 text-base md:text-sm"
                      type="number"
                      min="0"
                      step="any"
                      inputMode="decimal"
                      aria-label={
                        peg ? c("Your own PEG", "自己填 PEG") : c("Your own P/E", "自己填市盈率")
                      }
                      placeholder={c("Your own", "自己填")}
                      aria-invalid={invalid(own)}
                      value={own}
                      onChange={(event) => setOwn(event.target.value)}
                    />
                  </div>
                </th>
                {ownStep ? (
                  cells(ownStep)
                ) : (
                  <td
                    colSpan={price !== null ? 2 : 1}
                    className="px-2 py-3 text-right text-xs text-muted-foreground"
                  >
                    {invalid(own) && c("Enter a number above zero.", "请填大于零的数字。")}
                  </td>
                )}
              </tr>
            </tbody>
          </table>
        )}
        {stock && !hint && !loading && (
          <p className="mt-4 text-xs leading-5 text-muted-foreground">
            {c(
              "A calculation, not a price target. Data from Yahoo Finance, may be delayed.",
              "仅为推算，不是目标价。数据来自 Yahoo Finance，可能有延迟。",
            )}
          </p>
        )}
      </Card>
    </div>
  );
}
