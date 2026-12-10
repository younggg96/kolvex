// The Web's 回看 page (components/youtube/OpinionReview.tsx), view 全部观点: how stocks moved
// after every creator's bullish and bearish calls versus SPY, per holding period. Same order as
// the Web: holding period, the bullish and bearish cards (excess return, stock vs market, beat
// share, excess-return histogram whose bars open their opinions), the SPY backdrop, the
// confidence / strength breakdown, then the sample footer. The 博主排行 and 单个博主 views are
// not ported yet (MIGRATION item 8). Differences: cards stack, ⓘ notes expand in place.
import { useEffect, useState, type ReactNode } from "react";
import { Linking, Pressable, View, type LayoutChangeEvent } from "react-native";
import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import Svg, { G, Polyline, Rect } from "react-native-svg";
import { BackHeader } from "../components/BackHeader";
import { CompanyLogo } from "../components/CompanyLogo";
import { Filters } from "../components/Content";
import {
  Button,
  Copy,
  Failure,
  Glass,
  LoadingStatus,
  Page,
  Skeleton,
  phone,
} from "../components/UI";
import { safeExternal } from "../lib/links";
import { formatOpinionDate } from "../lib/opinionDates";
import { outcomeTone, signedPercent } from "../lib/opinionOutcome";
import {
  beatCount,
  benchmarkChange,
  benchmarkPath,
  binLabel,
  binQuery,
  callDirection,
  histogramHeights,
  horizonLabel,
  reviewFigure,
  segmentLabel,
  zeroPosition,
  type OpinionReview,
  type ReviewHistogramBin,
  type ReviewSegment,
  type ReviewSentiment,
  type ReviewStats,
} from "../lib/opinionReview";
import {
  readOpinionReview,
  readReviewBin,
  reviewT,
} from "../lib/opinionReviewApi";
import { useTheme } from "../lib/theme";
import { useResource } from "../lib/useResource";
import { usePreferences } from "../state/Preferences";

function useReview() {
  const { locale } = usePreferences();
  return {
    t: reviewT(locale),
    locale,
    intl: locale === "en" ? "en-US" : "zh-CN",
  };
}

function useToneColor() {
  const t = useTheme();
  return (tone: "positive" | "negative" | "flat") =>
    tone === "positive" ? t.accent : tone === "negative" ? t.negative : t.text;
}

/** Plain text from the Web's strings, already in the reader's language. */
function Text({
  children,
  size = 14,
  muted,
  bold,
  color,
}: {
  children: string;
  size?: number;
  muted?: boolean;
  bold?: boolean;
  color?: string;
}) {
  return (
    <Copy size={size} muted={muted} bold={bold} color={color} localize={false}>
      {children}
    </Copy>
  );
}

/** The Web's InfoTip: an ⓘ that opens its note in place. */
function Info({ label, children }: { label: string; children: string }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        hitSlop={12}
        onPress={() => setOpen((value) => !value)}
      >
        <SymbolView
          name={{ ios: "info.circle", android: "info", web: "info" }}
          size={13}
          tintColor={t.secondary}
        />
      </Pressable>
      {open ? (
        <View
          style={{
            width: "100%",
            padding: 10,
            borderRadius: 10,
            backgroundColor: t.tint,
          }}
        >
          <Text size={12}>{children}</Text>
        </View>
      ) : null}
    </>
  );
}

function Figure({ value, size = 14 }: { value: number; size?: number }) {
  const color = useToneColor();
  const figure = reviewFigure(value);
  return (
    <Text size={size} bold color={color(figure.tone)}>
      {figure.text}
    </Text>
  );
}

/** The Web's MoveRow: a move drawn from a centre line, left down and right up. */
function MoveRow({
  label,
  value,
  scale,
}: {
  label: string;
  value: number;
  scale: number;
}) {
  const t = useTheme();
  const width = Math.min((Math.abs(value) / scale) * 50, 50);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <View style={{ width: phone(120) }}>
        <Copy size={13} muted lines={1} localize={false}>
          {label}
        </Copy>
      </View>
      <View style={{ flex: 1, height: 10 }}>
        <View
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            borderRadius: 2,
            backgroundColor: `${t.text}59`,
            ...(value < 0
              ? { right: "50%", width: `${width}%` }
              : { left: "50%", width: `${width}%` }),
          }}
        />
        <View
          style={{
            position: "absolute",
            top: -4,
            bottom: -4,
            left: "50%",
            borderLeftWidth: 1,
            borderLeftColor: `${t.text}66`,
          }}
        />
      </View>
      <View style={{ width: phone(56), alignItems: "flex-end" }}>
        <Text size={13} bold>
          {signedPercent(value)}
        </Text>
      </View>
    </View>
  );
}

