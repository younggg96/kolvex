import { useState, type ReactNode } from "react";
import { Image, Linking, Pressable, ScrollView, View } from "react-native";
import type { ImageSourcePropType } from "react-native";
import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import Svg, { Line, Polyline } from "react-native-svg";
import {
  FEATURED_INSTITUTIONS,
  PELOSI_TRADES_PATH,
  RETURN_RANGES,
  featuredHoldings,
  houseDisclosureUrl,
  pelosiDisclosures,
  portfolioReturnPoints,
  stockReturnPath,
  stockReturnPoints,
  type AdjustedHistory,
  type PelosiDisclosure,
  type PortfolioPerformance,
  type ReturnPoint,
  type ReturnRange,
} from "../lib/featuredInvestors";
import { signedPercent } from "../lib/format";
import { institutionKey, type InstitutionManager } from "../lib/freeResearch";
import { institution, managers } from "../lib/freeResearchApi";
import { apiRequest } from "../lib/http";
import { useDesktop } from "../lib/layout";
import { useTheme } from "../lib/theme";
import { useResource } from "../lib/useResource";
import { useAuth } from "../state/Auth";
import { usePreferences } from "../state/Preferences";
import { CompanyLogo } from "./CompanyLogo";
import { Filters } from "./Content";
import { Note, SecLink, useFormat } from "./SecResearch";
import { InvestorAvatar } from "./Superinvestors";
import { RailItem } from "./XOverview";
import {
  Button,
  Copy,
  Failure,
  Glass,
  LoadingStatus,
  Section,
  Skeleton,
  phone,
} from "./UI";

const PELOSI = "pelosi";
/** The Web names two funds by their founders in the picker and spotlight. */
const FEATURED_PERSON_NAMES: Partial<
  Record<number, { en: string; zh: string }>
> = {
  1350694: { en: "Ray Dalio", zh: "达利欧" },
  1065521: { en: "Masayoshi Son", zh: "孙正义" },
};
type Credit = {
  source: string;
  author: string;
  license?: { name: string; href: string };
};
type Portrait = { name: string; image: ImageSourcePropType } & (
  Credit | { source?: undefined }
);
const commons = "https://commons.wikimedia.org/wiki/File:";
const ccBy = (version: string) => ({
  name: `CC BY ${version}`,
  href: `https://creativecommons.org/licenses/by/${version}/`,
});
/** The Web's FeaturedInvestorPortrait photos and credits, bundled with the App. */
const PORTRAITS: Record<string, Portrait> = {
  "1067983": {
    name: "Warren Buffett",
    image: require("../../assets/superinvestors/portraits/warren-buffett.jpg"),
    source: `${commons}Warren_Buffett_in_2010_(cropped).jpg`,
    author: "The White House",
  },
  "1350694": {
    name: "Ray Dalio",
    image: require("../../assets/superinvestors/portraits/ray-dalio.jpg"),
    source: `${commons}Web_Summit_2018_-_Forum_-_Day_2,_November_7_HM1_7481_(44858045925).jpg`,
    author: "Harry Murphy / Web Summit via Sportsfile",
    license: ccBy("2.0"),
  },
  "1336528": {
    name: "Bill Ackman",
    image: require("../../assets/superinvestors/portraits/bill-ackman.jpg"),
    source: `${commons}Bill_Ackman_(26410186110)_(cropped).jpg`,
    author: "Senate Democrats",
    license: ccBy("2.0"),
  },
  "1697748": {
    name: "Cathie Wood",
    image: require("../../assets/superinvestors/portraits/cathie-wood.jpg"),
    source: `${commons}Cathie_Wood_ARK_Invest_Photo.jpg`,
    author: "Caroline Wood",
    license: {
      name: "CC BY-SA 4.0",
      href: "https://creativecommons.org/licenses/by-sa/4.0/",
    },
  },
  "1065521": {
    name: "Masayoshi Son",
    image: require("../../assets/superinvestors/portraits/masayoshi-son.jpg"),
    source: `${commons}Masayoshi_Son_(P066533-522034,_cropped).jpg`,
    author: "European Communities, 2025 / EC – Audiovisual Service",
    license: ccBy("4.0"),
  },
  "2045724": {
    name: "Leopold Aschenbrenner",
    image: require("../../assets/superinvestors/portraits/leopold-aschenbrenner.jpg"),
  },
  "1759760": {
    name: "Duan Yongping",
    image: require("../../assets/superinvestors/portraits/duan-yongping.jpg"),
  },
  "1029160": {
    name: "George Soros",
    image: require("../../assets/superinvestors/portraits/george-soros.jpg"),
    source: `${commons}George_Soros_47th_Munich_Security_Conference_2011_crop.jpg`,
    author: "Harald Dettenborn / Munich Security Conference",
    license: {
      name: "CC BY 3.0 DE",
      href: "https://creativecommons.org/licenses/by/3.0/de/",
    },
  },
  pelosi: {
    name: "Nancy Pelosi",
    image: require("../../assets/superinvestors/pelosi.png"),
    source: `${commons}Official_photo_of_Speaker_Nancy_Pelosi_in_2019.jpg`,
    author: "John Harrington / Office of the Speaker",
  },
};

