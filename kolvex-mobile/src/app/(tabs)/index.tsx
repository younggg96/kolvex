// The Web's Markets page (components/decision/Market.tsx) on a phone: no page heading,
// a pill tab bar (overview, trends, calendar, macro, CTA), then the overview sections.
import { useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { MenuHeader } from "../../components/AppDrawer";
import { Filters } from "../../components/Content";
import {
  ComparisonTable,
  InstrumentRow,
  ViewToggle,
  type RangeKey,
} from "../../components/MarketCards";
import { CompanyLogo } from "../../components/CompanyLogo";
import { CtaTab } from "../../components/CtaView";
import { FearGreedCard } from "../../components/FearGreedCard";
import { KolSentimentCard } from "../../components/SentimentDigest";
import { MarketRiskCard } from "../../components/MarketRiskCard";
import { MarketWatchlist, RailHeading } from "../../components/MarketWatchlist";
import { OpinionStrength } from "../../components/OpinionStrength";
import { StockWatch } from "../../components/StockWatch";
import {
  Copy,
  EmbeddedPage,
  Glass,
  Page,
  Skeleton,
  phone,
  styles,
} from "../../components/UI";
import { catalogue } from "../../lib/featureApi";
import { BENCHMARKS, MARKET_GROUPS } from "../../lib/marketBenchmarks";
import { MARKET_RANGES } from "../../lib/marketObservations";
import { useTheme } from "../../lib/theme";
import { useDesktop } from "../../lib/layout";
import { DesktopColumns } from "../../components/DesktopColumns";
import { useResource } from "../../lib/useResource";
import { usePreferences } from "../../state/Preferences";
import Calendar from "../calendar";
import Macro from "../macro";

const TABS = [
  ["overview", "市场概览"],
  ["trends", "市场走势"],
  ["calendar", "事件日历"],
  ["macro", "宏观指标"],
  ["cta", "CTA 仓位"],
] as const;

export default function Markets() {
  const desktop = useDesktop();
  // In the URL, so links such as /dashboard/cta can open a tab.
  const params = useLocalSearchParams<{ tab?: string }>();
  const tab = TABS.find(([key]) => key === params.tab)?.[0] ?? "overview";
  const setTab = (value: string) => router.setParams({ tab: value });
  const [revision, setRevision] = useState(0);
  // Wide windows: the Web's tab pills at the top of the page, not floating.
  const tabs = desktop ? (
    <View style={{ alignSelf: "flex-start" }}>
      <Filters values={TABS} value={tab} onChange={setTab} />
    </View>
  ) : null;
  return (
    <Page
      title="行情"
      hideTitle
      onRefresh={() => setRevision((v) => v + 1)}
      floatingHeader={
        desktop ? undefined : (
          <MenuHeader>
            {(width) => (
              <Filters
                values={TABS}
                value={tab}
                onChange={setTab}
                maxWidth={width}
              />
            )}
          </MenuHeader>
        )
      }
    >
      {/* The other tabs put their own controls at the end of the tabs' row. */}
      {tab === "overview" && tabs}
      {tab === "overview" ? (
        <Overview revision={revision} />
      ) : (
        <EmbeddedPage key={`${tab}:${revision}`}>
          {tab === "trends" ? (
            <Trends revision={revision} lead={tabs} />
          ) : tab === "calendar" ? (
            <Calendar lead={tabs} />
          ) : tab === "cta" ? (
            <CtaTab lead={tabs} />
          ) : (
            <Macro lead={tabs} />
          )}
        </EmbeddedPage>
      )}
    </Page>
  );
}

/** The Web's MarketRangeControls at phone size: a compact range track and a view switch. */
function RangeControls({
  range,
  setRange,
  view,
  setView,
}: {
  range: RangeKey;
  setRange: (range: RangeKey) => void;
  view: "card" | "list";
  setView: (view: "card" | "list") => void;
}) {
  const { locale } = usePreferences();
  const desktop = useDesktop();
  // Phones fit three ranges and scroll; wide windows show all seven like the Web.
  const width = desktop ? undefined : phone(156);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      {view === "card" ? (
        <View style={{ maxWidth: width, flexShrink: 1 }}>
          <Filters
            size="sm"
            maxWidth={width}
            values={MARKET_RANGES.map(
              (item) =>
                [item.key, locale === "en" ? item.en : item.zh] as const,
            )}
            value={range}
            onChange={(value) => setRange(value as RangeKey)}
          />
        </View>
      ) : desktop ? (
        <Copy size={14} muted>
          多区间表现对比
        </Copy>
      ) : null}
      <ViewToggle value={view} onChange={setView} />
    </View>
  );
}