type Selection = { sentiment: ReviewSentiment; index: number };

/** Bins at or below 0% trailed the market; the rest beat it. Matches zeroPosition. */
function isWorseBin(bin: ReviewHistogramBin) {
  return bin.high !== null && bin.high <= 0;
}

function Histogram({
  sentiment,
  stats,
  selected,
  onSelect,
}: {
  sentiment: ReviewSentiment;
  stats: ReviewStats;
  selected: number | null;
  onSelect: (selection: Selection | null) => void;
}) {
  const t = useTheme();
  const { t: rt } = useReview();
  const bins = stats.histogram ?? [];
  const heights = histogramHeights(bins);
  const zero = zeroPosition(bins) * 100;
  return (
    <View style={{ gap: 6, marginTop: 8 }}>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 4,
        }}
      >
        <Text size={12} muted>
          {rt("youtubeOpinions.review.distribution")}
        </Text>
        <Info label={rt("youtubeOpinions.review.distribution")}>
          {rt("youtubeOpinions.review.distributionTip")}
        </Info>
      </View>
      <View
        style={{
          height: phone(112),
          flexDirection: "row",
          alignItems: "flex-end",
          gap: 3,
        }}
      >
        {bins.map((bin, index) => {
          const label = binLabel(bin, rt);
          const active = selected === index;
          const dimmed = selected !== null && !active;
          return (
            <Pressable
              key={`${bin.low}:${bin.high}`}
              accessibilityRole="button"
              accessibilityState={{ selected: active, disabled: !bin.count }}
              accessibilityLabel={rt("youtubeOpinions.review.binOpen", {
                range: label,
                count: String(bin.count),
              })}
              disabled={!bin.count}
              onPress={() => onSelect(active ? null : { sentiment, index })}
              style={{
                flex: 1,
                height: "100%",
                alignItems: "center",
                justifyContent: "flex-end",
                gap: 2,
              }}
            >
              <Copy size={11} bold={active} muted={!active} localize={false}>
                {String(bin.count)}
              </Copy>
              <View
                style={{
                  width: "100%",
                  height: `${Math.max(heights[index] * 78, bin.count ? 3 : 0)}%`,
                  borderTopLeftRadius: 2,
                  borderTopRightRadius: 2,
                  backgroundColor: isWorseBin(bin) ? t.chartDown : t.chartUp,
                  opacity: active ? 1 : dimmed ? 0.3 : 0.6,
                  borderWidth: active ? 2 : 0,
                  borderColor: t.text,
                }}
              />
            </Pressable>
          );
        })}
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: `${zero}%`,
            borderLeftWidth: 1,
            borderLeftColor: `${t.text}66`,
          }}
        />
      </View>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <Text size={11} bold color={t.negative}>
          {`← ${rt("youtubeOpinions.review.axisWorse")}`}
        </Text>
        <Text size={11} muted>
          {rt("youtubeOpinions.review.axisSame")}
        </Text>
        <Text size={11} bold color={t.accent}>
          {`${rt("youtubeOpinions.review.axisBetter")} →`}
        </Text>
      </View>
    </View>
  );
}

function SentimentBadge({ sentiment }: { sentiment: ReviewSentiment }) {
  const t = useTheme();
  const { t: rt } = useReview();
  const color = sentiment === "bullish" ? t.accent : t.negative;
  return (
    <View
      style={{
        paddingHorizontal: 6,
        paddingVertical: 1,
        borderRadius: 4,
        backgroundColor: `${color}1A`,
      }}
    >
      <Text size={11} bold color={color}>
        {rt(`youtubeOpinions.review.${sentiment}`)}
      </Text>
    </View>
  );
}

function Chip({ children }: { children: string }) {
  const t = useTheme();
  return (
    <View
      style={{
        paddingHorizontal: 6,
        paddingVertical: 1,
        borderRadius: 4,
        backgroundColor: t.tint,
      }}
    >
      <Text size={11} bold>
        {children}
      </Text>
    </View>
  );
}

