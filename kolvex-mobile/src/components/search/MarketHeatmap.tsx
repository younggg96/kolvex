// The Web's MarketHeatmap (components/decision/MarketHeatmap.tsx) at phone size: about 900 US
// stocks in their Yahoo industries. Search shows a small preview; `/heatmap` is the full map.
// Its tiles are too small to aim at, so a tap opens the industry (`/heatmap/[industry]`),
// where each tile opens the stock.
import {
  memo,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from "react";
import {
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { signedPercent } from "../../lib/format";
import { useText } from "../../lib/i18n";
import {
  fetchMarketHeatmap,
  heatColor,
  heatFullPercent,
  heatmapHeight,
  heatmapLayout,
  heatmapPeriod,
  HEATMAP_PERIODS,
  HEATMAP_TIMEOUT,
  type HeatmapBox,
  type HeatmapIndustry,
  type HeatmapPeriod,
  type MarketHeatmapData,
} from "../../lib/marketHeatmap";
import { useTheme } from "../../lib/theme";
import { useMarketPolling } from "../../lib/useMarketPolling";
import { useResource } from "../../lib/useResource";
import { usePreferences } from "../../state/Preferences";
import { Filters } from "../Content";
import { OptionChip, OptionGroup, OptionSheet } from "../OptionSheet";
import {
  Button,
  Copy,
  Failure,
  GlassIconButton,
  LoadingStatus,
  phone,
  Skeleton,
} from "../UI";
import { DiscoverySection } from "./DiscoveryCards";

const ALL = "all";
/** Legend steps as shares of the full-colour move. */
const LEGEND = [-3, -2, -1, 0, 1, 2, 3].map((step) => step / 3);
const POLL_MS = 60_000;
/** Search's preview: as many industries as stay readable in about 200pt. */
const PREVIEW_INDUSTRIES = 4;
const PREVIEW_RATIO = 0.6;

/** Every page shares one cached snapshot per period, so opening the map or an industry shows it at once. */
function useHeatmapSnapshot(period: HeatmapPeriod) {
  const resource = useResource(
    `market-heatmap:${period}`,
    (signal) => fetchMarketHeatmap(period, signal),
    HEATMAP_TIMEOUT,
    { cache: true },
  );
  useMarketPolling(resource.refresh, POLL_MS);
  return resource;
}
type HeatmapResource = ReturnType<typeof useHeatmapSnapshot>;

/** The snapshot for the page's `period` parameter. */
export function useMarketHeatmap() {
  const params = useLocalSearchParams<{ period?: string }>();
  const period = heatmapPeriod(params.period);
  return { resource: useHeatmapSnapshot(period), period };
}

function useIndustryName() {
  const { locale } = usePreferences();
  return (industry: HeatmapIndustry) =>
    locale === "en" ? industry.name : industry.name_zh;
}

const periodQuery = (period: HeatmapPeriod) =>
  period === "1d" ? "" : `?period=${period}`;
const openIndustry = (key: string, period: HeatmapPeriod) =>
  router.push(
    `/heatmap/${encodeURIComponent(key)}${periodQuery(period)}` as never,
  );

/**
 * One stock's colour and label. Primitive props, so a refresh redraws only the tiles that
 * moved. The text is one node and keeps its size: the layout already fitted it to the tile.
 */
const Tile = memo(function Tile({
  x,
  y,
  w,
  h,
  color,
  ink,
  symbol,
  percent,
  symbolSize,
  changeSize,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  ink: string;
  symbol: string;
  percent: string;
  symbolSize: number | null;
  changeSize: number | null;
}) {
  return (
    <View
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: w,
        height: h,
        overflow: "hidden",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: color,
      }}
    >
      {symbolSize !== null && (
        <Text
          allowFontScaling={false}
          numberOfLines={changeSize === null ? 1 : 2}
          ellipsizeMode="clip"
          style={{
            color: ink,
            fontSize: symbolSize,
            lineHeight: symbolSize * 1.2,
            fontWeight: "600",
            textAlign: "center",
          }}
        >
          {symbol}
          {changeSize !== null && (
            <Text
              style={{
                fontSize: changeSize,
                lineHeight: changeSize * 1.2,
                fontWeight: "400",
                fontVariant: ["tabular-nums"],
              }}
            >
              {`\n${percent}`}
            </Text>
          )}
        </Text>
      )}
    </View>
  );
});

