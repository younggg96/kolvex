// The Web's daily sentiment digest (components/xhs/XhsSentimentPage.tsx + XhsDayView.tsx),
// shared by Xiaohongshu and X exactly as on the Web: day switcher, the lean card with its
// stance bar, breakdown and trend, then the discussed topics, rumours and coverage notes.
// Differences: the trend is read by tapping a day (the Web shows a hover tooltip and a
// click selects the day; here a tap selects it and the readout sits under the chart), and
// the ⓘ note, rumours and coverage notes expand in place instead of a popover / <details>.
import { useMemo, useState, type ReactNode } from "react";
import { Linking, Pressable, View, type LayoutChangeEvent } from "react-native";
import { SymbolView } from "expo-symbols";
import { router } from "expo-router";
import Svg, {
  Circle,
  Line,
  Polyline,
  Rect,
  Text as SvgText,
} from "react-native-svg";
import { signedPercent } from "../lib/format";
import { apiRequest, ApiError } from "../lib/http";
import { useText } from "../lib/i18n";
import { safeExternal } from "../lib/links";
import { useTheme } from "../lib/theme";
import { useResource } from "../lib/useResource";
import {
  XHS_STANCES,
  canOpenXhsSource,
  countsTotal,
  dailyChanges,
  dominantStance,
  isIsoDate,
  marketWindow,
  negativeCount,
  neighbours,
  readXhsDay,
  readXhsDays,
  stanceLabel,
  stanceShares,
  type XhsCounts,
  type XhsDay,
  type XhsDaySummary,
  type XhsSource,
  type XhsStance,
  type XhsTopic,
} from "../lib/xhsSentiment";
import { readXDay, readXDays } from "../lib/xSentiment";
import { useDesktop } from "../lib/layout";
import { usePreferences } from "../state/Preferences";
import { Filters } from "./Content";
import { StockBadge } from "./StockBadge";
import { RailHeading } from "./MarketWatchlist";
import { PlatformHeading } from "./PlatformHeading";
import {
  Button,
  Copy,
  Failure,
  Glass,
  GlassIconButton,
  LoadingStatus,
  Skeleton,
  phone,
} from "./UI";

export type SentimentPlatform = "xhs" | "x";

const SOURCES = {
  xhs: { readDays: readXhsDays, readDay: readXhsDay },
  x: { readDays: readXDays, readDay: readXDay },
} satisfies Record<SentimentPlatform, unknown>;

type Lang = "en" | "zh";

/** Two-digit hex alpha for a 0–1 opacity. */
const alpha = (value: number) =>
  Math.round(Math.min(1, Math.max(0, value)) * 255)
    .toString(16)
    .padStart(2, "0");

function useStanceColors() {
  const t = useTheme();
  // The Web's STANCE_FILL / STANCE_TEXT: fear and bearish in the market-down tone, bullish
  // in market-up; a word always goes with the colour.
  const fill: Record<XhsStance, string> = {
    fear_panic: t.chartDown,
    bearish: `${t.chartDown}${alpha(0.55)}`,
    neutral: `${t.secondary}${alpha(0.4)}`,
    mixed_cautious_buy: `${t.chartUp}${alpha(0.45)}`,
    bullish: t.chartUp,
  };
  const text: Record<XhsStance, string> = {
    fear_panic: t.negative,
    bearish: t.negative,
    neutral: t.secondary,
    mixed_cautious_buy: t.text,
    bullish: t.accent,
  };
  return { fill, text };
}

function formatPtDate(date: string, locale: Lang, withWeekday = true) {
  const [year, month, day] = date.split("-").map(Number);
  return new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    ...(withWeekday ? { weekday: "short" } : {}),
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

function formatPtTime(iso: string, locale: Lang) {
  return new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-US", {
    timeZone: "America/Los_Angeles",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(iso));
}

function Disclosure({
  label,
  open,
  onPress,
}: {
  label: string;
  open: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      hitSlop={8}
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        alignSelf: "flex-start",
        minHeight: 32,
      }}
    >
      <Copy size={12} muted localize={false}>
        {label}
      </Copy>
      <SymbolView
        name={{
          ios: open ? "chevron.up" : "chevron.down",
          android: open ? "expand_less" : "expand_more",
          web: open ? "expand_less" : "expand_more",
        }}
        size={10}
        tintColor={t.secondary}
      />
    </Pressable>
  );
}

/** Horizontal stacked bar; the breakdown below it carries the same numbers as text. */
function StanceBar({ counts }: { counts: XhsCounts }) {
  const t = useTheme();
  const { fill } = useStanceColors();
  const total = countsTotal(counts);
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{
        flexDirection: "row",
        height: 12,
        gap: 2,
        borderRadius: 999,
        overflow: "hidden",
      }}
    >
      {total === 0 ? (
        <View style={{ flex: 1, backgroundColor: t.tint }} />
      ) : (
        XHS_STANCES.filter(({ key }) => counts[key] > 0).map(({ key }) => (
          <View
            key={key}
            style={{
              flexGrow: counts[key],
              flexBasis: 0,
              backgroundColor: fill[key],
            }}
          />
        ))
      )}
    </View>
  );
}

