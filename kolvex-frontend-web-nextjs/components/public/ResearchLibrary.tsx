"use client";

import { useState } from "react";
import Link from "next/link";
import { SearchInput } from "@/components/ui/search-input";
import { Button } from "@/components/ui/button";
import { useCopy } from "@/components/decision/shared";
import { matchesReport } from "@/lib/researchDiscovery";
import type { TradingAnalysis } from "@/lib/tradingAnalysisApi";
import { ReadingPagination, ResearchList } from "./ReadingElements";
import { PUBLIC_PAGE_SIZE } from "@/lib/publicRoutes";

export function ResearchLibrary({
  items,
  total,
  page,
  path,
}: {
  items: TradingAnalysis[];
  total: number;
  page: number;
  /** `/research` or `/en/research`: pagination stays on the route being read. */
  path: string;
}) {
  const c = useCopy();
  const [query, setQuery] = useState("");
  const [direction, setDirection] = useState("");
  const [index, setIndex] = useState<TradingAnalysis[] | null>(
    items.length === total ? items : null,
  );
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function load() {
    if (index || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const result = await fetch("/api/research-index");
      if (!result.ok) throw new Error();
      setIndex(await result.json());
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  const filtering = !!(direction || query.trim());
  const list = filtering ? index?.filter((r) => matchesReport(r, query, direction)) : items;
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <SearchInput
          containerClassName="w-full sm:w-60"
          placeholder={c("Ticker or Chinese name", "股票代码或中文名")}
          aria-label={c("Search all reports", "搜索全部报告")}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (e.target.value.trim() || direction) void load();
          }}
        />
        <div className="flex gap-1">
          {[
            ["", c("All", "全部")],
            ["BUY", c("Bullish", "看多")],
            ["HOLD", c("Neutral", "中性")],
            ["SELL", c("Bearish", "看空")],
          ].map(([key, label]) => (
            <Button
              key={key}
              variant={direction === key ? "secondary" : "ghost"}
              size="sm"
              aria-pressed={direction === key}
              onClick={() => {
                setDirection(key);
                if (key || query.trim()) void load();
              }}
            >
              {label}
            </Button>
          ))}
        </div>
        <Link
          className="ml-auto text-sm font-medium text-positive hover:underline"
          href="/research/performance"
        >
          {c("Track record →", "历史表现 →")}
        </Link>
      </div>
      {!list ? (
        failed ? (
          <Button variant="outline" onClick={load}>
            {c("Loading failed · Retry", "加载失败，重试")}
          </Button>
        ) : (
          <p role="status">{c("Searching…", "正在搜索…")}</p>
        )
      ) : list.length ? (
        <ResearchList items={list} latest={!filtering && page === 1} />
      ) : (
        <p className="py-10 text-muted-foreground">
          {c("No matching research.", "没有匹配的报告。")}
        </p>
      )}
      {!filtering && (
        <ReadingPagination page={page} total={total} size={PUBLIC_PAGE_SIZE} path={path} />
      )}
    </>
  );
}
