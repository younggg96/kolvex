import { type ReactNode } from "react";
import { usePreferences } from "../../state/Preferences";
import { useTheme } from "../../lib/theme";
import { useText } from "../../lib/i18n";
import { useResource } from "../../lib/useResource";
import { managers } from "../../lib/freeResearchApi";
import { activityRun } from "../../lib/optionsActivityApi";
import { formatPremium } from "../../lib/optionsActivity";
import { congressTrades } from "../../lib/congressApi";
import { flowPicks, memberPicks } from "../../lib/searchFlows";
import {
  readPersonUpdates,
  isFedOfficial,
  personAvatar,
} from "../../lib/personUpdates";
import type { SearchHistoryItem } from "../../lib/searchHistory";
import { CompanyLogo } from "../CompanyLogo";
import { PersonAvatar } from "../PersonAvatar";
import { InvestorAvatar, useInvestorByline } from "../Superinvestors";
import { SESSION_LABELS } from "../OptionsActivity";
import { Copy, Failure, Glass } from "../UI";
import { ResultRowsSkeleton } from "../Skeletons";
import { DiscoverySection, LatestRows, type Pick } from "./DiscoveryCards";
import { ResultList, ResultRow, SearchGroup } from "./SearchSections";

const sides = { buy: "买入", sell: "卖出", exchange: "交换", other: "其他" };
type Row = Pick & { leading?: ReactNode; trailing?: ReactNode };