/** The investor's photo, else the firm mark or monogram. */
function FeaturedPortrait({
  id,
  managerId,
  name,
  size,
}: {
  id: string;
  managerId?: string;
  name: string;
  size: number;
}) {
  const [failed, setFailed] = useState(false);
  const portrait = PORTRAITS[id];
  if (!portrait || failed)
    return <InvestorAvatar id={managerId ?? id} name={name} size={size} />;
  return (
    <Image
      source={portrait.image}
      onError={() => setFailed(true)}
      accessibilityIgnoresInvertColors
      style={{ width: size, height: size, borderRadius: size / 2 }}
    />
  );
}

/** The Web's 肖像来源 disclosure under the spotlight. */
function PortraitCredits() {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const credits = Object.values(PORTRAITS).filter(
    (portrait): portrait is Portrait & Credit => Boolean(portrait.source),
  );
  const link = (href: string, label: string) => (
    <Copy
      size={12}
      color={t.text}
      localize={false}
      role="link"
      onPress={() => void Linking.openURL(href).catch(() => undefined)}
    >
      {label}
    </Copy>
  );
  return (
    <View style={{ gap: 6 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((value) => !value)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          alignSelf: "flex-start",
          paddingVertical: 8,
        }}
      >
        <SymbolView
          name={{
            ios: open ? "arrowtriangle.down.fill" : "arrowtriangle.right.fill",
            android: open ? "arrow_drop_down" : "arrow_right",
            web: open ? "arrow_drop_down" : "arrow_right",
          }}
          size={8}
          tintColor={t.secondary}
        />
        <Copy size={12} muted>
          肖像来源
        </Copy>
      </Pressable>
      {open && (
        <View style={{ gap: 6 }}>
          <Copy size={12} muted>
            肖像照片按下列许可裁切及缩放。
          </Copy>
          {credits.map(({ name, author, source, license }) => (
            <View
              key={source}
              style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}
            >
              {link(source, name)}
              <Copy size={12} muted localize={false}>
                {`· ${author} ·`}
              </Copy>
              {license ? (
                link(license.href, license.name)
              ) : (
                <Copy size={12} muted>
                  公有领域
                </Copy>
              )}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function featuredName(cik: number, locale: string) {
  const fund = FEATURED_INSTITUTIONS.find((row) => row.cik === cik);
  const name = FEATURED_PERSON_NAMES[cik] ?? fund;
  return name ? (locale === "zh" ? name.zh : name.en) : undefined;
}

export default function FeaturedInvestors() {
  const { locale } = usePreferences();
  const [selected, setSelected] = useState(
    String(FEATURED_INSTITUTIONS[0].cik),
  );
  const desktop = useDesktop();
  const ring = desktop ? 88 : 74;
  const list = useResource("featured-investors", managers, 55_000);
  const manager = list.data?.managers.find(
    ({ cik }) => String(cik) === selected,
  );
  return (
    <View style={{ gap: phone(16) }}>
      <Section title="明星投资者" />
      {/* The Web's AvatarRail: round portraits, the name, a bar under the chosen one. */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: desktop ? 12 : 8, paddingHorizontal: 4 }}
      >
        {FEATURED_INSTITUTIONS.map(({ cik, en, zh }) => {
          const match = list.data?.managers.find((row) => row.cik === cik);
          return (
            <RailItem
              key={cik}
              label={featuredName(cik, locale) ?? (locale === "zh" ? zh : en)}
              localize={false}
              selected={selected === String(cik)}
              size={ring}
              onPress={() => setSelected(String(cik))}
            >
              <FeaturedPortrait
                id={String(cik)}
                managerId={match?.id}
                name={match?.name ?? en}
                size={ring - 10}
              />
            </RailItem>
          );
        })}
        <RailItem
          label="佩洛西"
          selected={selected === PELOSI}
          size={ring}
          onPress={() => setSelected(PELOSI)}
        >
          <FeaturedPortrait id={PELOSI} name="Nancy Pelosi" size={ring - 10} />
        </RailItem>
      </ScrollView>
      <Glass style={{ padding: desktop ? 24 : 16, gap: 16 }}>
        {selected === PELOSI ? (
          <PelosiPanel />
        ) : manager ? (
          <InstitutionPanel key={manager.id} manager={manager} />
        ) : (
          <FeaturedStatus
            loading={list.loading}
            error={list.error}
            retry={list.refresh}
            unavailable="名单中暂无这家机构的申报。"
          />
        )}
      </Glass>
      <PortraitCredits />
    </View>
  );
}

function FeaturedStatus({
  loading,
  error,
  retry,
  unavailable,
}: {
  loading?: boolean;
  error?: string;
  retry?: () => void;
  unavailable: string;
}) {
  if (loading) {
    return (
      <LoadingStatus>
        <Skeleton height={76} radius={12} />
      </LoadingStatus>
    );
  }
  if (error) return <Failure message={error} retry={retry} />;
  return <Note>{unavailable}</Note>;
}

function InstitutionPanel({ manager }: { manager: InstitutionManager }) {
  const t = useTheme();
  const f = useFormat();
  const { locale } = usePreferences();
  const resource = useResource(
    `featured-holdings:${manager.id}`,
    (signal) => institution(manager.id, signal),
    55_000,
  );
  const data = resource.error ? undefined : resource.data;
  const filing = data?.filing;
  const rows = data && filing ? featuredHoldings(data.holdings) : [];
  const desktop = useDesktop();
  const institutionName =
    locale === "zh" ? (manager.profile?.zhName ?? manager.name) : manager.name;
  const openAll = () =>
    router.push(`/superinvestor/${encodeURIComponent(manager.id)}`);
  const holdings = (
    <View style={{ gap: phone(8) }}>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          gap: phone(8),
        }}
      >
        <InfoTitle
          title="前五大披露持仓"
          note="占比以该份 13F 中非期权的股份类持仓总市值为基准，含 ETF。"
        />
        {!!filing && <SecLink href={filing.source_url} label="SEC 原文" />}
      </View>
      {rows.length && !resource.loading ? (
        rows.map((row, index) => (
          <View
            key={row.cusip}
            style={{
              borderTopWidth: desktop && index ? 1 : 0,
              borderColor: t.border,
            }}
          >
            <SelectionRow selected={false}>
              <CompanyLogo symbol={row.ticker ?? row.issuer} />
              <View style={{ flex: 1, gap: desktop ? 0 : phone(4) }}>
                <Copy size={desktop ? 14 : undefined} bold localize={false}>
                  {row.ticker ?? row.cusip}
                </Copy>
                <Copy size={12} muted localize={false}>
                  {row.issuer}
                </Copy>
              </View>
              <View style={{ alignItems: "flex-end", gap: phone(4) }}>
                <Copy bold localize={false}>
                  {f.percent(row.weight)}
                </Copy>
                <View
                  style={{
                    width: phone(64),
                    height: phone(4),
                    backgroundColor: t.wash,
                    overflow: "hidden",
                    borderRadius: 2,
                  }}
                >
                  <View
                    style={{
                      width: `${row.weight * 100}%`,
                      height: "100%",
                      backgroundColor: t.brand,
                      opacity: 0.6,
                    }}
                  />
                </View>
              </View>
            </SelectionRow>
          </View>
        ))
      ) : (
        <FeaturedStatus
          {...resource}
          unavailable="当前申报暂无股票持仓数据。"
        />
      )}
    </View>
  );
  const identity = (
    <View
      style={{
        flex: desktop ? 1 : undefined,
        flexDirection: "row",
        alignItems: "center",
        gap: phone(12),
      }}
    >
      <FeaturedPortrait
        id={String(manager.cik)}
        managerId={manager.id}
        name={manager.name}
        size={40}
      />
      <View style={{ flex: 1, gap: phone(4) }}>
        <Copy size={desktop ? 16 : 18} bold localize={false}>
          {featuredName(manager.cik, locale) ?? institutionName}
        </Copy>
        {filing ? (
          <Copy size={12} muted>
            {`${institutionName} · 13F 持仓截至 ${f.date(filing.period)}`}
          </Copy>
        ) : (
          <Copy size={12} muted localize={false}>
            {institutionName}
          </Copy>
        )}
      </View>
    </View>
  );
  if (desktop) {
    // The Web's spotlight: identity and the filing link on one line, then holdings
    // (2 parts) beside the return chart (3 parts).
    return (
      <>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            paddingBottom: 16,
            borderBottomWidth: 1,
            borderColor: t.border,
          }}
        >
          {identity}
          <Button size="sm" onPress={openAll}>
            查看全部持仓
          </Button>
        </View>
        <View style={{ flexDirection: "row", gap: 20 }}>
          <View style={{ flex: 2, minWidth: 0 }}>{holdings}</View>
          <View
            style={{
              flex: 3,
              minWidth: 0,
              paddingLeft: 20,
              borderLeftWidth: 1,
              borderColor: t.border,
            }}
          >
            <PortfolioCurve manager={manager.id} />
          </View>
        </View>
      </>
    );
  }
  return (
    <>
      {identity}
      <Button size="sm" onPress={openAll}>
        查看全部持仓
      </Button>
      <View
        style={{
          borderTopWidth: 1,
          borderColor: t.border,
          paddingTop: phone(12),
        }}
      >
        {holdings}
      </View>
      <PortfolioCurve manager={manager.id} />
    </>
  );
}

function SelectionRow({
  selected,
  onPress,
  children,
}: {
  selected: boolean;
  onPress?: () => void;
  children: ReactNode;
}) {
  const t = useTheme();
  const style = {
    flex: 1,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: phone(12),
    minHeight: phone(48),
    padding: phone(8),
    backgroundColor: selected ? t.wash : undefined,
    borderRadius: 8,
  };
  return onPress ? (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        style,
        pressed && { backgroundColor: t.washStrong },
      ]}
    >
      {children}
    </Pressable>
  ) : (
    <View style={style}>{children}</View>
  );
}