/** Measured before the first paint, so the map never shows at zero height and then jumps. */
function HeatmapCanvas({
  industries,
  focused = false,
  ratio,
  children,
}: {
  industries: readonly HeatmapIndustry[];
  focused?: boolean;
  /** Fixed height as a share of the width; the Web's `heatmapHeight` when omitted. */
  ratio?: number;
  children: (boxes: HeatmapBox[]) => ReactNode;
}) {
  const t = useTheme();
  const view = useRef<ComponentRef<typeof View>>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    view.current?.measure((_x, _y, measured) => setWidth(Math.round(measured)));
  }, []);
  const stocks = industries.reduce((sum, item) => sum + item.stocks.length, 0);
  const height = ratio
    ? Math.round(width * ratio)
    : width
      ? heatmapHeight(width, stocks, focused)
      : 0;
  const boxes = useMemo(
    () => heatmapLayout(industries, width, height, !focused),
    [industries, width, height, focused],
  );
  return (
    <View
      ref={view}
      onLayout={(event) => setWidth(Math.round(event.nativeEvent.layout.width))}
      // Opaque backing, as on the Web: the page glow would change the translucent tiles' shade.
      style={{ height: height || undefined, backgroundColor: t.background }}
    >
      {children(boxes)}
    </View>
  );
}

