"use client";

import { useId, useState } from "react";
import { SearchInput } from "@/components/ui/search-input";
import { useCopy } from "@/components/decision/shared";
import { useMarketStockSearch } from "@/hooks/useMarketStockSearch";
import type { MarketStock } from "@/lib/searchStocks";
import { cn } from "@/lib/utils";

/** Search every listed company and pick one in place; nothing navigates away. */
export function StockPicker({ onPick }: { onPick: (stock: MarketStock) => void }) {
  const c = useCopy();
  const listId = useId();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const query = text.trim();
  const search = useMarketStockSearch(query, { enabled: open, delay: 250 });
  const shown = open && Boolean(query);

  const pick = (stock: MarketStock) => {
    setText("");
    setOpen(false);
    onPick(stock);
  };

  return (
    <div className="relative">
      <SearchInput
        containerClassName="w-full"
        className="text-base md:text-sm"
        role="combobox"
        aria-label={c("Ticker or company name", "股票代码或公司名")}
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={listId}
        aria-activedescendant={shown && search.results[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        placeholder={c("Ticker or company name", "输入股票代码或公司名")}
        value={text}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(event) => {
          setText(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || !search.results.length) return;
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const step = event.key === "ArrowDown" ? 1 : -1;
            const count = search.results.length;
            setActive((index) => (index + step + count) % count);
          } else if (event.key === "Enter" && search.results[active]) {
            event.preventDefault();
            pick(search.results[active]);
          }
        }}
      />
      {shown && (
        <div
          // Keeps focus in the field, so a tap on a result is not lost to the blur.
          onMouseDown={(event) => event.preventDefault()}
          className="absolute inset-x-0 top-full z-30 mt-2 max-h-80 overflow-y-auto rounded-2xl border border-foreground/10 bg-card p-1 shadow-lg"
        >
          {!search.results.length && (
            <p role="status" className="px-3 py-3 text-sm text-muted-foreground">
              {search.pending
                ? c("Searching…", "搜索中…")
                : search.failed
                  ? c("Search unavailable. Try again.", "搜索暂不可用，请重试。")
                  : c("No matching company", "没有匹配的公司")}
            </p>
          )}
          <ul id={listId} role="listbox" aria-label={c("Matching companies", "匹配的公司")}>
            {search.results.map((stock, index) => (
              <li
                key={stock.symbol}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === active}
                onMouseEnter={() => setActive(index)}
                onClick={() => pick(stock)}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 py-1.5",
                  index === active && "bg-muted",
                )}
              >
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{stock.symbol}</span>
                  <span className="block truncate text-xs text-muted-foreground">{stock.name}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