export function useSearchFlows(
  query: string,
  stocks: { ticker: string }[],
  filter: string,
  user: string | undefined,
  open: (item: SearchHistoryItem) => void,
  go: (href: string) => void,
) {
  const text = useText();
  const t = useTheme();
  const { locale } = usePreferences();
  const byline = useInvestorByline();
  const flows = filter === "all" || filter === "flows";
  const updates = filter === "all" || filter === "updates";
  const institutions = useResource("search-institutions", managers, 50000, {
    cache: true,
  });
  const people = useResource("person-updates:0", readPersonUpdates, 20000, {
    cache: true,
  });
  const options = useResource(
    "search-options:" + user,
    (signal) =>
      user ? activityRun(null, user, signal) : Promise.resolve(null),
    25000,
  );
  const ticker = stocks[0]?.ticker;
  const lookup = flows && query.length >= 2 ? query : "";
  const congress = useResource(
    `search-congress:${user}:${lookup}:${lookup ? ticker : ""}`,
    async (signal) => {
      if (!user || !lookup) return [];
      await new Promise((resolve) => setTimeout(resolve, 300));
      if (signal.aborted) return [];
      const filters = ["member=" + encodeURIComponent(lookup)];
      if (ticker) filters.push("ticker=" + encodeURIComponent(ticker));
      const pages = await Promise.allSettled(
        filters.map((f) => congressTrades(f, 1, user, signal)),
      );
      if (pages.every((p) => p.status === "rejected"))
        throw new Error("暂时无法加载国会交易。");
      return pages.flatMap((p) =>
        p.status === "fulfilled" ? p.value.trades : [],
      );
    },
    20000,
  );
  const latest = useResource(
    "search-congress-latest:" + user,
    (signal) =>
      user ? congressTrades("", 1, user, signal) : Promise.resolve(null),
    20000,
  );
  const picks = flowPicks(
    query,
    stocks,
    institutions.data?.managers ?? [],
    options.data,
    people.data ?? [],
  );
  // Money flows and person updates apart: wide windows give them separate columns.
  const sections: ReactNode[] = [];
  const updateSections: ReactNode[] = [];
  const size = query ? 32 : 26;
  let pending = false,
    failed = false,
    matched = false;
  function section(
    title: string,
    href: string,
    rows: Row[],
    source: { loading: boolean; error?: string; refresh: () => void },
    into = sections,
  ) {
    if (query) {
      pending ||= source.loading;
      failed ||= !!source.error;
      matched ||= !!rows.length;
      if (!rows.length && !source.error) return;
      into.push(
        <SearchGroup key={href} title={title}>
          <ResultList>
            {rows.map(({ key, ...row }) => (
              <ResultRow key={key} {...row} />
            ))}
            {!!source.error && (
              <Failure message={source.error} retry={source.refresh} />
            )}
          </ResultList>
        </SearchGroup>,
      );
    } else if (rows.length)
      into.push(
        <LatestRows
          key={href}
          title={title}
          onViewAll={() => go(href)}
          rows={rows}
        />,
      );
    else
      into.push(
        <DiscoverySection key={href} title={title} onViewAll={() => go(href)}>
          <Glass style={{ padding: 12 }}>
            {source.loading ? (
              <ResultRowsSkeleton count={3} />
            ) : source.error ? (
              <Failure message={source.error} retry={source.refresh} />
            ) : (
              <Copy muted size={13}>
                暂无数据
              </Copy>
            )}
          </Glass>
        </DiscoverySection>,
      );
  }
  if (!query || flows) {
    section(
      "超级投资者",
      "/superinvestors",
      picks.managers.map((m) => {
        const item = {
          title: m.name,
          detail: byline(m.id, false, m.profile) || "13F",
          href: "/superinvestor/" + encodeURIComponent(m.id),
        };
        return {
          ...item,
          key: m.id,
          leading: <InvestorAvatar id={m.id} name={m.name} size={size} />,
          onPress: () => open(item),
        };
      }),
      institutions,
    );
    if (user) {
      const members = query
        ? memberPicks(congress.data ?? [], query)
        : (latest.data?.trades ?? []).slice(0, 6).map((trade) => ({
            trade,
            href:
              "/congress-trades?member=" +
              encodeURIComponent(trade.member_name),
          }));
      section(
        "国会议员交易",
        "/congress-trades",
        members.map(({ trade, href }) => ({
          key: String(trade.id),
          title: trade.member_name,
          detail: (
            <>
              <Copy
                size={query ? 14 : 12}
                bold
                color={
                  trade.direction === "buy"
                    ? t.accent
                    : trade.direction === "sell"
                      ? t.negative
                      : t.secondary
                }
              >
                {sides[trade.direction]}
              </Copy>
              {[trade.ticker || trade.asset_name, trade.amount_range]
                .filter(Boolean)
                .map((part) => ` · ${part}`)
                .join("")}
            </>
          ),
          leading: trade.ticker ? (
            <CompanyLogo symbol={trade.ticker} size={size} />
          ) : undefined,
          trailing: (
            <Copy size={12} muted localize={false}>
              {trade.filed_date}
            </Copy>
          ),
          onPress: () =>
            open({
              title: trade.member_name,
              detail: text("国会议员交易"),
              href,
            }),
        })),
        query ? congress : latest,
      );
      const run = options.data;
      section(
        "期权异动",
        "/options-activity",
        run
          ? picks.tickers.map((row) => ({
              key: row.symbol,
              title: row.symbol,
              detail: [
                run.trade_date,
                text(SESSION_LABELS[run.session]),
                text("看涨") + " " + formatPremium(row.call_premium),
                text("看跌") + " " + formatPremium(row.put_premium),
              ].join(" · "),
              leading: <CompanyLogo symbol={row.symbol} size={size} />,
              trailing: (
                <Copy
                  size={13}
                  bold
                  color={
                    row.net_premium > 0
                      ? t.chartUp
                      : row.net_premium < 0
                        ? t.chartDown
                        : t.secondary
                  }
                  localize={false}
                >
                  {formatPremium(row.net_premium, true)}
                </Copy>
              ),
              onPress: () =>
                open({
                  title: row.symbol,
                  detail: text("期权异动"),
                  href: "/stock/" + encodeURIComponent(row.symbol),
                }),
            }))
          : [],
        options,
      );
    } else if (!query || filter === "flows")
      sections.push(
        <Copy key="private" muted size={13}>
          登录后可查看国会交易和期权异动。
        </Copy>,
      );
  }
  if (!query || updates) {
    section(
      "动态",
      "/person-updates",
      picks.updates.map((u) => {
        const name = locale === "en" ? u.person : u.person_cn || u.person;
        return {
          key: u.id,
          title: name,
          detail: u.published_at.slice(0, 10) + " · " + u.title,
          leading: (
            <PersonAvatar
              label={name}
              src={personAvatar(u)}
              fedOfficial={isFedOfficial(u)}
              size={size}
            />
          ),
          onPress: () =>
            open({
              title: name,
              detail: text("动态"),
              href: "/person-updates?person=" + encodeURIComponent(u.person),
            }),
        };
      }),
      people,
      updateSections,
    );
  }
  return { sections, updateSections, pending, failed, matched };
}