type TrendPoint = {
  date: string;
  negative: number;
  bullish: number;
  total: number;
  stance: XhsStance | null;
  spy: number | null;
  qqq: number | null;
};

const MARKET_SYMBOLS = ["SPY", "QQQ"] as const;

async function loadMarketChanges(
  start: string,
  end: string,
  signal: AbortSignal,
) {
  const [spy, qqq] = await Promise.all(
    MARKET_SYMBOLS.map(async (symbol) => {
      const result = await apiRequest<{
        data: { date: string; close: number | null }[];
      }>(`/market/history/${symbol}?interval=1d&start=${start}&end=${end}`, {
        signal,
      });
      return (result?.data ?? [])
        .filter((bar) => bar.close !== null)
        .map((bar) => ({ date: bar.date, close: bar.close as number }));
    }),
  );
  return { SPY: dailyChanges(spy), QQQ: dailyChanges(qqq) };
}

const SENTIMENT_HEIGHT = phone(176);
const MARKET_HEIGHT = phone(112);
const AXIS = 40;
const SIDE = 20;

/** The Web's TrendChart: fear + bearish and bullish shares per day, with SPY / QQQ moves. */
function TrendChart({
  days,
  selected,
  onSelect,
}: {
  days: XhsDaySummary[];
  selected: string;
  onSelect: (date: string) => void;
}) {
  const t = useTheme();
  const text = useText();
  const { locale } = usePreferences();
  const lang: Lang = locale === "en" ? "en" : "zh";
  const { text: stanceText } = useStanceColors();
  const [width, setWidth] = useState(0);
  const range = useMemo(
    () => marketWindow(days.map((day) => day.date_pt)),
    [days],
  );
  const market = useResource(
    range
      ? `sentiment-market:${range.start}:${range.end}`
      : "sentiment-market:none",
    (signal) =>
      range
        ? loadMarketChanges(range.start, range.end, signal)
        : Promise.resolve(undefined),
    20_000,
    { cache: true },
  );
  const marketState = market.data
    ? "ready"
    : market.error
      ? "error"
      : "loading";
  const data = useMemo(
    () =>
      [...days].reverse().map((day): TrendPoint => {
        const counts = day.sentiment.all;
        const total = countsTotal(counts);
        return {
          date: day.date_pt,
          negative: total
            ? Math.round((negativeCount(counts) / total) * 100)
            : 0,
          bullish: total ? Math.round((counts.bullish / total) * 100) : 0,
          total,
          stance: dominantStance(counts),
          spy: market.data?.SPY[day.date_pt] ?? null,
          qqq: market.data?.QQQ[day.date_pt] ?? null,
        };
      }),
    [days, market.data],
  );
  const marketMax = Math.max(
    1,
    Math.ceil(
      Math.max(
        0,
        ...data
          .flatMap((point) => [point.spy, point.qqq])
          .filter((value): value is number => value !== null)
          .map(Math.abs),
      ),
    ),
  );
  if (days.length < 2) return null;

  const left = AXIS + SIDE;
  const right = Math.max(left + 1, width - SIDE);
  const x = (index: number) =>
    left + (index / (data.length - 1)) * (right - left);
  const top = 6;
  const bottom = SENTIMENT_HEIGHT - 6;
  const y = (share: number) => bottom - (share / 100) * (bottom - top);
  const nearest = (locationX: number) => {
    let best = 0;
    for (let i = 1; i < data.length; i += 1)
      if (Math.abs(x(i) - locationX) < Math.abs(x(best) - locationX)) best = i;
    onSelect(data[best].date);
  };
  const selectedIndex = data.findIndex((point) => point.date === selected);
  const point = selectedIndex < 0 ? null : data[selectedIndex];
  const labelEvery = Math.max(
    1,
    Math.ceil(data.length / Math.max(2, Math.floor((right - left) / 56))),
  );
  const marketTop = 16;
  const marketBottom = MARKET_HEIGHT - 20;
  const my = (value: number) =>
    marketTop +
    ((marketMax - value) / (2 * marketMax)) * (marketBottom - marketTop);
  const line = (key: "negative" | "bullish") =>
    data.map((p, i) => `${x(i)},${y(p[key])}`).join(" ");
  const marketValue = (value: number | null) =>
    marketState === "loading"
      ? "…"
      : marketState === "error"
        ? text("暂不可用")
        : value === null
          ? text("休市")
          : signedPercent(value);

  return (
    <View
      style={{
        gap: 10,
        borderTopWidth: 1,
        borderTopColor: t.border,
        paddingTop: 14,
      }}
    >
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 14 }}>
        {(
          [
            [t.chartDown, "恐慌 + 看空 %"],
            [t.chartUp, "看多 %"],
          ] as const
        ).map(([color, label]) => (
          <View
            key={label}
            style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
          >
            <View
              style={{
                width: 10,
                height: 10,
                borderRadius: 5,
                backgroundColor: color,
              }}
            />
            <Copy size={12}>{label}</Copy>
          </View>
        ))}
      </View>
      <Pressable
        accessibilityRole="image"
        accessibilityLabel={text("每日情绪走势")}
        accessibilityValue={{
          text: data
            .map(
              (p) =>
                `${formatPtDate(p.date, lang, false)} ${text("恐慌 + 看空")} ${p.negative}% ${text("看多")} ${p.bullish}%`,
            )
            .join(", "),
        }}
        onLayout={(event: LayoutChangeEvent) =>
          setWidth(event.nativeEvent.layout.width)
        }
        onPress={(event) => nearest(event.nativeEvent.locationX)}
        style={{ height: SENTIMENT_HEIGHT }}
      >
        {width > 0 ? (
          <Svg width={width} height={SENTIMENT_HEIGHT}>
            {[0, 25, 50, 75, 100].map((tick) => (
              <Line
                key={tick}
                x1={AXIS}
                x2={width}
                y1={y(tick)}
                y2={y(tick)}
                stroke={t.border}
                strokeDasharray="3 3"
              />
            ))}
            {[0, 50, 100].map((tick) => (
              <SvgText
                key={`y-${tick}`}
                x={AXIS - 6}
                y={y(tick) + 4}
                fontSize={11}
                fill={t.secondary}
                textAnchor="end"
              >
                {`${tick}%`}
              </SvgText>
            ))}
            {point ? (
              <Line
                x1={x(selectedIndex)}
                x2={x(selectedIndex)}
                y1={top}
                y2={bottom}
                stroke={t.secondary}
                strokeOpacity={0.4}
              />
            ) : null}
            {(
              [
                ["negative", t.chartDown],
                ["bullish", t.chartUp],
              ] as const
            ).map(([key, color]) => (
              <Polyline
                key={key}
                points={line(key)}
                fill="none"
                stroke={color}
                strokeWidth={2}
                strokeLinejoin="round"
              />
            ))}
            {data.flatMap((p, i) =>
              (
                [
                  ["negative", t.chartDown],
                  ["bullish", t.chartUp],
                ] as const
              ).map(([key, color]) => (
                <Circle
                  key={`${key}-${p.date}`}
                  cx={x(i)}
                  cy={y(p[key])}
                  r={i === selectedIndex ? 5 : 3}
                  fill={color}
                  stroke={i === selectedIndex ? t.background : "none"}
                  strokeWidth={i === selectedIndex ? 2 : 0}
                />
              )),
            )}
          </Svg>
        ) : null}
      </Pressable>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        <Copy size={12} bold>
          SPY / QQQ 当日涨跌
        </Copy>
        <Copy size={12} muted>
          QQQ（浅色）
        </Copy>
        <Copy size={12} muted>
          绿涨红跌，周末休市
        </Copy>
      </View>
      {marketState === "error" ? (
        <Copy size={12} muted>
          SPY / QQQ 涨跌暂不可用。
        </Copy>
      ) : marketState === "loading" ? (
        <Skeleton height={MARKET_HEIGHT - 16} />
      ) : (
        <Pressable
          accessibilityRole="image"
          accessibilityLabel={text("SPY / QQQ 当日涨跌")}
          accessibilityValue={{
            text: data
              .map(
                (p) =>
                  `${formatPtDate(p.date, lang, false)} SPY ${marketValue(p.spy)} QQQ ${marketValue(p.qqq)}`,
              )
              .join(", "),
          }}
          onPress={(event) => nearest(event.nativeEvent.locationX)}
          style={{ height: MARKET_HEIGHT }}
        >
          {width > 0 ? (
            <Svg width={width} height={MARKET_HEIGHT}>
              {point ? (
                <Rect
                  x={x(selectedIndex) - 16}
                  y={marketTop - 4}
                  width={32}
                  height={marketBottom - marketTop + 8}
                  fill={t.wash}
                  rx={4}
                />
              ) : null}
              <Line
                x1={AXIS}
                x2={width}
                y1={my(0)}
                y2={my(0)}
                stroke={t.secondary}
                strokeOpacity={0.4}
              />
              {[marketMax, 0, -marketMax].map((tick) => (
                <SvgText
                  key={`m-${tick}`}
                  x={AXIS - 6}
                  y={my(tick) + 4}
                  fontSize={11}
                  fill={t.secondary}
                  textAnchor="end"
                >
                  {tick > 0 ? `+${tick}%` : `${tick}%`}
                </SvgText>
              ))}
              {data.flatMap((p, i) =>
                (["spy", "qqq"] as const).map((key, offset) => {
                  const value = p[key];
                  if (value === null) return null;
                  const from = my(Math.max(0, value));
                  const to = my(Math.min(0, value));
                  return (
                    <Rect
                      key={`${key}-${p.date}`}
                      x={x(i) - 13 + offset * 14}
                      y={from}
                      width={12}
                      height={Math.max(1, to - from)}
                      rx={2}
                      fill={value < 0 ? t.chartDown : t.chartUp}
                      fillOpacity={key === "spy" ? 0.9 : 0.4}
                    />
                  );
                }),
              )}
              {data.map((p, i) =>
                i === 0 || i === data.length - 1 || i % labelEvery === 0 ? (
                  <SvgText
                    key={`x-${p.date}`}
                    x={x(i)}
                    y={MARKET_HEIGHT - 4}
                    fontSize={11}
                    fill={t.secondary}
                    textAnchor="middle"
                  >
                    {formatPtDate(p.date, lang, false)}
                  </SvgText>
                ) : null,
              )}
            </Svg>
          ) : null}
        </Pressable>
      )}
      {point ? (
        <View
          style={{
            gap: 2,
            padding: 10,
            borderRadius: 12,
            backgroundColor: t.tint,
          }}
        >
          <Copy size={13} bold localize={false}>
            {formatPtDate(point.date, lang)}
          </Copy>
          <View
            style={{ flexDirection: "row", gap: 6, alignItems: "baseline" }}
          >
            <Copy size={12} muted>
              多数帖子
            </Copy>
            {point.stance ? (
              <Copy
                size={14}
                bold
                color={stanceText[point.stance]}
                localize={false}
              >
                {stanceLabel(point.stance, lang)}
              </Copy>
            ) : (
              <Copy size={14} bold>
                没有单一倾向
              </Copy>
            )}
          </View>
          <Copy
            size={12}
            color={t.negative}
          >{`恐慌 + 看空 ${point.negative}%`}</Copy>
          <Copy size={12} color={t.accent}>{`看多 ${point.bullish}%`}</Copy>
          <Copy size={12} muted>{`共 ${point.total} 条`}</Copy>
          {marketState !== "error" ? (
            <View style={{ flexDirection: "row", gap: 16 }}>
              {(["spy", "qqq"] as const).map((key) => (
                <Copy
                  key={key}
                  size={12}
                  localize={false}
                  color={
                    marketState === "ready" && point[key] !== null
                      ? (point[key] as number) > 0
                        ? t.accent
                        : (point[key] as number) < 0
                          ? t.negative
                          : undefined
                      : t.secondary
                  }
                >
                  {`${key.toUpperCase()} ${marketValue(point[key])}`}
                </Copy>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** Latest sentiment digest on the wide Markets overview. */
export function KolSentimentCard({ revision }: { revision: number }) {
  const t = useTheme();
  const { locale } = usePreferences();
  const lang = locale === "en" ? "en" : "zh";
  const [platform, setPlatform] = useState<SentimentPlatform>("x");
  const colors = useStanceColors();
  const resource = useResource(
    `${platform}-sentiment-days:${revision}`,
    async (signal) => {
      try {
        return await SOURCES[platform].readDays(signal);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return [];
        throw error;
      }
    },
    20_000,
    { cache: true },
  );
  const day = resource.data?.reduce<XhsDaySummary | undefined>(
    (latest, item) =>
      !latest || item.date_pt > latest.date_pt ? item : latest,
    undefined,
  );
  const counts = day?.sentiment.all;
  const total = counts ? countsTotal(counts) : 0;
  const bearish =
    counts && total ? Math.round((negativeCount(counts) / total) * 100) : 0;
  const dominant = counts ? dominantStance(counts) : null;
  const shares = counts ? stanceShares(counts) : null;
  const open = () =>
    router.navigate({
      pathname: "/opinions",
      params: { source: platform, view: "sentiment" },
    });

  return (
    <View style={{ gap: 12 }}>
      <RailHeading
        title="KOL 指标"
        action="查看详情"
        label="查看情绪详情"
        onPress={open}
      />
      <Glass clear style={{ padding: 16, gap: 16 }}>
        <Filters
          size="sm"
          stretch
          values={[
            ["x", "X"],
            ["xhs", "小红书"],
          ]}
          value={platform}
          onChange={(value) => setPlatform(value as SentimentPlatform)}
        />
        {!!resource.error && (
          <Failure
            message={
              day
                ? "暂时无法刷新，正在显示上次读取的数据。"
                : "暂时无法加载 KOL 情绪。"
            }
            retry={resource.refresh}
          />
        )}
        {resource.loading && !resource.data && (
          <LoadingStatus label="正在加载 KOL 情绪">
            <Skeleton height={100} />
          </LoadingStatus>
        )}
        {day && counts && shares ? (
          <View style={{ gap: 12 }}>
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "baseline",
                flexWrap: "wrap",
                gap: 4,
              }}
            >
              {dominant ? (
                <Copy
                  size={24}
                  bold
                  localize={false}
                  color={colors.text[dominant]}
                >
                  {stanceLabel(dominant, lang)}
                </Copy>
              ) : (
                <Copy size={20} bold>
                  没有单一倾向
                </Copy>
              )}
              <Copy size={12} muted localize={false}>
                {formatPtDate(day.date_pt, lang, false)}
              </Copy>
            </View>
            <Copy
              size={14}
              muted
            >{`恐慌 + 看空 ${bearish}% · 共 ${new Intl.NumberFormat(lang === "en" ? "en-US" : "zh-CN").format(total)} 条`}</Copy>
            <StanceBar counts={counts} />
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                columnGap: 16,
                rowGap: 6,
              }}
            >
              {XHS_STANCES.map(({ key }) => (
                <View
                  key={key}
                  style={{
                    flexBasis: "40%",
                    flexGrow: 1,
                    flexDirection: "row",
                    gap: 8,
                    alignItems: "center",
                  }}
                >
                  <View
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 4,
                      backgroundColor: colors.fill[key],
                    }}
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Copy size={12} lines={1} localize={false}>
                      {stanceLabel(key, lang)}
                    </Copy>
                  </View>
                  <Copy size={12} localize={false}>{`${shares[key]}%`}</Copy>
                </View>
              ))}
            </View>
          </View>
        ) : (
          !resource.loading &&
          !resource.error && (
            <Copy size={14} color={t.secondary}>
              暂无情绪数据。
            </Copy>
          )
        )}
      </Glass>
    </View>
  );
}

/** The Web's SentimentCard: the leaning, its breakdown, and the trend beneath it. */
function SentimentCard({
  day,
  platform,
  trend,
}: {
  day: XhsDay;
  platform: SentimentPlatform;
  trend?: ReactNode;
}) {
  const t = useTheme();
  const text = useText();
  const { locale } = usePreferences();
  const lang: Lang = locale === "en" ? "en" : "zh";
  const { fill, text: stanceText } = useStanceColors();
  const latest = day.sentiment.latest;
  const [scope, setScope] = useState<"all" | "latest">(
    latest ? "latest" : "all",
  );
  const [info, setInfo] = useState(false);
  const counts = scope === "latest" && latest ? latest : day.sentiment.all;
  const total = countsTotal(counts);
  const shares = stanceShares(counts);
  const dominant = dominantStance(counts);
  const negative = total
    ? Math.round((negativeCount(counts) / total) * 100)
    : 0;
  const number = new Intl.NumberFormat(lang === "en" ? "en-US" : "zh-CN");
  const hours = day.sample.latest_window_hours;
  const sample = day.sample;
  const keywords = sample.keywords.join(lang === "en" ? ", " : "、");

  return (
    <Glass style={{ padding: 16, gap: 14 }}>
      <View style={{ gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Copy size={12} muted>
            多数帖子
          </Copy>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={text("统计口径")}
            accessibilityState={{ expanded: info }}
            hitSlop={12}
            onPress={() => setInfo((value) => !value)}
          >
            <SymbolView
              name={{ ios: "info.circle", android: "info", web: "info" }}
              size={12}
              tintColor={t.secondary}
            />
          </Pressable>
        </View>
        {info ? (
          <View
            style={{
              gap: 4,
              padding: 10,
              borderRadius: 12,
              backgroundColor: t.tint,
            }}
          >
            <Copy size={12}>
              {platform === "x"
                ? `Kolvex 跟踪的 ${sample.keywords.length} 个 X 账号当天发布的 ${number.format(sample.posts_scanned)} 条股票相关推文，按正文判断情绪，不代表 X 全站。`
                : sample.classified_by === "title"
                  ? `在「${keywords}」下找到 ${number.format(sample.posts_scanned)} 条帖子，按标题判断情绪，不代表小红书全部内容。`
                  : `在「${keywords}」下找到 ${number.format(sample.posts_scanned)} 条帖子，按正文判断情绪，不代表小红书全部内容。`}
            </Copy>
            {sample.comments_read !== null ? (
              <Copy
                size={12}
              >{`评论：抽样 ${sample.comments_read} 条热评。`}</Copy>
            ) : null}
          </View>
        ) : null}
        {dominant ? (
          <Copy size={24} bold color={stanceText[dominant]} localize={false}>
            {stanceLabel(dominant, lang)}
          </Copy>
        ) : (
          <Copy size={24} bold>
            没有单一倾向
          </Copy>
        )}
        <Copy size={14} muted>
          {`恐慌 + 看空 ${negative}% · 共 ${number.format(total)} 条`}
        </Copy>
      </View>
      {latest ? (
        <Filters
          size="sm"
          value={scope}
          onChange={(value) => setScope(value as "all" | "latest")}
          values={[
            ["latest", hours ? text(`近 ${hours} 小时`) : text("最新")],
            ["all", text("全部帖子")],
          ]}
        />
      ) : null}
      <StanceBar counts={counts} />
      <View
        accessibilityLabel={text("情绪分布")}
        style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 8 }}
      >
        {XHS_STANCES.map(({ key }) => (
          <View
            key={key}
            style={{
              width: "50%",
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingRight: 12,
            }}
          >
            <View
              style={{
                width: 10,
                height: 10,
                borderRadius: 5,
                backgroundColor: fill[key],
              }}
            />
            <Copy size={14} localize={false}>
              {stanceLabel(key, lang)}
            </Copy>
            <View style={{ marginLeft: "auto", flexDirection: "row", gap: 4 }}>
              <Copy size={14} localize={false}>{`${shares[key]}%`}</Copy>
              <Copy
                size={12}
                muted
              >{`（${number.format(counts[key])} 条）`}</Copy>
            </View>
          </View>
        ))}
      </View>
      {trend}
    </Glass>
  );
}

function SourceRow({
  source,
  platform,
}: {
  source: XhsSource;
  platform: SentimentPlatform;
}) {
  const t = useTheme();
  const text = useText();
  const { locale } = usePreferences();
  const lang: Lang = locale === "en" ? "en" : "zh";
  // X shows no relative time text, so its sources carry the exact Pacific time instead.
  const when =
    source.published_raw ??
    (platform === "x" && source.published_at
      ? formatPtTime(source.published_at, lang)
      : null);
  const meta = [
    source.author_nickname,
    when,
    source.comments !== null
      ? platform === "x"
        ? text(`${source.comments} 条回复`)
        : text(`${source.comments} 条评论`)
      : null,
    source.likes != null ? text(`${source.likes} 赞`) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  // Xiaohongshu links without xsec_token open its "cannot view" page, so those stay text.
  const url =
    platform === "xhs" && !canOpenXhsSource(source.url)
      ? null
      : safeExternal(source.url);
  const body = (
    <View style={{ flex: 1, gap: 2 }}>
      <Copy size={14} lines={2} localize={false}>
        {source.title}
      </Copy>
      {meta ? (
        <Copy size={12} muted localize={false}>
          {meta}
        </Copy>
      ) : null}
    </View>
  );
  if (!url)
    return <View style={{ minHeight: 44, paddingVertical: 6 }}>{body}</View>;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityHint={text("打开原帖")}
      onPress={() => void Linking.openURL(url).catch(() => {})}
      style={({ pressed }) => ({
        minHeight: 44,
        paddingVertical: 6,
        flexDirection: "row",
        gap: 8,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      {body}
      <SymbolView
        name={{
          ios: "arrow.up.right",
          android: "open_in_new",
          web: "open_in_new",
        }}
        size={12}
        tintColor={t.secondary}
      />
    </Pressable>
  );
}

function TopicRow({
  topic,
  rank,
  platform,
  last,
}: {
  topic: XhsTopic;
  rank: number;
  platform: SentimentPlatform;
  last: boolean;
}) {
  const t = useTheme();
  const text = useText();
  const { locale } = usePreferences();
  const lang: Lang = locale === "en" ? "en" : "zh";
  const { text: stanceText } = useStanceColors();
  const [open, setOpen] = useState(false);
  const heat = [
    text(`${topic.heat.posts} 帖`),
    topic.heat.comments !== null ? text(`${topic.heat.comments} 评论`) : null,
    topic.heat.likes != null ? text(`${topic.heat.likes} 赞`) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <View
      style={{
        paddingVertical: 12,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: t.border,
        gap: 8,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((value) => !value)}
        style={{ flexDirection: "row", gap: 10 }}
      >
        <View style={{ width: 18, paddingTop: 2 }}>
          <Copy size={12} muted localize={false}>
            {String(rank)}
          </Copy>
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "baseline",
              columnGap: 8,
            }}
          >
            <Copy size={15} bold localize={false}>
              {topic.title}
            </Copy>
            <Copy
              size={12}
              bold
              color={stanceText[topic.stance]}
              localize={false}
            >
              {stanceLabel(topic.stance, lang)}
            </Copy>
          </View>
          <Copy size={14} muted localize={false}>
            {topic.summary}
          </Copy>
          <Copy size={12} muted localize={false}>
            {heat}
          </Copy>
        </View>
        <SymbolView
          name={{
            ios: open ? "chevron.up" : "chevron.down",
            android: open ? "expand_less" : "expand_more",
            web: open ? "expand_less" : "expand_more",
          }}
          size={12}
          tintColor={t.secondary}
          style={{ marginTop: 4 }}
        />
      </Pressable>
      {topic.tickers.length > 0 ? (
        <View
          accessibilityLabel={text("相关股票")}
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: 6,
            paddingLeft: 28,
          }}
        >
          {topic.tickers.map((ticker) => (
            <StockBadge key={ticker} symbol={ticker} />
          ))}
        </View>
      ) : null}
      {open ? (
        <View style={{ gap: 10, paddingLeft: 28 }}>
          {topic.excerpts.length > 0 ? (
            <View accessibilityLabel={text("评论摘录")} style={{ gap: 6 }}>
              {topic.excerpts.map((excerpt, index) => (
                <View
                  key={index}
                  style={{
                    borderRadius: 10,
                    backgroundColor: t.tint,
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    gap: 2,
                  }}
                >
                  <Copy
                    size={14}
                    localize={false}
                  >{`「${excerpt.text}」`}</Copy>
                  {excerpt.likes !== null ? (
                    <Copy size={12} muted>{`${excerpt.likes} 赞`}</Copy>
                  ) : null}
                </View>
              ))}
            </View>
          ) : null}
          <View>
            <Copy size={12} muted>
              出处
            </Copy>
            {topic.sources.map((source) => (
              <SourceRow
                key={source.note_id}
                source={source}
                platform={platform}
              />
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** The Web's XhsDayView: sentiment, the topics people discussed, rumours and coverage notes. */
function DayView({
  day,
  platform,
  trend,
}: {
  day: XhsDay;
  platform: SentimentPlatform;
  trend?: ReactNode;
}) {
  const t = useTheme();
  const text = useText();
  const { locale } = usePreferences();
  const lang: Lang = locale === "en" ? "en" : "zh";
  const [rumors, setRumors] = useState(false);
  const [notes, setNotes] = useState(false);
  const when = formatPtTime(day.captured_at, lang);
  return (
    <View style={{ gap: 20 }}>
      <SentimentCard
        key={day.date_pt}
        day={day}
        platform={platform}
        trend={trend}
      />
      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
          <Copy size={18} bold>
            讨论话题
          </Copy>
          <Copy size={14} muted localize={false}>
            {String(day.topics.length)}
          </Copy>
        </View>
        <Glass style={{ paddingHorizontal: 16, paddingVertical: 4 }}>
          {day.topics.map((topic, index) => (
            <TopicRow
              key={topic.id}
              topic={topic}
              rank={index + 1}
              platform={platform}
              last={index === day.topics.length - 1}
            />
          ))}
        </Glass>
      </View>
      <View style={{ gap: 6 }}>
        <Copy size={12} muted>
          {platform === "x" ? `生成于 ${when}` : `采集于 ${when}`}
        </Copy>
        <Copy size={12} muted>
          话题为公开帖子的归纳，不构成投资建议。
        </Copy>
        {day.rumors.length > 0 ? (
          <View style={{ gap: 6 }}>
            <Disclosure
              label={text(`传言（${day.rumors.length} 条）`)}
              open={rumors}
              onPress={() => setRumors((value) => !value)}
            />
            {rumors
              ? day.rumors.map((rumor, index) => (
                  <View
                    key={index}
                    style={{
                      flexDirection: "row",
                      gap: 8,
                      alignItems: "flex-start",
                    }}
                  >
                    <View
                      style={{
                        borderWidth: 1,
                        borderColor: t.border,
                        borderRadius: 999,
                        paddingHorizontal: 8,
                        paddingVertical: 1,
                      }}
                    >
                      <Copy size={11} muted>
                        {rumor.status === "debunked" ? "已被否认" : "未经证实"}
                      </Copy>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Copy size={14} muted localize={false}>
                        {rumor.text}
                      </Copy>
                    </View>
                  </View>
                ))
              : null}
          </View>
        ) : null}
        {day.limitations.length > 0 ? (
          <View style={{ gap: 4 }}>
            <Disclosure
              label={text("覆盖说明")}
              open={notes}
              onPress={() => setNotes((value) => !value)}
            />
            {notes
              ? day.limitations.map((note, index) => (
                  <Copy key={index} size={12} muted localize={false}>
                    {`• ${note}`}
                  </Copy>
                ))
              : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** Mirrors DayView: the lean card (header, bar, breakdown, trend), then the topics list. */
function DayLoading() {
  return (
    <LoadingStatus label="正在加载情绪日报">
      <Glass style={{ padding: 16, gap: 14 }}>
        <Skeleton width={96} height={12} />
        <Skeleton width={112} height={24} />
        <Skeleton width={192} height={14} />
        <Skeleton height={12} radius={999} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 10 }}>
          {[0, 1, 2, 3, 4].map((index) => (
            <View key={index} style={{ width: "50%" }}>
              <Skeleton width={96} height={14} />
            </View>
          ))}
        </View>
        <Skeleton height={SENTIMENT_HEIGHT} />
      </Glass>
      <Skeleton width={112} height={20} />
      <Glass style={{ padding: 16, gap: 16 }}>
        {[0, 1, 2].map((index) => (
          <View key={index} style={{ gap: 6 }}>
            <Skeleton width={192} height={16} />
            <Skeleton width={index % 2 ? "50%" : "75%"} height={14} />
            <Skeleton width={128} height={12} />
          </View>
        ))}
      </Glass>
    </LoadingStatus>
  );
}

/** The Web's XhsSentimentPage: heading, day switcher, then the day. */
export function SentimentDigest({
  platform,
  title,
  tabs,
  revision,
}: {
  platform: SentimentPlatform;
  title: string;
  /** Rendered below the heading row, e.g. the X page's posts / sentiment switch. */
  tabs?: ReactNode;
  revision: number;
}) {
  const { locale } = usePreferences();
  const lang: Lang = locale === "en" ? "en" : "zh";
  const source = SOURCES[platform];
  const desktop = useDesktop();
  const [requested, setRequested] = useState<string | null>(null);
  const days = useResource(
    `${platform}-sentiment-days:${revision}`,
    source.readDays,
    20_000,
    { cache: true },
  );
  const list = days.data ?? [];
  const selected = isIsoDate(requested) ? requested : list[0]?.date_pt;
  const day = useResource(
    `${platform}-sentiment-day:${selected ?? "none"}:${revision}`,
    (signal) =>
      selected ? source.readDay(selected)(signal) : Promise.resolve(undefined),
    20_000,
    { cache: true },
  );
  const { older, newer } = selected
    ? neighbours(list, selected)
    : { older: null, newer: null };
  const busy = days.loading || day.loading;
  const select = (date: string | null) => {
    if (date) setRequested(date === list[0]?.date_pt ? null : date);
  };
  const refresh = () => {
    days.refresh();
    day.refresh();
  };

  let body: ReactNode;
  if (days.loading && !days.data) body = <DayLoading />;
  else if (days.error && !days.data)
    body = (
      <Failure
        message={
          platform === "x"
            ? "暂时无法加载 X 情绪。"
            : "暂时无法加载小红书情绪。"
        }
        retry={refresh}
      />
    );
  else if (!selected)
    body = (
      <Copy size={14} muted>
        {platform === "x"
          ? "还没有生成任何一天的情绪日报。"
          : "还没有导入任何一天的情绪日报。"}
      </Copy>
    );
  else if (day.data === null)
    body = (
      <View style={{ gap: 12, alignItems: "flex-start" }}>
        <Copy size={14} muted>
          这一天没有情绪日报。
        </Copy>
        {list[0] ? (
          <Button onPress={() => select(list[0].date_pt)}>查看最新一天</Button>
        ) : null}
      </View>
    );
  else if (day.error && !day.data)
    body = <Failure message="暂时无法加载这一天的内容。" retry={day.refresh} />;
  else if (!day.data) body = <DayLoading />;
  else
    body = (
      <DayView
        day={day.data}
        platform={platform}
        trend={
          list.length >= 2 ? (
            <TrendChart days={list} selected={selected} onSelect={select} />
          ) : undefined
        }
      />
    );

  return (
    <>
      {/* Phones stack the day switch under the title: side by side, the title wraps. */}
      <View
        style={
          desktop
            ? {
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }
            : { alignItems: "flex-start", gap: 12 }
        }
      >
        <PlatformHeading platform={platform} title={title} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
          <GlassIconButton
            icon={{
              ios: "chevron.left",
              android: "chevron_left",
              web: "chevron_left",
            }}
            label="前一天"
            disabled={!older}
            onPress={() => select(older)}
          />
          <View style={{ minWidth: phone(96), alignItems: "center" }}>
            <Copy size={14} bold localize={false}>
              {selected ? formatPtDate(selected, lang) : "—"}
            </Copy>
          </View>
          <GlassIconButton
            icon={{
              ios: "chevron.right",
              android: "chevron_right",
              web: "chevron_right",
            }}
            label="后一天"
            disabled={!newer}
            onPress={() => select(newer)}
          />
          <GlassIconButton
            icon={{
              ios: "arrow.clockwise",
              android: "refresh",
              web: "refresh",
            }}
            label="刷新"
            disabled={busy}
            onPress={refresh}
          />
        </View>
      </View>
      {tabs}
      {days.error && days.data ? (
        <Copy size={14} muted>
          暂时无法刷新，正在显示上次读取的内容。
        </Copy>
      ) : null}
      {body}
    </>
  );
}