/** The Web's Tile: a labelled figure; the sign or word states direction, colour only helps. */
function Tile({
  label,
  value,
  tone = "flat",
}: {
  label: string;
  value: string;
  tone?: "positive" | "negative" | "flat";
}) {
  const t = useTheme();
  const color = useToneColor();
  return (
    <View
      style={{
        flex: 1,
        minWidth: 0,
        paddingHorizontal: 10,
        paddingVertical: 8,
        borderRadius: 8,
        backgroundColor: t.tint,
      }}
    >
      <Copy size={11} muted lines={1} localize={false}>
        {label}
      </Copy>
      <Text size={14} bold color={color(tone)}>
        {value}
      </Text>
    </View>
  );
}

const LIST_STEP = 10;

/** The opinions behind one bar, each with its stock, the market and the gap. Newest first. */
function BinOpinions({
  horizon,
  sentiment,
  bin,
  onClose,
}: {
  horizon: number;
  sentiment: ReviewSentiment;
  bin: ReviewHistogramBin;
  onClose: () => void;
}) {
  const t = useTheme();
  const { t: rt, intl } = useReview();
  const [shown, setShown] = useState(LIST_STEP);
  const query = binQuery(horizon, sentiment, bin);
  const resource = useResource(
    `review-bin:${query}`,
    (signal) => readReviewBin(query, signal),
    20_000,
    { cache: true },
  );
  const data = resource.data;
  return (
    <Glass style={{ padding: 16, gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
        <View
          style={{
            flex: 1,
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 6,
          }}
        >
          <SentimentBadge sentiment={sentiment} />
          <Chip>{horizonLabel(horizon, rt)}</Chip>
          <Chip>
            {rt("youtubeOpinions.review.binRangeBadge", {
              range: binLabel(bin, rt),
            })}
          </Chip>
          <Text size={13} bold>
            {rt("youtubeOpinions.review.binCount", {
              count: String(bin.count),
            })}
          </Text>
        </View>
        <Button onPress={onClose}>
          {rt("youtubeOpinions.review.closeList")}
        </Button>
      </View>
      {!data ? (
        resource.loading ? (
          <LoadingStatus>
            <Skeleton height={64} />
            <Skeleton height={64} />
          </LoadingStatus>
        ) : (
          <Failure
            message={rt("youtubeOpinions.review.binFailed")}
            retry={resource.refresh}
          />
        )
      ) : data.opinions.length === 0 ? (
        <Text muted>{rt("youtubeOpinions.review.binEmpty")}</Text>
      ) : (
        <>
          {data.opinions.slice(0, shown).map((item, index) => {
            const video = item.video_url ? safeExternal(item.video_url) : null;
            const direction =
              item.ticker === data.benchmark
                ? callDirection(item.sentiment, item.return_pct)
                : null;
            return (
              <View
                key={item.id}
                style={{
                  gap: 8,
                  paddingTop: index ? 12 : 0,
                  borderTopWidth: index ? 1 : 0,
                  borderTopColor: t.border,
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    flexWrap: "wrap",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <CompanyLogo symbol={item.ticker} size={phone(20)} />
                  <Copy
                    size={14}
                    bold
                    role="link"
                    localize={false}
                    onPress={() =>
                      router.push({
                        pathname: "/stock/[symbol]",
                        params: { symbol: item.ticker },
                      })
                    }
                  >
                    {item.ticker}
                  </Copy>
                  {item.channel_id ? (
                    <Copy
                      size={13}
                      muted
                      lines={1}
                      role="link"
                      localize={false}
                      onPress={() =>
                        router.push({
                          pathname: "/creator/[platform]/[id]",
                          params: { platform: "youtube", id: item.channel_id! },
                        })
                      }
                    >
                      {item.channel_title || item.channel_id}
                    </Copy>
                  ) : null}
                  <Text size={12} muted>
                    {formatOpinionDate(item.published_at, intl)}
                  </Text>
                  {video ? (
                    <Pressable
                      accessibilityRole="link"
                      accessibilityLabel={rt(
                        "youtubeOpinions.review.watchVideo",
                      )}
                      hitSlop={10}
                      onPress={() =>
                        void Linking.openURL(video).catch(() => {})
                      }
                      style={{ marginLeft: "auto" }}
                    >
                      <SymbolView
                        name={{
                          ios: "play.circle",
                          android: "play_circle",
                          web: "play_circle",
                        }}
                        size={18}
                        tintColor={t.secondary}
                      />
                    </Pressable>
                  ) : null}
                </View>
                {direction ? (
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <Tile
                      label={rt("youtubeOpinions.review.cellStock", {
                        ticker: item.ticker,
                      })}
                      value={signedPercent(item.return_pct)}
                    />
                    <Tile
                      label={rt("youtubeOpinions.review.cellDirection")}
                      value={rt(
                        direction === "match"
                          ? "youtubeOpinions.review.directionMatch"
                          : direction === "against"
                            ? "youtubeOpinions.review.directionAgainst"
                            : "youtubeOpinions.review.directionFlat",
                      )}
                      tone={
                        direction === "match"
                          ? "positive"
                          : direction === "against"
                            ? "negative"
                            : "flat"
                      }
                    />
                  </View>
                ) : (
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <Tile
                      label={rt("youtubeOpinions.review.cellStock", {
                        ticker: item.ticker,
                      })}
                      value={signedPercent(item.return_pct)}
                    />
                    <Tile
                      label={rt("youtubeOpinions.review.cellMarket", {
                        benchmark: data.benchmark,
                      })}
                      value={signedPercent(item.benchmark_return_pct)}
                    />
                    <Tile
                      label={rt("youtubeOpinions.review.cellExcess")}
                      value={signedPercent(item.excess_return_pct)}
                      tone={outcomeTone(item.excess_return_pct)}
                    />
                  </View>
                )}
              </View>
            );
          })}
          {shown < data.opinions.length ? (
            <Button onPress={() => setShown((value) => value + LIST_STEP)}>
              {rt("youtubeOpinions.review.showMore")}
            </Button>
          ) : data.total > data.opinions.length ? (
            <Text size={12} muted>
              {rt("youtubeOpinions.review.binCapped", {
                shown: String(data.opinions.length),
              })}
            </Text>
          ) : null}
        </>
      )}
    </Glass>
  );
}

function SentimentCard({
  sentiment,
  stats,
  benchmark,
  minGroup,
  selected,
  onSelect,
}: {
  sentiment: ReviewSentiment;
  stats: ReviewStats;
  benchmark: string;
  minGroup: number;
  selected: number | null;
  onSelect: (selection: Selection | null) => void;
}) {
  const { t: rt } = useReview();
  const ready =
    stats.enough &&
    stats.mean_excess_pct !== undefined &&
    stats.mean_return_pct !== undefined &&
    stats.mean_benchmark_pct !== undefined;
  const beat = beatCount(stats);
  const scale = ready
    ? Math.max(
        5,
        Math.abs(stats.mean_return_pct!),
        Math.abs(stats.mean_benchmark_pct!),
      )
    : 5;
  return (
    <Glass style={{ padding: 16, gap: 10 }}>
      <Text size={12} muted>
        {rt(`youtubeOpinions.review.${sentiment}Card`, {
          count: String(stats.n),
        })}
      </Text>
      {!ready ? (
        <Text muted>
          {rt("youtubeOpinions.review.notEnough", { min: String(minGroup) })}
        </Text>
      ) : (
        <>
          <View style={{ gap: 2 }}>
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                alignItems: "center",
                gap: 4,
              }}
            >
              <Text size={12} muted>
                {rt("youtubeOpinions.review.excessLabel")}
              </Text>
              {stats.median_excess_pct !== undefined && stats.beat_share_ci ? (
                <Info label={rt("youtubeOpinions.review.excessLabel")}>
                  {rt("youtubeOpinions.review.excessTip", {
                    benchmark,
                    median: signedPercent(stats.median_excess_pct),
                    low: String(stats.beat_share_ci[0]),
                    high: String(stats.beat_share_ci[1]),
                  })}
                </Info>
              ) : null}
            </View>
            <Figure value={stats.mean_excess_pct!} size={30} />
          </View>
          <View style={{ gap: 8 }}>
            <MoveRow
              label={rt("youtubeOpinions.review.stockAverage")}
              value={stats.mean_return_pct!}
              scale={scale}
            />
            <MoveRow
              label={rt("youtubeOpinions.review.marketAverage", { benchmark })}
              value={stats.mean_benchmark_pct!}
              scale={scale}
            />
          </View>
          {beat !== null ? (
            <Text size={14}>
              {rt("youtubeOpinions.review.beatLine", {
                benchmark,
                n: String(stats.n),
                beat: String(beat),
                share: String(Math.round(stats.beat_share_pct ?? 0)),
              })}
            </Text>
          ) : null}
          <Histogram
            sentiment={sentiment}
            stats={stats}
            selected={selected}
            onSelect={onSelect}
          />
        </>
      )}
    </Glass>
  );
}

const MARKET_HEIGHT = phone(160);

/** The Web's MarketContext: the benchmark close with each week's bullish / bearish count. */
function MarketContext({ review }: { review: OpinionReview }) {
  const t = useTheme();
  const { t: rt, intl } = useReview();
  const [width, setWidth] = useState(0);
  const points = review.market.benchmark;
  if (points.length < 2) return null;
  const day = (value: string) => formatOpinionDate(value, intl);
  const change = benchmarkChange(points);
  const weeks = review.market.weekly_opinions;
  const maxWeek = Math.max(
    1,
    ...weeks.map((week) => week.bullish + week.bearish),
  );
  const first = points[0].date;
  const last = points[points.length - 1].date;
  const span = Date.parse(last) - Date.parse(first) || 1;
  // The Web draws in a 100 × 40 box stretched to the card; here the same box is scaled.
  const sx = width / 100;
  const sy = MARKET_HEIGHT / 40;
  const title = rt("youtubeOpinions.review.marketTitle", {
    benchmark: review.benchmark,
  });
  return (
    <View style={{ gap: 10 }}>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 4,
        }}
      >
        <Text size={18} bold>
          {title}
        </Text>
        <Info label={title}>
          {rt("youtubeOpinions.review.marketTip", {
            benchmark: review.benchmark,
          })}
        </Info>
      </View>
      <Glass style={{ padding: 16, gap: 10 }}>
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 12,
          }}
        >
          <View style={{ flexDirection: "row", gap: 6 }}>
            <Text bold>{review.benchmark}</Text>
            {change !== null ? <Figure value={change} /> : null}
          </View>
          {(
            [
              [t.text, "legendLine", 2],
              [`${t.chartUp}99`, "legendBullish", 10],
              [`${t.chartDown}99`, "legendBearish", 10],
            ] as const
          ).map(([color, key, height]) => (
            <View
              key={key}
              style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
            >
              <View
                style={{
                  width: height === 2 ? 16 : 10,
                  height,
                  borderRadius: 2,
                  backgroundColor: color,
                }}
              />
              <Text size={12} muted>
                {rt(`youtubeOpinions.review.${key}`, {
                  benchmark: review.benchmark,
                })}
              </Text>
            </View>
          ))}
        </View>
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel={title}
          onLayout={(event: LayoutChangeEvent) =>
            setWidth(event.nativeEvent.layout.width)
          }
          style={{ height: MARKET_HEIGHT }}
        >
          {width > 0 ? (
            <Svg width={width} height={MARKET_HEIGHT}>
              {weeks.map((week) => {
                const x =
                  ((Date.parse(week.week) - Date.parse(first)) / span) * 100;
                const bull = (week.bullish / maxWeek) * 12;
                const bear = (week.bearish / maxWeek) * 12;
                const left = Math.min(Math.max(x, 0), 98.5);
                return (
                  <G key={week.week}>
                    <Rect
                      x={left * sx}
                      y={(40 - bull) * sy}
                      width={1.5 * sx}
                      height={bull * sy}
                      fill={`${t.chartUp}99`}
                    />
                    <Rect
                      x={left * sx}
                      y={(40 - bull - bear) * sy}
                      width={1.5 * sx}
                      height={bear * sy}
                      fill={`${t.chartDown}99`}
                    />
                  </G>
                );
              })}
              <Polyline
                points={benchmarkPath(points, width, 26 * sy)}
                fill="none"
                stroke={t.text}
                strokeWidth={1.5}
                strokeLinejoin="round"
              />
            </Svg>
          ) : null}
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Text size={11} muted>
            {day(first)}
          </Text>
          <Text size={11} muted>
            {day(last)}
          </Text>
        </View>
      </Glass>
    </View>
  );
}