function Overview({ revision }: { revision: number }) {
  const desktop = useDesktop();
  const [range, setRange] = useState<RangeKey>("1D");
  const [view, setView] = useState<"card" | "list">("card");
  return (
    <>
      <View style={{ gap: 12 }}>
        <View style={[styles.row, { gap: 8 }]}>
          <Copy size={20} bold>
            市场指数
          </Copy>
          <RangeControls
            range={range}
            setRange={setRange}
            view={view}
            setView={setView}
          />
        </View>
        {view === "card" ? (
          <InstrumentRow
            instruments={BENCHMARKS}
            range={range}
            revision={revision}
          />
        ) : (
          <ComparisonTable instruments={BENCHMARKS} revision={revision} />
        )}
      </View>
      {desktop ? (
        // The Web's grid: the stock lists beside a rail of fear & greed and creator updates.
        <DesktopColumns
          main={
            <>
              {/* The saved stocks are this list's 自选股 tab, as on the Web. */}
              <StockWatch revision={revision} range={range} />
            </>
          }
          rail={
            <>
              <FearGreedCard revision={revision} />
              <MarketRiskCard revision={revision} />
              <KolSentimentCard revision={revision} />
              <CreatorUpdates revision={revision} />
            </>
          }
        />
      ) : (
        <>
          <StockWatch revision={revision} range={range} />
          <FearGreedCard revision={revision} />
          <MarketWatchlist revision={revision} />
          <CreatorUpdates revision={revision} />
        </>
      )}
    </>
  );
}

/** The Web's Market trends tab: sectors, styles and cross-assets as card rows. */
function Trends({ revision, lead }: { revision: number; lead?: ReactNode }) {
  const { locale } = usePreferences();
  const [range, setRange] = useState<RangeKey>("1D");
  const [view, setView] = useState<"card" | "list">("card");
  const groups = MARKET_GROUPS.filter((group) => group.key !== "indices");
  return (
    <>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: lead ? "space-between" : "flex-end",
          gap: 12,
        }}
      >
        {lead}
        <RangeControls
          range={range}
          setRange={setRange}
          view={view}
          setView={setView}
        />
      </View>
      {view === "list" ? (
        <ComparisonTable
          instruments={groups.flatMap((group) => group.instruments)}
          revision={revision}
        />
      ) : (
        groups.map((group) => (
          <View key={group.key} style={{ gap: 12 }}>
            <Copy size={20} bold localize={false}>
              {locale === "en" ? group.en : group.zh}
            </Copy>
            <InstrumentRow
              instruments={group.instruments}
              range={range}
              revision={revision}
            />
          </View>
        ))
      )}
      <Copy size={12} muted>
        ETF 是行业或风格的代表，不是指数点位。收益率与利差使用百分点变动；FRED
        为每日观测数据，不提供盘中走势。
      </Copy>
    </>
  );
}

/** The Web's "Creator updates": the five latest opinion shifts, newest first. */
function CreatorUpdates({ revision }: { revision: number }) {
  const t = useTheme();
  const desktop = useDesktop();
  const r = useResource(`market-creator-updates:${revision}`, (signal) =>
    catalogue(signal),
  );
  const consensus = new Map(
    (r.data?.stocks ?? []).map((stock) => [stock.ticker, stock]),
  );
  const shifts = [...(r.data?.changes ?? [])]
    .sort((a, b) => b.current_date.localeCompare(a.current_date))
    .slice(0, 5);
  return (
    <View style={{ gap: 12 }}>
      <RailHeading
        title="博主新动态"
        action="查看全部"
        label="查看全部观点"
        onPress={() => router.navigate("/opinions")}
      />
      <Glass
        clear
        style={
          desktop
            ? { padding: 16 }
            : { paddingHorizontal: 12, paddingVertical: 4 }
        }
      >
        {r.loading && !r.data ? (
          <View style={{ gap: 12, paddingVertical: 12 }}>
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} height={16} />
            ))}
          </View>
        ) : r.error && !r.data ? (
          <View style={{ paddingVertical: 16, alignItems: "center", gap: 8 }}>
            <Copy size={14}>暂时无法加载博主动态。</Copy>
          </View>
        ) : !shifts.length ? (
          <View style={{ paddingVertical: 16, alignItems: "center" }}>
            <Copy size={14} muted>
              暂时没有博主新动态。
            </Copy>
          </View>
        ) : (
          shifts.map((shift, index) => (
            <Pressable
              key={shift.ticker}
              accessibilityRole="button"
              onPress={() =>
                router.push(`/stock/${encodeURIComponent(shift.ticker)}`)
              }
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                minHeight: 44,
                borderTopWidth: index && !desktop ? 1 : 0,
                borderColor: t.border,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <View
                style={{
                  flex: 1,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <CompanyLogo
                  symbol={shift.ticker}
                  size={desktop ? 20 : phone(24)}
                />
                <Copy size={14} bold lines={1} localize={false}>
                  {shift.ticker}
                </Copy>
              </View>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
              >
                <OpinionStrength
                  value={consensus.get(shift.ticker)?.avg_score}
                  size={12}
                />
                <View
                  style={{ width: 1, height: 12, backgroundColor: t.border }}
                />
                {shift.change == null ? (
                  <Copy size={12} muted>
                    首次覆盖
                  </Copy>
                ) : (
                  <OpinionStrength value={shift.change} change barsOnly />
                )}
              </View>
            </Pressable>
          ))
        )}
      </Glass>
    </View>
  );
}
