// The Web's MarketHeatmap (components/decision/MarketHeatmap.tsx) at phone size: about 900 US
// stocks in their Yahoo industries. Tiles of the full map are too small to aim at, so a tap
// opens the industry on its own page (`/heatmap/[industry]`), where each tile opens the stock
// and Back returns to the full map.
import { memo, useMemo, useState, type ReactNode } from "react";
import {
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { signedPercent } from "../../lib/format";
import { useText } from "../../lib/i18n";
import {
  fetchMarketHeatmap,
  heatColor,
  heatmapHeight,
  heatmapLayout,
  HEATMAP_TIMEOUT,
  type HeatmapBox,
  type HeatmapIndustry,
  type MarketHeatmapData,
} from "../../lib/marketHeatmap";
import { useTheme } from "../../lib/theme";
import { useMarketPolling } from "../../lib/useMarketPolling";
import { useResource } from "../../lib/useResource";
import { usePreferences } from "../../state/Preferences";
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
const LEGEND = [-3, -2, -1, 0, 1, 2, 3];
const POLL_MS = 60_000;

/** Both pages share one cached snapshot, so opening an industry shows its tiles at once. */
function useMarketHeatmap() {
  const resource = useResource(
    "market-heatmap",
    fetchMarketHeatmap,
    HEATMAP_TIMEOUT,
    { cache: true },
  );
  useMarketPolling(resource.refresh, POLL_MS);
  return resource;
}
type HeatmapResource = ReturnType<typeof useMarketHeatmap>;

function useIndustryName() {
  const { locale } = usePreferences();
  return (industry: HeatmapIndustry) =>
    locale === "en" ? industry.name : industry.name_zh;
}

const openIndustry = (key: string) =>
  router.push(`/heatmap/${encodeURIComponent(key)}` as never);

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

/** Measures its width, then draws the boxes `layout` returns for it. */
function HeatmapCanvas({
  industries,
  focused,
  children,
}: {
  industries: readonly HeatmapIndustry[];
  focused: boolean;
  children: (boxes: HeatmapBox[]) => ReactNode;
}) {
  const [width, setWidth] = useState(0);
  const stocks = industries.reduce((sum, item) => sum + item.stocks.length, 0);
  const height = width ? heatmapHeight(width, stocks, focused) : 0;
  const boxes = useMemo(
    () => heatmapLayout(industries, width, height, !focused),
    [industries, width, height, focused],
  );
  return (
    <View
      onLayout={(event) => setWidth(Math.round(event.nativeEvent.layout.width))}
      style={{ height: height || undefined }}
    >
      {children(boxes)}
    </View>
  );
}

/** Every industry is one button: 900 separate tap targets would be too small and too slow. */
function FullMap({ data }: { data: MarketHeatmapData }) {
  const t = useTheme();
  const nameOf = useIndustryName();
  return (
    <HeatmapCanvas industries={data.industries} focused={false}>
      {(boxes) =>
        boxes.map((box) => {
          const name = nameOf(box.industry);
          return (
            <Pressable
              key={box.industry.key}
              accessibilityRole="button"
              accessibilityLabel={name}
              onPress={() => openIndustry(box.industry.key)}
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
                    color={heatColor(stock.change_percent, t)}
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

function IndustryMap({ industry }: { industry: HeatmapIndustry }) {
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
                  color={heatColor(stock.change_percent, t)}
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

/** The Web's toolbar: the industry select, the ⓘ notes (opened in place) and refresh. */
function Toolbar({
  resource,
  selected,
  onSelect,
}: {
  resource: HeatmapResource;
  selected?: HeatmapIndustry;
  onSelect: (key: string) => void;
}) {
  const t = useTheme();
  const { locale } = usePreferences();
  const nameOf = useIndustryName();
  const window = useWindowDimensions();
  const [choosing, setChoosing] = useState(false);
  const [info, setInfo] = useState(false);
  const { data, loading, refresh } = resource;
  // The app's "全部行业" reads "All sectors" elsewhere; these are Yahoo's finer industries.
  const all = locale === "en" ? "All industries" : "全部行业";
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
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flex: 1, alignItems: "flex-start" }}>
          <Button
            size="sm"
            label="选择行业"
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
            {selected ? nameOf(selected) : all}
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
            方块大小按市值的平方根计算；颜色表示常规时段相对昨收的涨跌幅，±3%
            及以上颜色最深。
          </Copy>
          <Copy size={12} muted>
            灰色表示平盘，或该交易日没有报价。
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
        {`${text("交易日")} ${data.session_date} · Yahoo Finance`}
      </Copy>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={text("颜色刻度：−3% 到 +3%")}
        style={{ flexDirection: "row", borderRadius: 5, overflow: "hidden" }}
      >
        {LEGEND.map((value) => (
          <View
            key={value}
            style={{
              width: phone(40),
              height: phone(24),
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: heatColor(value, t),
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
  children,
}: {
  resource: HeatmapResource;
  children: (data: MarketHeatmapData) => ReactNode;
}) {
  const { data, error, refresh } = resource;
  if (!data)
    return error ? (
      <Failure message="暂时无法加载热力图。" retry={refresh} />
    ) : (
      <LoadingStatus label="正在加载热力图">
        <Skeleton height={phone(640)} radius={16} />
      </LoadingStatus>
    );
  return (
    <>
      {(!!error || data.stale || data.partial) && (
        <View accessibilityLiveRegion="polite">
          <Copy size={14} muted>
            {error || data.stale
              ? "刷新失败，正在显示上次的行情。"
              : "部分行业暂时无法加载。"}
          </Copy>
        </View>
      )}
      {children(data)}
      <Legend data={data} />
    </>
  );
}

export function MarketHeatmap() {
  const resource = useMarketHeatmap();
  return (
    <DiscoverySection title="市场热力图">
      <View style={{ gap: 10 }}>
        <Toolbar
          resource={resource}
          onSelect={(key) => {
            if (key !== ALL) openIndustry(key);
          }}
        />
        <HeatmapBody resource={resource}>
          {(data) => <FullMap data={data} />}
        </HeatmapBody>
      </View>
    </DiscoverySection>
  );
}

const backToAll = () =>
  router.canGoBack() ? router.back() : router.navigate("/search");

/** One industry of the shared snapshot, for its own page. */
export function useHeatmapIndustry(key: string) {
  const resource = useMarketHeatmap();
  const nameOf = useIndustryName();
  const industry = resource.data?.industries.find((item) => item.key === key);
  return { resource, industry, name: industry && nameOf(industry) };
}

export function IndustryHeatmap({
  resource,
  industry,
}: Pick<ReturnType<typeof useHeatmapIndustry>, "resource" | "industry">) {
  return (
    <View style={{ gap: 10 }}>
      <Toolbar
        resource={resource}
        selected={industry}
        onSelect={(key) => {
          if (key === ALL) backToAll();
          else router.setParams({ industry: key });
        }}
      />
      <HeatmapBody resource={resource}>
        {() =>
          industry ? (
            <IndustryMap industry={industry} />
          ) : (
            <Copy size={14}>当前热力图里没有这个行业。</Copy>
          )
        }
      </HeatmapBody>
    </View>
  );
}