function PelosiPanel() {
  const t = useTheme();
  const f = useFormat();
  const auth = useAuth();
  const user = auth.session?.user.id;
  const [selected, setSelected] = useState<number>();
  const [failedSource, setFailedSource] = useState<number>();
  const resource = useResource(`featured-pelosi:${user}`, (signal) =>
    apiRequest<{ trades: PelosiDisclosure[] }>(PELOSI_TRADES_PATH, {
      authenticated: true,
      expectedUser: user,
      signal,
    }),
  );
  const rows =
    resource.data && !resource.error
      ? pelosiDisclosures(resource.data.trades)
      : [];
  const chartable = rows.filter((row) => stockReturnPath(row.ticker));
  const active = chartable.find((row) => row.id === selected) ?? chartable[0];
  const directions = {
    buy: "买入",
    sell: "卖出",
    exchange: "交换",
    other: "其他",
  };
  const desktop = useDesktop();
  const list = (
    <View style={{ gap: phone(16) }}>
      <InfoTitle
        title="近期披露交易"
        note="披露仅提供交易金额区间，无法计算持仓占比或交易收益。"
      />
      {rows.length && !resource.loading ? (
        rows.map((row) => {
          const source = houseDisclosureUrl(row.source_url);
          return (
            <View
              key={row.id}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: phone(8),
              }}
            >
              <SelectionRow
                selected={row.id === active?.id}
                onPress={
                  stockReturnPath(row.ticker)
                    ? () => setSelected(row.id)
                    : undefined
                }
              >
                {!!row.ticker && <CompanyLogo symbol={row.ticker} />}
                <View style={{ flex: 1, gap: phone(4) }}>
                  <Copy bold localize={false}>
                    {row.ticker || "—"}
                  </Copy>
                  <Copy size={12} muted>
                    {directions[row.direction]}
                  </Copy>
                  <Copy size={12} muted localize={false}>
                    {f.date(row.trade_date)}
                  </Copy>
                </View>
                <Copy size={12} localize={false}>
                  {row.amount_range ?? "—"}
                </Copy>
              </SelectionRow>
              {!!source && (
                <Button
                  size="sm"
                  onPress={() => {
                    setFailedSource(undefined);
                    void Linking.openURL(source).catch(() =>
                      setFailedSource(row.id),
                    );
                  }}
                >
                  原文
                </Button>
              )}
            </View>
          );
        })
      ) : (
        <FeaturedStatus
          {...resource}
          unavailable="暂无可用的众议院交易披露。"
        />
      )}
      {failedSource !== undefined && (
        <Failure message="无法打开链接，请稍后重试。" />
      )}
    </View>
  );
  const curve = (
    <>
      {!!resource.data && !resource.loading && !resource.error && (
        <StockCurve ticker={active?.ticker} />
      )}
    </>
  );
  return (
    <>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: phone(12),
          paddingBottom: desktop ? 16 : 0,
          borderBottomWidth: desktop ? 1 : 0,
          borderColor: t.border,
        }}
      >
        <FeaturedPortrait id={PELOSI} name="Nancy Pelosi" size={40} />
        <View style={{ flex: 1, gap: phone(4) }}>
          <Copy size={18} bold>
            南希·佩洛西
          </Copy>
          <Note>美国众议院交易披露</Note>
        </View>
      </View>
      {desktop ? (
        <View style={{ flexDirection: "row", gap: 20 }}>
          <View style={{ flex: 2, minWidth: 0 }}>{list}</View>
          <View
            style={{
              flex: 3,
              minWidth: 0,
              paddingLeft: 20,
              borderLeftWidth: 1,
              borderColor: t.border,
            }}
          >
            {curve}
          </View>
        </View>
      ) : (
        <>
          {list}
          {curve}
        </>
      )}
    </>
  );
}

