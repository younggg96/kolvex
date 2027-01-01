"use client";

import { useState } from "react";
import { InfoTip } from "@/components/ui/info-tip";
import { Card } from "@/components/ui/card";
import { ListLoadMore, ListRows, listFeedRowClass } from "@/components/ui/list-card";
import { Skeleton } from "@/components/ui/skeleton";
import { announcementLabels } from "@/lib/companyAnnouncements";
import { freeResearchKey, type SecFilings } from "@/lib/freeResearch";
import { cn } from "@/lib/utils";
import { SecLink, SecState, useFreeResearch } from "./SecData";
import { useCopy } from "./shared";
import { useFinancialFormat } from "./StockFinancialData";

const SHOWN = 8;

/** What the company itself told the SEC between its quarterly reports, newest first. */
export default function StockAnnouncements({ symbol }: { symbol: string }) {
  const c = useCopy();
  const f = useFinancialFormat();
  const [open, setOpen] = useState(false);
  const { data, loading, error, refresh } = useFreeResearch<SecFilings>(
    freeResearchKey(symbol, "filings"),
  );
  // A backend that predates this list sends none; that is not "no announcements".
  if (data && !data.announcements) return null;
  const rows = data?.announcements ?? [];
  return (
    <section aria-labelledby="stock-announcements-title" className="mt-10 min-w-0">
      <div className="flex items-center gap-2 pb-3">
        <h2 id="stock-announcements-title" className="text-xl font-semibold tracking-[-0.01em]">
          {c("Company announcements", "公司公告")}
        </h2>
        <InfoTip label={c("About company announcements", "公司公告说明")}>
          {c(
            "Filings the company made with the SEC other than annual and quarterly reports. The description follows the filing's item codes; open the filing for its details.",
            "公司向 SEC 提交的公告，不含年报和季报。说明按公告的项目编号生成，具体内容请打开原文。",
          )}
        </InfoTip>
      </div>
      <Card className="p-3 sm:p-4">
        <SecState
          skeleton={
            <div className="space-y-5 p-2">
              {[0, 1, 2, 3].map((row) => (
                <Skeleton key={row} className="h-5 w-full rounded-md" />
              ))}
            </div>
          }
          loading={loading}
          error={error}
          empty={!loading && !rows.length}
          retry={refresh}
          emptyText={c(
            "SEC has no recent announcements for this security.",
            "SEC 近期没有这只证券的公告。",
          )}
          errorText={c(
            "Company announcements could not be loaded. Try again.",
            "公司公告加载失败，请重试。",
          )}
        />
        {rows.length > 0 && (
          <ListRows>
            {(open ? rows : rows.slice(0, SHOWN)).map((row) => (
              <li
                key={row.accession}
                className={cn(listFeedRowClass, "flex flex-wrap items-baseline gap-x-3 gap-y-1")}
              >
                <time
                  dateTime={row.filed}
                  className="w-[6.5rem] shrink-0 whitespace-nowrap text-xs md:w-28 tabular-nums text-muted-foreground"
                >
                  {f.date(row.filed)}
                </time>
                <span className="min-w-0 flex-1 basis-32 text-sm font-medium leading-6">
                  <SecLink href={row.source_url}>
                    {announcementLabels(row)
                      .map((label) => c(...label))
                      .join(c("; ", "；"))}
                  </SecLink>
                </span>
                <span className="text-xs text-muted-foreground">{row.form}</span>
              </li>
            ))}
          </ListRows>
        )}
        {rows.length > SHOWN && (
          <ListLoadMore aria-expanded={open} onClick={() => setOpen((value) => !value)}>
            {open
              ? c("Show less", "收起")
              : c(`Show all ${rows.length}`, `查看全部 ${rows.length} 条公告`)}
          </ListLoadMore>
        )}
      </Card>
    </section>
  );
}