/** Every industry is one button: 900 separate tap targets would be too small and too slow. */
function IndustriesMap({
  industries,
  full,
  period,
  ratio,
}: {
  industries: readonly HeatmapIndustry[];
  /** The move shown in full colour. */
  full: number;
  period: HeatmapPeriod;
  ratio?: number;
}) {
  const t = useTheme();
  const nameOf = useIndustryName();
  return (
    <HeatmapCanvas industries={industries} ratio={ratio}>
      {(boxes) =>
        boxes.map((box) => {
          const name = nameOf(box.industry);
          return (
            <Pressable
              key={box.industry.key}
              accessibilityRole="button"
              accessibilityLabel={name}
              onPress={() => openIndustry(box.industry.key, period)}
              style={({ pressed }) => ({
                position: "absolute",
                left: box.x,
                top: box.y,
                width: box.w,
                height: box.h,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              {box.header > 0 && (
                <View
                  style={{
                    height: box.header,
                    justifyContent: "center",
                    paddingHorizontal: 5,
                    borderTopLeftRadius: 5,
                    borderTopRightRadius: 5,
                    backgroundColor: t.wash,
                  }}
                >
                  <Text
                    allowFontScaling={false}
                    numberOfLines={1}
                    style={{ color: t.text, fontSize: 11, fontWeight: "500" }}
                  >
                    {name}
                  </Text>
                </View>
              )}
              {box.tiles.map(
                ({ stock, x, y, w, h, symbolSize, changeSize }) => (
                  <Tile
                    key={stock.symbol}
                    x={x - box.x}
                    y={y - box.y}
                    w={w}
                    h={h}
                    color={heatColor(stock.change_percent, full, t)}
                    ink={t.text}
                    symbol={stock.symbol}
                    percent={signedPercent(stock.change_percent)}
                    symbolSize={symbolSize}
                    changeSize={changeSize}
                  />
                ),
              )}
            </Pressable>
          );
        })
      }
    </HeatmapCanvas>
  );
}

function IndustryMap({
  industry,
  full,
}: {
  industry: HeatmapIndustry;
  full: number;
}) {
  const t = useTheme();
  const industries = useMemo(() => [industry], [industry]);
  return (
    <HeatmapCanvas industries={industries} focused>
      {(boxes) =>
        boxes.flatMap((box) =>
          box.tiles.map(({ stock, x, y, w, h, symbolSize, changeSize }) => {
            const percent = signedPercent(stock.change_percent);
            return (
              <Pressable
                key={stock.symbol}
                accessibilityRole="button"
                accessibilityLabel={`${stock.symbol} ${stock.name} ${percent}`}
                onPress={() =>
                  router.push(
                    `/stock/${encodeURIComponent(stock.symbol)}` as never,
                  )
                }
                style={({ pressed }) => ({
                  position: "absolute",
                  left: x,
                  top: y,
                  width: w,
                  height: h,
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <Tile
                  x={0}
                  y={0}
                  w={w}
                  h={h}
                  color={heatColor(stock.change_percent, full, t)}
                  ink={t.text}
                  symbol={stock.symbol}
                  percent={percent}
                  symbolSize={symbolSize}
                  changeSize={changeSize}
                />
              </Pressable>
            );
          }),
        )
      }
    </HeatmapCanvas>
  );
}

/** The Web's toolbar: the change period, the industry select, the ⓘ notes (opened in place) and refresh. */
function Toolbar({
  resource,
  period,
  selected,
  onSelect,
}: {
  resource: HeatmapResource;
  period: HeatmapPeriod;
  selected?: HeatmapIndustry;
  onSelect: (key: string) => void;
}) {
  const t = useTheme();
  const text = useText();
  const { locale } = usePreferences();
  const nameOf = useIndustryName();
  const window = useWindowDimensions();
  const [choosing, setChoosing] = useState(false);
  const [info, setInfo] = useState(false);
  const { data, loading, refresh } = resource;
  // The app's "全部行业" reads "All sectors" elsewhere; these are Yahoo's finer industries.
  const all = locale === "en" ? "All industries" : "全部行业";
  const current = selected ? nameOf(selected) : all;
  const sectors = new Map<string, HeatmapIndustry[]>();
  for (const industry of data?.industries ?? [])
    sectors.set(industry.sector, [
      ...(sectors.get(industry.sector) ?? []),
      industry,
    ]);
  const pick = (key: string) => {
    setChoosing(false);
    onSelect(key);
  };
  return (
    <>
      <Filters
        stretch
        size="sm"
        values={HEATMAP_PERIODS.map(
          (item) => [item.key, locale === "en" ? item.en : item.zh] as const,
        )}
        value={period}
        onChange={(value) => router.setParams({ period: value })}
      />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flex: 1, alignItems: "flex-start" }}>
          <Button
            size="sm"
            label={`${text("选择行业")}: ${current}`}
            disabled={!data}
            onPress={() => setChoosing(true)}
            trailingIcon={
              <SymbolView
                name={{
                  ios: "chevron.down",
                  android: "expand_more",
                  web: "expand_more",
                }}
                size={11}
                tintColor={t.secondary}
              />
            }
          >
            {current}
          </Button>
        </View>
        <GlassIconButton
          icon={{ ios: "info.circle", android: "info", web: "info" }}
          label="热力图说明"
          selected={info}
          onPress={() => setInfo((value) => !value)}
        />
        <GlassIconButton
          icon={{ ios: "arrow.clockwise", android: "refresh", web: "refresh" }}
          label="刷新"
          disabled={loading}
          onPress={refresh}
        />
      </View>
      {info && (
        <View style={{ gap: 6 }}>
          <Copy size={12} muted>
            美国三大交易所市值不低于 100 亿美元的股票，按 Yahoo Finance
            行业分组。
          </Copy>
          <Copy size={12} muted>
            方块大小按当前市值的平方根计算；颜色表示所选区间的涨跌幅，达到图下刻度两端时最深。
          </Copy>
          <Copy size={12} muted>
            1天与昨收比较；更长区间与一周、一月、三月、一年前同日或之前最近的收盘价比较；YTD
            与去年最后一个收盘价比较。均不含分红。
          </Copy>
          <Copy size={12} muted>
            灰色表示平盘、该交易日没有报价，或区间开始时还没有上市交易。
          </Copy>
        </View>
      )}
      <OptionSheet
        title="选择行业"
        visible={choosing}
        onClose={() => setChoosing(false)}
      >
        {/* 127 chips: built only while the sheet is open. */}
        {choosing && (
          <ScrollView style={{ maxHeight: window.height * 0.5 }}>
            <View style={{ gap: phone(20) }}>
              <View style={{ alignItems: "flex-start" }}>
                <OptionChip
                  selected={!selected}
                  localize={false}
                  onPress={() => pick(ALL)}
                >
                  {all}
                </OptionChip>
              </View>
              {[...sectors.values()].map((industries) => (
                <OptionGroup
                  key={industries[0].sector}
                  label={
                    locale === "en"
                      ? industries[0].sector
                      : industries[0].sector_zh
                  }
                  localize={false}
                  options={industries.map(
                    (industry) => [industry.key, nameOf(industry)] as const,
                  )}
                  value={selected?.key ?? ALL}
                  onChange={pick}
                />
              ))}
            </View>
          </ScrollView>
        )}
      </OptionSheet>
    </>
  );
}

function Legend({ data }: { data: MarketHeatmapData }) {
  const t = useTheme();
  const text = useText();
  const full = heatFullPercent(data);
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        columnGap: 14,
        rowGap: 7,
      }}
    >
      <Copy size={12} muted localize={false}>
        {data.start_date
          ? `${text("收盘")} ${data.start_date} → ${data.session_date} · Yahoo Finance`
          : `${text("交易日")} ${data.session_date} · Yahoo Finance`}
      </Copy>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={text(`颜色刻度：−${full}% 到 +${full}%`)}
        style={{ flexDirection: "row", borderRadius: 5, overflow: "hidden" }}
      >
        {LEGEND.map((share) => share * full).map((value) => (
          <View
            key={value}
            style={{
              width: phone(40),
              height: phone(24),
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: heatColor(value, full, t),
            }}
          >
            <Text
              allowFontScaling={false}
              style={{
                color: t.text,
                fontSize: 11,
                fontVariant: ["tabular-nums"],
              }}
            >
              {signedPercent(value, 0)}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Loading, failure and the refresh notes around whichever map is shown. */
function HeatmapBody({
  resource,
  placeholder,
  children,
}: {
  resource: HeatmapResource;
  placeholder: number;
  children: (data: MarketHeatmapData) => ReactNode;
}) {
  const { data, error, refresh } = resource;
  if (!data)
    return error ? (
      <Failure message="暂时无法加载热力图。" retry={refresh} />
    ) : (
      <LoadingStatus label="正在加载热力图">
        <Skeleton height={placeholder} radius={16} />
      </LoadingStatus>
    );
  return (
    <>
      {(!!error || data.stale || data.partial) && (
        <View accessibilityLiveRegion="polite">
          <Copy size={14} muted>
            {error || data.stale
              ? "刷新失败，正在显示上次的行情。"
              : "部分数据暂时无法加载。"}
          </Copy>
        </View>
      )}
      {children(data)}
    </>
  );
}

const marketCap = (industry: HeatmapIndustry) =>
  industry.stocks.reduce((sum, stock) => sum + stock.market_cap, 0);

/** Search's preview: the largest industries only; the whole block opens the full map. */
export function MarketHeatmap() {
  const text = useText();
  const resource = useHeatmapSnapshot("1d");
  const { data } = resource;
  const largest = useMemo(
    () =>
      [...(data?.industries ?? [])]
        .sort((a, b) => marketCap(b) - marketCap(a))
        .slice(0, PREVIEW_INDUSTRIES),
    [data],
  );
  const open = () => router.push("/heatmap" as never);
  return (
    <DiscoverySection title="市场热力图" onViewAll={open}>
      <View style={{ gap: 8 }}>
        <HeatmapBody resource={resource} placeholder={phone(230)}>
          {(snapshot) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={text("打开完整热力图")}
              onPress={open}
              style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
            >
              <View pointerEvents="none">
                <IndustriesMap
                  industries={largest}
                  full={heatFullPercent(snapshot)}
                  period="1d"
                  ratio={PREVIEW_RATIO}
                />
              </View>
            </Pressable>
          )}
        </HeatmapBody>
        {!!data && (
          <Copy size={12} muted localize={false}>
            {`${text("总市值最大的 4 个行业")} · ${text("交易日")} ${data.session_date}`}
          </Copy>
        )}
      </View>
    </DiscoverySection>
  );
}

/** Every industry, for the `/heatmap` page. */
export function FullHeatmap({
  resource,
  period,
}: ReturnType<typeof useMarketHeatmap>) {
  return (
    <View style={{ gap: 10 }}>
      <Toolbar
        resource={resource}
        period={period}
        onSelect={(key) => {
          if (key !== ALL) openIndustry(key, period);
        }}
      />
      <HeatmapBody resource={resource} placeholder={phone(640)}>
        {(data) => (
          <>
            <IndustriesMap
              industries={data.industries}
              full={heatFullPercent(data)}
              period={period}
            />
            <Legend data={data} />
          </>
        )}
      </HeatmapBody>
    </View>
  );
}

/** One industry of the shared snapshot, for its own page. */
export function useHeatmapIndustry(key: string) {
  const { resource, period } = useMarketHeatmap();
  const nameOf = useIndustryName();
  const industry = resource.data?.industries.find((item) => item.key === key);
  return { resource, period, industry, name: industry && nameOf(industry) };
}

export function IndustryHeatmap({
  resource,
  period,
  industry,
}: Omit<ReturnType<typeof useHeatmapIndustry>, "name">) {
  return (
    <View style={{ gap: 10 }}>
      <Toolbar
        resource={resource}
        period={period}
        selected={industry}
        onSelect={(key) => {
          // Back to the full map below this page, or in its place after a deep link.
          if (key === ALL)
            router.dismissTo(`/heatmap${periodQuery(period)}` as never);
          else router.setParams({ industry: key });
        }}
      />
      <HeatmapBody resource={resource} placeholder={phone(512)}>
        {(data) => (
          <>
            {industry ? (
              <IndustryMap industry={industry} full={heatFullPercent(data)} />
            ) : (
              <Copy size={14}>当前热力图里没有这个行业。</Copy>
            )}
            <Legend data={data} />
          </>
        )}
      </HeatmapBody>
    </View>
  );
}