function StockCurve({ ticker }: { ticker?: string | null }) {
  const path = stockReturnPath(ticker);
  if (!ticker || !path) return <Note>暂无可查询历史行情的股票代码。</Note>;
  return <StockHistory ticker={ticker} path={path} />;
}

function StockHistory({ ticker, path }: { ticker: string; path: string }) {
  const [range, setRange] = useState<ReturnRange>("ytd");
  const resource = useResource(
    path,
    (signal) => apiRequest<AdjustedHistory>(path, { signal }),
    25_000,
  );
  const points = resource.data ? stockReturnPoints(resource.data, range) : [];
  return (
    <View style={{ gap: phone(12) }}>
      <ChartHeader>
        <InfoTitle
          title={
            <View style={{ flexDirection: "row", gap: phone(8) }}>
              <Copy bold localize={false}>
                {ticker}
              </Copy>
              <Copy bold>个股收益</Copy>
            </View>
          }
          note="来源为 Yahoo Finance 复权日收盘价，以区间开始前最后一个收盘价为 0%。"
        />
        <RangeFilter value={range} onChange={setRange} />
      </ChartHeader>
      {resource.loading || resource.error || points.length < 2 ? (
        <FeaturedStatus {...resource} unavailable="该区间的行情数据不足。" />
      ) : (
        <ReturnPlot points={points} />
      )}
    </View>
  );
}

