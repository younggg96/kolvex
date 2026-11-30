"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { SecLink, useFreeResearch } from "@/components/decision/SecData";
import { useFinancialFormat } from "@/components/decision/StockFinancialData";
import { useCopy } from "@/components/decision/shared";
import { AvatarRail } from "@/components/ui/avatar-rail";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import CompanyLogo from "@/components/ui/company-logo";
import { InfoTip } from "@/components/ui/info-tip";
import {
  FEATURED_INSTITUTIONS,
  PELOSI_TRADES_PATH,
  featuredHoldings,
  houseDisclosureUrl,
  pelosiDisclosures,
  stockReturnPath,
  type PelosiDisclosure,
} from "@/lib/featuredInvestors";
import {
  INSTITUTIONS_KEY,
  institutionKey,
  type Institution,
  type InstitutionManager,
} from "@/lib/freeResearch";
import { cn } from "@/lib/utils";
import {
  HoldingRowsSkeleton,
  PortfolioReturnChart,
  ReturnPlotSkeleton,
  SpotlightStatus,
  StockReturnChart,
} from "./InvestorReturnChart";
import { Skeleton } from "@/components/ui/skeleton";
import {
  FeaturedInvestorPortrait,
  FeaturedInvestorPortraitCredits,
} from "./FeaturedInvestorPortrait";
import { superinvestorHref } from "./shared";

const PELOSI = "pelosi";
const FEATURED_PERSON_NAMES: Partial<Record<number, { en: string; zh: string }>> = {
  1350694: { en: "Ray Dalio", zh: "达利欧" },
  1065521: { en: "Masayoshi Son", zh: "孙正义" },
};

export default function FeaturedInvestors() {
  const c = useCopy();
  const [selected, setSelected] = useState(String(FEATURED_INSTITUTIONS[0].cik));
  const list = useFreeResearch<{ managers: InstitutionManager[] }>(INSTITUTIONS_KEY);
  const manager = list.data?.managers.find(({ cik }) => String(cik) === selected);
  const choices = [
    ...FEATURED_INSTITUTIONS.map(({ cik, en, zh }) => {
      const name = FEATURED_PERSON_NAMES[cik] ?? { en, zh };
      const id = String(cik);
      return { id, label: c(name.en, name.zh), monogramName: name.en };
    }),
    { id: PELOSI, label: c("Pelosi", "佩洛西"), monogramName: "Nancy Pelosi" },
  ];
  const choice = choices.find(({ id }) => id === selected);

  return (
    <section aria-labelledby="featured-investors-heading" className="min-w-0 space-y-4">
      <h2 id="featured-investors-heading" className="text-xl font-semibold">
        {c("Featured investors", "明星投资者")}
      </h2>
      <AvatarRail
        items={choices.map(({ id, label, monogramName }) => ({
          id,
          label,
          avatar: <FeaturedInvestorPortrait id={id} name={monogramName} />,
        }))}
        label={c("Choose a featured investor", "选择明星投资者")}
        selected={selected}
        onSelect={setSelected}
      />
      <Card className="min-w-0 p-4 md:p-6">
        {selected === PELOSI ? (
          <PelosiSpotlight />
        ) : manager && choice ? (
          <InstitutionSpotlight key={manager.id} manager={manager} person={choice} />
        ) : list.loading || list.error ? (
          <SpotlightStatus
            loading={list.loading}
            skeleton={<InstitutionSpotlightSkeleton />}
            text={
              list.loading
                ? c("Loading investor directory…", "正在加载机构名单…")
                : c("Investor directory could not be loaded.", "机构名单加载失败。")
            }
            retry={list.refresh}
          />
        ) : (
          <SpotlightStatus
            text={c(
              "This institution’s filings are unavailable in the directory.",
              "名单中暂无这家机构的申报。",
            )}
          />
        )}
      </Card>
      <FeaturedInvestorPortraitCredits />
    </section>
  );
}