function SegmentTable({
  title,
  dimension,
  segments,
}: {
  title: string;
  dimension: "confidence" | "strength";
  segments: ReviewSegment[];
}) {
  const t = useTheme();
  const { t: rt } = useReview();
  if (!segments.length) return null;
  const cell = (children: ReactNode, flex: number, end = true) => (
    <View style={{ flex, alignItems: end ? "flex-end" : "flex-start" }}>
      {children}
    </View>
  );
  return (
    <View style={{ gap: 4 }}>
      <Text bold>{title}</Text>
      <View style={{ flexDirection: "row", paddingVertical: 6 }}>
        {cell(
          <Text size={12} muted>
            {rt("youtubeOpinions.review.group")}
          </Text>,
          2,
          false,
        )}
        {cell(
          <Text size={12} muted>
            {rt("youtubeOpinions.review.count")}
          </Text>,
          1,
        )}
        {cell(
          <Text size={12} muted>
            {rt("youtubeOpinions.review.meanShort")}
          </Text>,
          1.4,
        )}
        {cell(
          <Text size={12} muted>
            {rt("youtubeOpinions.review.beatShort")}
          </Text>,
          1.4,
        )}
      </View>
      {segments.map((segment) => (
        <View
          key={`${segment.low}-${segment.high}-${segment.unknown}`}
          style={{
            flexDirection: "row",
            alignItems: "center",
            paddingVertical: 8,
            borderTopWidth: 1,
            borderTopColor: t.border,
          }}
        >
          {cell(<Text>{segmentLabel(segment, dimension, rt)}</Text>, 2, false)}
          {cell(<Text>{String(segment.n)}</Text>, 1)}
          {segment.enough && segment.mean_excess_pct !== undefined ? (
            <>
              {cell(<Figure value={segment.mean_excess_pct} />, 1.4)}
              {cell(<Text>{`${segment.beat_share_pct}%`}</Text>, 1.4)}
            </>
          ) : (
            cell(
              <Text size={12} muted>
                {rt("youtubeOpinions.review.tooFew")}
              </Text>,
              2.8,
            )
          )}
        </View>
      ))}
    </View>
  );
}