/** 13F simulated return vs SPY; also shown on each institution's detail screen. */
export function PortfolioCurve({ manager }: { manager: string }) {
  const path = `${institutionKey(manager).replace(/^\/api/, "")}/performance`;
  const resource = useResource(path, (signal) =>
    apiRequest<PortfolioPerformance>(path, { signal }),
  );
  const [range, setRange] = useState<ReturnRange>("ytd");
  const performance = resource.data;
  const points =
    performance?.status === "ready"
      ? portfolioReturnPoints(performance.daily ?? [], range)
      : [];
  return (
    <View style={{ gap: phone(12) }}>
      <ChartHeader>
        <InfoTitle
          title="13F 模拟收益对比 SPY"
          note="按季度末披露持仓回看，申报晚于季度末。模拟不计期权和费用，结果可能与基金实际业绩不同。"
        />
        <RangeFilter value={range} onChange={setRange} />
      </ChartHeader>
      {resource.loading || resource.error || points.length < 2 ? (
        <FeaturedStatus
          {...resource}
          unavailable={
            performance?.status === "pending"
              ? "正在等待首次计算。"
              : "该区间暂无足够的行情数据。"
          }
        />
      ) : (
        <ReturnPlot points={points} benchmark />
      )}
    </View>
  );
}

/** The Web's chart header: the title, and the range control at its right when it fits. */
function ChartHeader({ children }: { children: ReactNode }) {
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: phone(8),
      }}
    >
      {children}
    </View>
  );
}

