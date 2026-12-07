// The Web's FearGreedCard (components/decision/FearGreedCard.tsx) on a phone: the latest
// CNN Fear & Greed score with its rating, a five-band scale and the past month's line.
// The month line is static here; the Web lets a pointer scrub it to show one day's score.
import { Linking, View } from "react-native";
import {
  FEAR_GREED_BANDS,
  FEAR_GREED_RATINGS,
  bandFor,
  lastMonth,
  readFearGreed,
} from "../lib/fearGreed";
import { useText } from "../lib/i18n";
import { useTheme } from "../lib/theme";
import { useResource } from "../lib/useResource";
import { usePreferences } from "../state/Preferences";
import { Sparkline } from "./MarketCards";
import { ArrowLink } from "./MarketWatchlist";
import {
  Button,
  Copy,
  Glass,
  LoadingStatus,
  Skeleton,
  phone,
  styles,
} from "./UI";

const CNN_SOURCE = "https://www.cnn.com/markets/fear-and-greed";

type Rating = keyof typeof FEAR_GREED_RATINGS;

type Palette = ReturnType<typeof useTheme>;

/**
 * Fear reads as the market-down tone, greed as market-up; the rating text always
 * accompanies the colour. `strength` stands in for the Web's `/60` fill opacity.
 */
function bandFill(rating: Rating, t: Palette) {
  if (rating === "neutral") return { color: t.secondary, strength: 1 };
  const color = rating.endsWith("fear") ? t.chartDown : t.chartUp;
  return { color, strength: rating.startsWith("extreme") ? 1 : 0.6 };
}

function ratingText(rating: Rating, t: Palette) {
  if (rating === "neutral") return t.secondary;
  return rating.endsWith("fear") ? t.negative : t.accent;
}

/** Five CNN bands, the active one at full strength, and a marker at the score. */
function BandScale({ score, label }: { score: number; label: string }) {
  const t = useTheme();
  const text = useText();
  const active = bandFor(score).rating;
  const position = Math.min(100, Math.max(0, score));
  const rating = FEAR_GREED_RATINGS[active];
  const { locale } = usePreferences();
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={text(label)}
      accessibilityValue={{
        min: 0,
        max: 100,
        now: Math.round(score),
        text: `${Math.round(score)} / 100, ${locale === "en" ? rating.en : rating.zh}`,
      }}
    >
      <View style={{ paddingTop: 6 }}>
        <View style={{ flexDirection: "row", gap: 2 }}>
          {FEAR_GREED_BANDS.map((band, index) => {
            const fill = bandFill(band.rating, t);
            return (
              <View
                key={band.rating}
                style={{
                  flexGrow: band.to - band.from,
                  flexBasis: 0,
                  height: 8,
                  backgroundColor: fill.color,
                  opacity: fill.strength * (band.rating === active ? 1 : 0.25),
                  borderTopLeftRadius: index === 0 ? 4 : 0,
                  borderBottomLeftRadius: index === 0 ? 4 : 0,
                  borderTopRightRadius:
                    index === FEAR_GREED_BANDS.length - 1 ? 4 : 0,
                  borderBottomRightRadius:
                    index === FEAR_GREED_BANDS.length - 1 ? 4 : 0,
                }}
              />
            );
          })}
        </View>
        {/* The marker: 4 wide, centred on the score, with a ring in the card colour. */}
        <View
          style={{
            position: "absolute",
            top: 0,
            left: `${position}%`,
            width: 8,
            height: 20,
            marginLeft: -4,
            borderRadius: 4,
            borderWidth: 2,
            borderColor: t.surface,
            backgroundColor: t.text,
          }}
        />
      </View>
      <View style={[styles.row, { marginTop: 6 }]}>
        <Copy size={12} muted>
          0 恐慌
        </Copy>
        <Copy size={12} muted localize={false}>
          50
        </Copy>
        <Copy size={12} muted>
          贪婪 100
        </Copy>
      </View>
    </View>
  );
}