/** Mirrors the loaded page: holding period, two sentiment cards, then the market chart. */
function ReviewSkeleton({ label }: { label: string }) {
  const t = useTheme();
  return (
    <LoadingStatus label={label}>
      <Skeleton width={128} height={32} radius={999} />
      {[0, 1].map((card) => (
        <Glass key={card} style={{ padding: 16, gap: 12 }}>
          <Skeleton width={128} height={12} />
          <Skeleton width="60%" height={28} />
          <Skeleton height={12} />
          <Skeleton height={12} />
          <View
            style={{
              height: phone(112),
              flexDirection: "row",
              alignItems: "flex-end",
              gap: 3,
            }}
          >
            {[0.15, 0.12, 0.25, 0.45, 0.8, 1, 0.35, 0.1, 0.06, 0.04].map(
              (height, index) => (
                <View
                  key={index}
                  style={{
                    flex: 1,
                    height: `${Math.max(height * 78, 3)}%`,
                    borderRadius: 2,
                    backgroundColor: t.tint,
                  }}
                />
              ),
            )}
          </View>
        </Glass>
      ))}
    </LoadingStatus>
  );
}

export default function OpinionReviewScreen() {
  const { t: rt, intl } = useReview();
  const [days, setDays] = useState("20");
  const [sentiment, setSentiment] = useState<ReviewSentiment>("bullish");
  const [selection, setSelection] = useState<Selection | null>(null);
  const resource = useResource("opinion-review", readOpinionReview, 70_000, {
    cache: true,
  });
  const result = resource.data;
  const building = !!result && "building" in result;
  const review = result && !("building" in result) ? result : undefined;
  const { refresh } = resource;
  // The first snapshot takes a few seconds to build on the server; ask again until it is ready.
  useEffect(() => {
    if (!building) return;
    const timer = setTimeout(refresh, 5000);
    return () => clearTimeout(timer);
  }, [building, refresh, result]);
  const horizon = review?.groups[days];
  const selectedBin = selection
    ? horizon?.[selection.sentiment].overall.histogram?.[selection.index]
    : undefined;

  let body: ReactNode;
  if (review) {
    body = (
      <>
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Filters
            size="sm"
            value={days}
            onChange={(value) => {
              setDays(value);
              setSelection(null);
            }}
            values={review.horizons.map(
              (value) => [String(value), horizonLabel(value, rt)] as const,
            )}
          />
          <Info label={rt("youtubeOpinions.review.horizonLabel")}>
            {rt("youtubeOpinions.review.horizonTip")}
          </Info>
          {review.refreshing ? (
            <Text size={12} muted>
              {rt("youtubeOpinions.review.refreshing")}
            </Text>
          ) : null}
        </View>
        {horizon
          ? (["bullish", "bearish"] as const).map((key) => (
              <SentimentCard
                key={`${key}:${days}`}
                sentiment={key}
                stats={horizon[key].overall}
                benchmark={review.benchmark}
                minGroup={review.min_group}
                selected={selection?.sentiment === key ? selection.index : null}
                onSelect={setSelection}
              />
            ))
          : null}
        {horizon && selectedBin && selection ? (
          <BinOpinions
            key={`${days}:${selection.sentiment}:${selection.index}`}
            horizon={Number(days)}
            sentiment={selection.sentiment}
            bin={selectedBin}
            onClose={() => setSelection(null)}
          />
        ) : null}
        <MarketContext review={review} />
        {horizon ? (
          <View style={{ gap: 10 }}>
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <Text size={18} bold>
                {rt("youtubeOpinions.review.segmentsTitle", {
                  days: horizonLabel(Number(days), rt),
                })}
              </Text>
              <Filters
                size="sm"
                value={sentiment}
                onChange={(value) => setSentiment(value as ReviewSentiment)}
                values={[
                  ["bullish", rt("youtubeOpinions.review.bullish")],
                  ["bearish", rt("youtubeOpinions.review.bearish")],
                ]}
              />
            </View>
            <Glass style={{ padding: 16, gap: 24 }}>
              <SegmentTable
                title={rt("youtubeOpinions.review.byConfidence")}
                dimension="confidence"
                segments={horizon[sentiment].confidence}
              />
              <SegmentTable
                title={rt("youtubeOpinions.review.byStrength")}
                dimension="strength"
                segments={horizon[sentiment].strength}
              />
            </Glass>
          </View>
        ) : null}
        <View
          style={{
            gap: 4,
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
          }}
        >
          <Text size={12} muted>
            {rt("youtubeOpinions.review.coverageShort", {
              kept: String(review.counts.after_dedupe),
              bullish: String(review.counts.bullish),
              bearish: String(review.counts.bearish),
            })}
          </Text>
          <Info label={rt("youtubeOpinions.review.coverageLabel")}>
            {rt("youtubeOpinions.review.coverage", {
              opinions: String(review.counts.opinions),
              kept: String(review.counts.after_dedupe),
              bullish: String(review.counts.bullish),
              bearish: String(review.counts.bearish),
              neutral: String(review.counts.neutral_or_mixed),
              onBenchmark: String(review.counts.on_benchmark ?? 0),
              benchmark: review.benchmark,
              noPrice: String(review.counts.no_price_data),
            })}
          </Info>
          <Text size={12} muted>
            {`· ${rt("youtubeOpinions.review.asOf", { date: formatOpinionDate(review.as_of, intl) })}`}
          </Text>
          <Text size={12} muted>
            {`· ${rt("youtubeOpinions.review.disclaimer")}`}
          </Text>
        </View>
      </>
    );
  } else if (resource.loading || building) {
    body = (
      <ReviewSkeleton
        label={
          building ? rt("youtubeOpinions.review.building") : "正在加载数据"
        }
      />
    );
  } else {
    body = (
      <Failure
        message={rt("youtubeOpinions.review.failed")}
        retry={resource.refresh}
      />
    );
  }

  return (
    <Page
      floatingHeader={<BackHeader />}
      title={rt("youtubeOpinions.review.title")}
      onRefresh={resource.refresh}
      refreshing={resource.loading && !!review}
    >
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 4,
        }}
      >
        <Text size={12} muted>
          {rt("youtubeOpinions.review.howLabel")}
        </Text>
        <Info label={rt("youtubeOpinions.review.howLabel")}>
          {rt("youtubeOpinions.review.how", {
            benchmark: review?.benchmark ?? "SPY",
            min: String(review?.min_group ?? 30),
          })}
        </Info>
      </View>
      {body}
    </Page>
  );
}