const RANGE_LABELS: Record<ReturnRange, string> = {
  "1m": "1月",
  "3m": "3月",
  "6m": "6月",
  ytd: "今年",
};

function RangeFilter({
  value,
  onChange,
}: {
  value: ReturnRange;
  onChange: (range: ReturnRange) => void;
}) {
  return (
    <Filters
      size="sm"
      value={value}
      values={RETURN_RANGES.map((range) => [range, RANGE_LABELS[range]])}
      onChange={(next) => {
        const range = RETURN_RANGES.find((option) => option === next);
        if (range) onChange(range);
      }}
    />
  );
}

/** Heading with the Web's ⓘ: the note stays hidden until the icon is tapped. */
function InfoTitle({ title, note }: { title: ReactNode; note: string }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ flexShrink: 1, gap: phone(6) }}>
      <View
        style={{ flexDirection: "row", alignItems: "center", gap: phone(6) }}
      >
        {typeof title === "string" ? <Copy bold>{title}</Copy> : title}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="说明"
          accessibilityState={{ expanded: open }}
          hitSlop={12}
          onPress={() => setOpen((value) => !value)}
          style={{ padding: 2 }}
        >
          <SymbolView
            name={{ ios: "info.circle", android: "info", web: "info" }}
            size={14}
            tintColor={t.secondary}
          />
        </Pressable>
      </View>
      {open && <Note>{note}</Note>}
    </View>
  );
}

/** 1, 2, 2.5 or 5 times a power of ten: the axis step closest above `raw`. */
function niceStep(raw: number) {
  if (!(raw > 0)) return 0;
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = [1, 2, 2.5, 5, 10].find((value) => value * power >= raw) ?? 10;
  return unit * power;
}