function CardSkeleton() {
  return (
    <LoadingStatus label="正在加载恐慌与贪婪指数">
      {/* Mirrors the loaded card: score row, band scale with its labels, month line. */}
      <Skeleton width={phone(160)} height={36} radius={10} />
      <View style={{ gap: 6 }}>
        <Skeleton height={8} radius={4} />
        <View style={styles.row}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} width={phone(28)} height={14} radius={6} />
          ))}
        </View>
      </View>
      <Skeleton height={phone(48)} radius={8} />
    </LoadingStatus>
  );
}

export function FearGreedCard({ revision }: { revision: number }) {
  const t = useTheme();
  const text = useText();
  const { locale } = usePreferences();
  const r = useResource(
    `market-fear-greed:${revision}`,
    (signal) => readFearGreed(signal),
    15000,
    { cache: true },
  );
  const current = r.data?.at(-1);
  const month = lastMonth(r.data ?? []);
  const rating = current?.rating ? FEAR_GREED_RATINGS[current.rating] : null;
  const title = "恐慌与贪婪指数";
  const score = current?.score.toLocaleString(
    locale === "en" ? "en-US" : "zh-CN",
    { maximumFractionDigits: 2 },
  );
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.row}>
        <Copy size={18} bold>
          {title}
        </Copy>
        <ArrowLink
          label="查看原始指数"
          onPress={() =>
            void Linking.openURL(CNN_SOURCE).catch(() => undefined)
          }
        />
      </View>
      <Glass clear style={{ padding: 16, gap: 16 }}>
        {r.loading && !r.data ? (
          <CardSkeleton />
        ) : (
          <>
            {/* `r.error` is a string: `{r.error && …}` would render "" outside <Text> and crash. */}
            {r.error ? (
              <View accessibilityRole="alert" style={{ gap: 8 }}>
                <Copy size={14} muted>
                  {current
                    ? "暂时无法刷新，正在显示上次读取的数据。"
                    : "暂时无法加载指数。"}
                </Copy>
                <View style={{ alignSelf: "flex-start" }}>
                  <Button size="sm" onPress={r.refresh}>
                    重试
                  </Button>
                </View>
              </View>
            ) : null}
            {current ? (
              <>
                <View style={{ gap: 12 }}>
                  <View
                    style={{
                      flexDirection: "row",
                      flexWrap: "wrap",
                      alignItems: "baseline",
                      columnGap: 12,
                    }}
                  >
                    <View
                      style={{ flexDirection: "row", alignItems: "baseline" }}
                    >
                      <Copy size={36} bold localize={false}>
                        {score}
                      </Copy>
                      <Copy size={14} muted localize={false}>
                        {" / 100"}
                      </Copy>
                    </View>
                    {rating && current.rating && (
                      <Copy
                        size={14}
                        bold
                        localize={false}
                        color={ratingText(current.rating, t)}
                      >
                        {locale === "en" ? rating.en : rating.zh}
                      </Copy>
                    )}
                  </View>
                  <BandScale score={current.score} label={title} />
                </View>
                {month.length > 1 && (
                  <View
                    style={{
                      borderTopWidth: 1,
                      borderColor: t.border,
                      paddingTop: 12,
                    }}
                  >
                    <View
                      accessible
                      accessibilityRole="image"
                      accessibilityLabel={`${text("恐慌与贪婪指数近一个月走势")}: ${month[0].score} → ${month.at(-1)?.score}`}
                      style={{ opacity: 0.7 }}
                    >
                      <Sparkline
                        values={month.map((point) => point.score)}
                        color={t.text}
                        height={phone(56)}
                      />
                    </View>
                    <View style={styles.row}>
                      <Copy size={12} muted localize={false}>
                        {month[0].date}
                      </Copy>
                      <Copy size={12} muted localize={false}>
                        {month.at(-1)?.date}
                      </Copy>
                    </View>
                  </View>
                )}
              </>
            ) : !r.error ? (
              <Copy size={14} muted>
                尚未导入指数数据。
              </Copy>
            ) : null}
          </>
        )}
      </Glass>
    </View>
  );
}
