import { useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import {
  datedEarnings,
  earningsCloseReaction,
  earningsOpinionPairs,
  reportSession,
} from "../lib/earningsReview";
import { useNow } from "../lib/useNow";
import { calendarDays } from "../lib/marketEvents";
import { opinionDay } from "../lib/opinionDates";
import {
  loadOpinionActivity,
  opinionVideoUrl,
  type ActivityOpinion,
} from "../lib/opinionActivity";
import { finite, type EarningsData } from "../lib/stockResearch";
import { number, percent } from "../lib/models";
import { apiRequest } from "../lib/http";
import { useResource } from "../lib/useResource";
import { useTheme } from "../lib/theme";
import { Button, Copy, Glass, styles } from "./UI";
import { SourceLink } from "./Content";
import { Direction } from "./FollowedStockActivity";

type Props = { symbol: string; currency?: string; data: EarningsData };
export function StockEarningsReview({ symbol, currency, data }: Props) {
  const { earningsReport } = useLocalSearchParams<{
    earningsReport?: string;
  }>();
  const today = opinionDay(new Date(useNow()).toISOString());
  const reports = datedEarnings(data, today);
  const selected =
    reports.find(([date]) => date === earningsReport) ?? reports[0];
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState(false);
  return (
    <View style={{ gap: 12 }}>
      <View style={[styles.row, { flexWrap: "wrap", gap: 6 }]}>
        <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
          <Copy bold size={20}>
            财报前后对照
          </Copy>
          <Button
            size="sm"
            label="对照口径"
            selected={info}
            onPress={() => setInfo(!info)}
          >
            ⓘ
          </Button>
        </View>
        {!!selected && (
          <Button size="sm" label="财报发布日期" onPress={() => setOpen(!open)}>
            {selected[0]} ⌄
          </Button>
        )}
      </View>
      {info && (
        <Copy muted size={14}>
          观点取财报日（美东时间）前后各 7
          个自然日。股价对比财报发布前最后一次收盘和发布后第一次收盘：盘前发布看当天，盘后发布看下一个交易日。EPS
          预期来自 Yahoo Finance 提供的历史记录。
        </Copy>
      )}
      {open && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {reports.map(([date]) => (
            <Button
              size="sm"
              key={date}
              selected={date === selected[0]}
              onPress={() => {
                router.setParams({ tab: "earnings", earningsReport: date });
                setOpen(false);
              }}
            >
              {date}
            </Button>
          ))}
        </View>
      )}
      {selected ? (
        <Release
          key={symbol + selected[0]}
          day={selected[0]}
          today={today}
          report={selected[1]}
          symbol={symbol}
          currency={currency}
        />
      ) : (
        <Copy muted>暂无带明确发布日期的已公布 EPS。</Copy>
      )}
    </View>
  );
}
function Release({
  symbol,
  day,
  today,
  report,
  currency,
}: Omit<Props, "data"> & {
  day: string;
  today: string;
  report: EarningsData["earnings_dates"][number];
}) {
  const [limit, setLimit] = useState(3);
  const [wide, setWide] = useState(false);
  const theme = useTheme();
  const [start] = calendarDays(day, -7, 1);
  const [end] = calendarDays(day, 8, 1);
  const [last] = calendarDays(day, 7, 1);
  const key = `earnings:${symbol}:${day}:${today}`;
  const history = useResource(key + ":history", async (signal) => {
    const result = await apiRequest<{
      data: { date: string; close: number }[];
    }>(
      `/market/history/${encodeURIComponent(symbol)}?start=${start}&end=${end > today ? today : end}&interval=1d`,
      { signal },
    );
    if (!Array.isArray(result.data)) throw new Error("历史行情格式无效。");
    return result.data.filter(
      (b) => typeof b.date === "string" && finite(b.close),
    );
  });
  const opinions = useResource(key + ":opinions", (signal) =>
    loadOpinionActivity(start, last > today ? today : last, signal, symbol),
  );
  const reaction = earningsCloseReaction(
    history.data ?? [],
    day,
    today,
    reportSession(report.date ?? ""),
  );
  const pairs = earningsOpinionPairs(
    (opinions.data ?? []).filter(
      (o) => o.ticker.toUpperCase() === symbol.toUpperCase(),
    ),
    day,
  );
  const eps = (v: number | null) =>
    finite(v) ? [number(v), currency].filter(Boolean).join(" ") : "暂无";
  return (
    <Glass style={{ padding: 14, gap: 14 }}>
      <View
        onLayout={(e) => setWide(e.nativeEvent.layout.width >= 530)}
        style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}
      >
        <View style={{ flex: 1, gap: 4 }}>
          <Copy muted size={13}>
            EPS 预期
          </Copy>
          <Copy bold>{eps(report.eps_estimate)}</Copy>
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Copy muted size={13}>
            实际 EPS
          </Copy>
          <Copy bold>{eps(report.reported_eps)}</Copy>
        </View>
        <View style={{ width: wide ? 180 : "100%", gap: 4 }}>
          <Copy muted size={13}>
            前后收盘涨跌
          </Copy>
          <Copy
            bold
            color={
              reaction?.percent
                ? reaction.percent > 0
                  ? theme.chartUp
                  : theme.chartDown
                : theme.text
            }
          >
            {reaction
              ? percent(reaction.percent)
              : history.loading
                ? "加载中…"
                : "暂无"}
          </Copy>
          {!!reaction && (
            <Copy muted size={12} localize={false}>
              {reaction.before.day} → {reaction.after.day}
            </Copy>
          )}
        </View>
      </View>
      {!!history.error && <Copy color={theme.warning}>收盘价刷新失败。</Copy>}
      {!!opinions.error && (
        <Copy color={theme.warning}>博主观点刷新失败。</Copy>
      )}
      {(!!history.error || !!opinions.error) && (
        <Button
          size="sm"
          onPress={() => {
            if (history.error) history.refresh();
            if (opinions.error) opinions.refresh();
          }}
        >
          重试
        </Button>
      )}
      {opinions.loading ? (
        <Copy muted>加载中…</Copy>
      ) : !opinions.error && !pairs.length ? (
        <Copy muted>财报前后各 7 天内暂无收录观点。</Copy>
      ) : null}
      {pairs.slice(0, limit).map(([id, pair]) => (
        <View key={id} style={{ gap: 8 }}>
          <Copy bold localize={false}>
            {pair.after?.channel_title || pair.before?.channel_title || id}
          </Copy>
          <View style={{ flexDirection: wide ? "row" : "column", gap: 12 }}>
            <Side label="财报前" opinion={pair.before} wide={wide} />
            <Side label="财报后" opinion={pair.after} wide={wide} />
          </View>
        </View>
      ))}
      {pairs.length > limit && (
        <Button onPress={() => setLimit(limit + 3)}>查看更多博主</Button>
      )}
    </Glass>
  );
}
function Side({
  label,
  opinion,
  wide,
}: {
  label: string;
  opinion?: ActivityOpinion;
  wide: boolean;
}) {
  const url = opinion && opinionVideoUrl(opinion);
  return (
    <View style={{ flex: wide ? 1 : undefined, gap: 6 }}>
      <Copy size={13} muted>
        {label}
      </Copy>
      {opinion ? (
        <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Direction value={opinion.sentiment} />
            <Copy muted size={13} localize={false}>
              {opinion.opinion_date}
            </Copy>
          </View>
          {!!(opinion.thesis || opinion.summary) && (
            <Copy size={15} localize={false}>
              {opinion.thesis || opinion.summary}
            </Copy>
          )}
          {!!url && <SourceLink url={url}>原视频</SourceLink>}
        </>
      ) : (
        <Copy muted size={14}>
          暂无收录观点
        </Copy>
      )}
    </View>
  );
}