function ReturnPlot({
  points,
  benchmark,
}: {
  points: ReturnPoint[];
  benchmark?: boolean;
}) {
  const t = useTheme();
  const f = useFormat();
  const desktop = useDesktop();
  // Drawn at the measured width: a fixed viewBox stretched across a wide window
  // smeared the lines and dashes sideways.
  const [width, setWidth] = useState(0);
  const first = points[0];
  const last = points[points.length - 1];
  const height = desktop ? 208 : phone(150);
  const axis = desktop ? 48 : 0;
  const plot = Math.max(0, width - axis - 8);
  const values = points.flatMap((point) =>
    point.benchmark === undefined
      ? [point.value]
      : [point.value, point.benchmark],
  );
  // Round the scale out to whole steps, as the Web's chart axis does (+8%, +16%, …).
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const step = niceStep((high - low) / 4);
  const min = step ? Math.floor(low / step) * step : low;
  const max = step ? Math.ceil(high / step) * step : high;
  const start = Date.parse(first.date);
  const duration = Date.parse(last.date) - start || 1;
  const y = (value: number) =>
    max === min ? height / 2 : 6 + ((max - value) / (max - min)) * (height - 8);
  const line = (key: "value" | "benchmark") =>
    points
      .flatMap((point) => {
        const value = point[key];
        return value === undefined
          ? []
          : [
              `${axis + ((Date.parse(point.date) - start) / duration) * plot},${y(value)}`,
            ];
      })
      .join(" ");
  const ticks =
    desktop && step
      ? Array.from(
          { length: Math.round((max - min) / step) + 1 },
          (_, index) => +(max - index * step).toFixed(6),
        )
      : [];
  // The Web's model line and SPY use the comparison hues, not up/down green and red.
  const lineColor = benchmark
    ? t.compare
    : last.value < 0
      ? t.chartDown
      : t.chartUp;
  return (
    <View style={{ gap: phone(4) }}>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "baseline",
          gap: phone(8),
        }}
      >
        {!!benchmark && (
          <Copy size={14} muted>
            13F 模拟
          </Copy>
        )}
        <Copy
          bold
          size={24}
          localize={false}
          color={
            benchmark
              ? t.text
              : last.value < 0
                ? t.negative
                : last.value > 0
                  ? t.accent
                  : t.text
          }
        >
          {signedPercent(last.value)}
        </Copy>
        {!!benchmark && (
          <Copy
            size={13}
            muted
            localize={false}
          >{`SPY ${signedPercent(last.benchmark)}`}</Copy>
        )}
      </View>
      <Copy
        size={12}
        muted
        localize={false}
      >{`${f.date(first.date)} – ${f.date(last.date)}`}</Copy>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        style={{ height }}
      >
        {width > 0 && (
          <Svg width={width} height={height}>
            <Line
              x1={axis}
              x2={axis + plot}
              y1={y(0)}
              y2={y(0)}
              stroke={t.secondary}
              strokeDasharray="3 4"
              opacity={0.5}
            />
            <Polyline
              points={line("value")}
              fill="none"
              stroke={lineColor}
              strokeWidth={2}
              strokeLinejoin="round"
            />
            {!!benchmark && (
              <Polyline
                points={line("benchmark")}
                fill="none"
                stroke={t.chartSeries["compare-2"]}
                strokeDasharray="5 4"
                strokeWidth={2}
                strokeLinejoin="round"
              />
            )}
          </Svg>
        )}
        {ticks.map((value) => (
          <View
            key={value}
            style={{
              position: "absolute",
              left: 0,
              width: axis - 8,
              top: Math.min(Math.max(y(value) - 8, 0), height - 16),
              alignItems: "flex-end",
            }}
          >
            <Copy size={11} muted localize={false}>
              {signedPercent(value, 0)}
            </Copy>
          </View>
        ))}
      </View>
    </View>
  );
}