/** The institution spotlight's frame while the directory loads: header, top holdings, return chart. */
function InstitutionSpotlightSkeleton() {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex items-center gap-3">
          <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
          <div>
            <div className="flex h-6 items-center">
              <Skeleton className="h-4 w-20 rounded-md" />
            </div>
            <div className="mt-1 flex h-4 items-center">
              <Skeleton className="h-3 w-48 rounded-md" />
            </div>
          </div>
        </div>
        <Skeleton className="h-9 w-32 rounded-full" />
      </div>
      <div className="grid min-w-0 gap-5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="min-w-0">
          <div className="mb-2 flex h-6 items-center justify-between gap-2">
            <Skeleton className="h-4 w-28 rounded-md" />
            <Skeleton className="h-3 w-14 rounded-md" />
          </div>
          <HoldingRowsSkeleton />
        </div>
        <div className="min-w-0 space-y-3 md:border-l md:border-border md:pl-5">
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-5 w-40 rounded-md" />
            <Skeleton className="h-10 w-48 rounded-full" />
          </div>
          <ReturnPlotSkeleton />
        </div>
      </div>
    </div>
  );
}

function SpotlightHeader({
  title,
  detail,
  action,
  children,
}: {
  title: string;
  detail?: string;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
      <div className="flex min-w-0 items-center gap-3">
        {children}
        <div className="min-w-0">
          <h3 className="break-words text-base font-semibold">{title}</h3>
          {detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

function InstitutionSpotlight({
  manager,
  person,
}: {
  manager: InstitutionManager;
  person: { id: string; label: string; monogramName: string };
}) {
  const c = useCopy();
  const f = useFinancialFormat();
  const resource = useFreeResearch<Institution>(institutionKey(manager.id));
  const data = resource.error ? undefined : resource.data;
  const rows = data?.filing ? featuredHoldings(data.holdings) : [];
  const filing = data?.filing;
  const institutionName = c(manager.name, manager.profile?.zhName ?? manager.name);

  return (
    <div className="space-y-4">
      <SpotlightHeader
        title={person.label}
        detail={
          filing
            ? c(
                `${institutionName} · 13F as of ${f.date(filing.period)}`,
                `${institutionName} · 13F 持仓截至 ${f.date(filing.period)}`,
              )
            : institutionName
        }
        action={
          <Button variant="outline" size="sm" asChild>
            <Link href={superinvestorHref(manager.id)}>
              {c("Full filing holdings", "查看全部持仓")}{" "}
              <ChevronRight className="h-4 w-4" aria-hidden />
            </Link>
          </Button>
        }
      >
        <FeaturedInvestorPortrait id={person.id} name={person.monogramName} />
      </SpotlightHeader>
      <div className="grid min-w-0 gap-5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h4 className="flex items-center gap-1.5 text-sm font-semibold">
              {c("Top 5 disclosed holdings", "前五大披露持仓")}
              <InfoTip label={c("How weights are calculated", "占比计算方式")}>
                {c(
                  "Weights use all reported share positions excluding options, including ETFs.",
                  "占比以该份 13F 中非期权的股份类持仓总市值为基准，含 ETF。",
                )}
              </InfoTip>
            </h4>
            {filing && (
              <span className="text-xs text-muted-foreground">
                <SecLink href={filing.source_url}>{c("SEC filing", "SEC 原文")}</SecLink>
              </span>
            )}
          </div>
          {resource.loading || resource.error ? (
            <SpotlightStatus
              loading={resource.loading}
              skeleton={<HoldingRowsSkeleton />}
              text={
                resource.loading
                  ? c("Loading holdings…", "正在加载持仓…")
                  : c("Holdings could not be loaded.", "持仓加载失败。")
              }
              retry={resource.refresh}
            />
          ) : rows.length ? (
            <ul className="divide-y divide-border">
              {rows.map((row) => (
                <li
                  key={row.cusip}
                  className="flex min-h-12 items-center justify-between gap-3 px-2 py-2"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <CompanyLogo
                      symbol={row.ticker ?? row.issuer}
                      name={row.issuer}
                      size="sm"
                      className="shrink-0"
                    />
                    <span className="min-w-0">
                      <span className="figure block text-sm font-medium">
                        {row.ticker ?? row.cusip}
                      </span>
                      <span className="block break-words text-xs text-muted-foreground">
                        {row.issuer}
                      </span>
                    </span>
                  </span>
                  <span className="figure shrink-0 text-right text-sm font-semibold">
                    {f.percent(row.weight)}
                    <span
                      className="ml-auto mt-1 block h-1 w-16 overflow-hidden rounded-full bg-muted"
                      aria-hidden
                    >
                      <span
                        className="block h-full rounded-full bg-primary/60"
                        style={{ width: `${row.weight * 100}%` }}
                      />
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <SpotlightStatus
              text={c("No stock positions in the available filing.", "当前申报暂无股票持仓数据。")}
            />
          )}
        </div>
        <div className="min-w-0 md:border-l md:border-border md:pl-5">
          <PortfolioReturnChart manager={manager.id} />
        </div>
      </div>
    </div>
  );
}

function HoldingRow({
  active,
  select,
  children,
}: {
  active: boolean;
  select?: () => void;
  children: ReactNode;
}) {
  const className = cn(
    "flex min-h-12 w-full items-center justify-between gap-3 rounded-lg px-2 py-2 text-left",
    select &&
      "hover:bg-muted/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary",
    active && "bg-muted",
  );
  return select ? (
    <button type="button" className={className} aria-pressed={active} onClick={select}>
      {children}
    </button>
  ) : (
    <div className={className}>{children}</div>
  );
}

function PelosiSpotlight() {
  const c = useCopy();
  const f = useFinancialFormat();
  const resource = useFreeResearch<{ trades: PelosiDisclosure[] }>(`/api${PELOSI_TRADES_PATH}`);
  const [selected, setSelected] = useState<number>();
  const rows = resource.data && !resource.error ? pelosiDisclosures(resource.data.trades) : [];
  const chartable = rows.filter((row) => stockReturnPath(row.ticker));
  const active = chartable.find((row) => row.id === selected) ?? chartable[0];
  const ticker = active?.ticker;
  const path = stockReturnPath(ticker);
  const directions = {
    buy: c("Buy", "买入"),
    sell: c("Sell", "卖出"),
    exchange: c("Exchange", "交换"),
    other: c("Other", "其他"),
  };
  return (
    <div className="space-y-4">
      <SpotlightHeader
        title={c("Nancy Pelosi", "南希·佩洛西")}
        detail={c("U.S. House transaction disclosures", "美国众议院交易披露")}
      >
        <FeaturedInvestorPortrait id={PELOSI} name="Nancy Pelosi" />
      </SpotlightHeader>
      <div className="grid min-w-0 gap-5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="min-w-0 space-y-2">
          <h4 className="flex items-center gap-1.5 text-sm font-semibold">
            {c("Recent disclosed trades", "近期披露交易")}
            <InfoTip label={c("About these disclosures", "披露说明")}>
              {c(
                "Amounts are disclosed in ranges. Portfolio weights and trade returns are unavailable.",
                "披露仅提供交易金额区间，无法计算持仓占比或交易收益。",
              )}
            </InfoTip>
          </h4>
          {resource.loading || resource.error ? (
            <SpotlightStatus
              loading={resource.loading}
              skeleton={<HoldingRowsSkeleton />}
              text={
                resource.loading
                  ? c("Loading disclosures…", "正在加载交易披露…")
                  : c("Disclosures could not be loaded.", "交易披露加载失败。")
              }
              retry={resource.refresh}
            />
          ) : rows.length ? (
            <ul className="divide-y divide-border">
              {rows.map((row) => {
                const source = houseDisclosureUrl(row.source_url);
                return (
                  <li key={row.id} className="flex items-center gap-2">
                    <HoldingRow
                      active={row.id === active?.id}
                      select={stockReturnPath(row.ticker) ? () => setSelected(row.id) : undefined}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        {row.ticker && (
                          <CompanyLogo symbol={row.ticker} size="sm" className="shrink-0" />
                        )}
                        <span className="min-w-0">
                          <span className="figure block text-sm font-medium">
                            {row.ticker || "—"} · {directions[row.direction]}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {f.date(row.trade_date)}
                          </span>
                        </span>
                      </span>
                      <span className="figure text-right text-xs">{row.amount_range ?? "—"}</span>
                    </HoldingRow>
                    {source && (
                      <a
                        href={source}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-11 shrink-0 items-center px-1 text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
                        aria-label={c(
                          `Filing dated ${f.date(row.filed_date)}`,
                          `${f.date(row.filed_date)} 的申报原文`,
                        )}
                      >
                        {c("Filing", "原文")}
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <SpotlightStatus
              text={c("No matching House disclosures are available.", "暂无可用的众议院交易披露。")}
            />
          )}
        </div>
        <div className="min-w-0 md:border-l md:border-border md:pl-5">
          {resource.data && !resource.loading && !resource.error && (
            <StockReturnChart stock={ticker && path ? { ticker, path } : undefined} />
          )}
        </div>
      </div>
    </div>
  );
}
