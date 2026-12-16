// The Web's FedCutChart (components/decision/FedCutChart.tsx) with its FedRatePathChart, on
// the macro page: CME FedWatch odds for the next FOMC decision, the expected rate path and
// the meeting × target-range grid. A collapsible card, open by default, as on the Web.
// Differences: the path chart is read by tapping a meeting (the Web shows a hover tooltip),
// and the wide grid keeps its meeting column fixed while the ranges scroll sideways.
import { useState } from "react";
import {
  Linking,
  Pressable,
  ScrollView,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { SymbolView } from "expo-symbols";
import Svg, { Circle, Line, Polyline, Text as SvgText } from "react-native-svg";
import {
  meetingGrid,
  mostLikely,
  readFedWatch,
  type FedWatchMeeting,
} from "../lib/fedwatch";
import { errorForStatus } from "../lib/http";
import { useText } from "../lib/i18n";
import { useDesktop } from "../lib/layout";
import { useTheme } from "../lib/theme";
import { useResource } from "../lib/useResource";
import { useVisiblePolling } from "../lib/useVisiblePolling";
import { usePreferences } from "../state/Preferences";
import { Copy, Glass, LoadingStatus, Skeleton, phone } from "./UI";

const SOURCE_URL =
  "https://www.cmegroup.com/markets/interest-rates/cme-fedwatch-tool.html";
const POLL_MS = 60_000;

/** Two-digit hex alpha for a 0–1 opacity. */
const alpha = (value: number) =>
  Math.round(Math.min(1, Math.max(0, value)) * 255)
    .toString(16)
    .padStart(2, "0");

function InfoButton({ open, onPress }: { open: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="利率路径说明"
      accessibilityState={{ expanded: open }}
      hitSlop={12}
      onPress={onPress}
    >
      <SymbolView
        name={{ ios: "info.circle", android: "info", web: "info" }}
        size={13}
        tintColor={t.secondary}
      />
    </Pressable>
  );
}

const CHART_HEIGHT = phone(192);
const AXIS_WIDTH = 48;
const PAD = { top: 12, right: 12, bottom: 22 };

/** The Web's FedRatePathChart: expected policy rate after each meeting, tap to read one. */
function RatePathChart({
  meetings,
  current,
}: {
  meetings: FedWatchMeeting[];
  current?: { lower_bp: number; upper_bp: number };
}) {
  const t = useTheme();
  const text = useText();
  const { locale } = usePreferences();
  const intl = locale === "en" ? "en-US" : "zh-CN";
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const label = (date: string) =>
    new Intl.DateTimeFormat(intl, {
      month: "short",
      year: "2-digit",
      timeZone: "UTC",
    }).format(new Date(`${date}T00:00:00Z`));
  const rate = (bp: number) => `${(bp / 100).toFixed(2)}%`;
  const range = (lower: number, upper: number) =>
    `${(lower / 100).toFixed(2)}–${(upper / 100).toFixed(2)}%`;
  const currentMid = current
    ? (current.lower_bp + current.upper_bp) / 2
    : undefined;
  const values = meetings.map((meeting) => meeting.expected_bp);
  if (currentMid !== undefined) values.push(currentMid);
  const min = Math.floor((Math.min(...values) - 10) / 25) * 25;
  const max = Math.ceil((Math.max(...values) + 10) / 25) * 25;
  const ticks = Array.from(
    { length: (max - min) / 25 + 1 },
    (_, i) => min + i * 25,
  );
  const plotLeft = AXIS_WIDTH;
  const plotRight = Math.max(plotLeft + 1, width - PAD.right);
  const plotTop = PAD.top;
  const plotBottom = CHART_HEIGHT - PAD.bottom;
  const x = (index: number) =>
    meetings.length < 2
      ? (plotLeft + plotRight) / 2
      : plotLeft + (index / (meetings.length - 1)) * (plotRight - plotLeft);
  const y = (bp: number) =>
    plotBottom - ((bp - min) / (max - min || 1)) * (plotBottom - plotTop);
  // The Web's preserveStartEnd: first and last labels always, others while they fit.
  const labelEvery = Math.max(
    1,
    Math.ceil(
      meetings.length / Math.max(2, Math.floor((plotRight - plotLeft) / 48)),
    ),
  );
  const point = selected === null ? null : meetings[selected];
  const likely = point ? mostLikely(point.outcomes) : undefined;
  const select = (locationX: number) => {
    if (!meetings.length) return;
    let best = 0;
    for (let i = 1; i < meetings.length; i += 1)
      if (Math.abs(x(i) - locationX) < Math.abs(x(best) - locationX)) best = i;
    setSelected((current) => (current === best ? null : best));
  };
  return (
    <View style={{ gap: 8 }}>
      <Pressable
        // Screen readers get every meeting's rate from the value; tapping is visual only.
        accessibilityRole="image"
        accessibilityLabel={text("利率路径预期")}
        accessibilityValue={{
          text: meetings
            .map(
              (meeting) =>
                `${meeting.meeting_date} ${rate(meeting.expected_bp)}`,
            )
            .join(", "),
        }}
        onLayout={(event: LayoutChangeEvent) =>
          setWidth(event.nativeEvent.layout.width)
        }
        onPress={(event) => select(event.nativeEvent.locationX)}
        style={{ height: CHART_HEIGHT }}
      >
        {width > 0 && (
          <Svg width={width} height={CHART_HEIGHT}>
            {ticks.map((tick) => (
              <Line
                key={tick}
                x1={plotLeft}
                x2={plotRight}
                y1={y(tick)}
                y2={y(tick)}
                stroke={t.border}
                strokeWidth={1}
              />
            ))}
            {ticks.map((tick) => (
              <SvgText
                key={`label-${tick}`}
                x={plotLeft - 6}
                y={y(tick) + 4}
                fontSize={11}
                fill={t.secondary}
                textAnchor="end"
              >
                {rate(tick)}
              </SvgText>
            ))}
            {currentMid !== undefined && (
              <>
                <Line
                  x1={plotLeft}
                  x2={plotRight}
                  y1={y(currentMid)}
                  y2={y(currentMid)}
                  stroke={t.secondary}
                  strokeOpacity={0.6}
                  strokeDasharray="3 4"
                />
                <SvgText
                  x={plotLeft + 4}
                  y={y(currentMid) - 4}
                  fontSize={11}
                  fill={t.secondary}
                >
                  {text("当前")}
                </SvgText>
              </>
            )}
            {point && selected !== null && (
              <Line
                x1={x(selected)}
                x2={x(selected)}
                y1={plotTop}
                y2={plotBottom}
                stroke={t.secondary}
                strokeOpacity={0.4}
              />
            )}
            <Polyline
              points={meetings
                .map((meeting, i) => `${x(i)},${y(meeting.expected_bp)}`)
                .join(" ")}
              fill="none"
              stroke={t.compare}
              strokeWidth={2}
              strokeLinejoin="round"
            />
            {meetings.map((meeting, i) => (
              <Circle
                key={meeting.meeting_date}
                cx={x(i)}
                cy={y(meeting.expected_bp)}
                r={i === selected ? 5 : 4}
                fill={t.compare}
                stroke={t.background}
                strokeWidth={2}
              />
            ))}
            {meetings.map((meeting, i) =>
              i === 0 || i === meetings.length - 1 || i % labelEvery === 0 ? (
                <SvgText
                  key={`x-${meeting.meeting_date}`}
                  x={x(i)}
                  y={CHART_HEIGHT - 6}
                  fontSize={11}
                  fill={t.secondary}
                  textAnchor={
                    i === 0
                      ? "start"
                      : i === meetings.length - 1
                        ? "end"
                        : "middle"
                  }
                >
                  {label(meeting.meeting_date)}
                </SvgText>
              ) : null,
            )}
          </Svg>
        )}
      </Pressable>
      {point ? (
        <View style={{ gap: 2 }}>
          <Copy size={12} bold localize={false}>
            {point.meeting_date}
          </Copy>
          <Copy size={12}>{`预期利率 ${rate(point.expected_bp)}`}</Copy>
          {likely ? (
            <Copy
              size={12}
              muted
            >{`最可能 ${range(likely.lower_bp, likely.upper_bp)} · ${likely.probability.toFixed(1)}%`}</Copy>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const CELL_WIDTH = phone(60);
const ROW_HEIGHT = phone(32);
// Three label lines (range start, range end, 当前) at 12pt with their line height.
const HEAD_HEIGHT = phone(72);

/** The Web's odds table: meeting rows fixed on the left, target ranges scroll sideways. */
function OddsGrid({
  columns,
  rows,
  currentLower,
}: ReturnType<typeof meetingGrid> & { currentLower?: number }) {
  const t = useTheme();
  const text = useText();
  const desktop = useDesktop();
  const rowHeight = desktop ? 28 : ROW_HEIGHT;
  // Wide windows share the card's width between the ranges, as the Web's table does.
  const cell = desktop ? { flex: 1 } : { width: CELL_WIDTH };
  const table = (
    <View style={desktop ? { flex: 1 } : undefined}>
      <View style={{ flexDirection: "row", height: HEAD_HEIGHT }}>
        {columns.map((lower) => (
          <View
            key={lower}
            style={{
              ...cell,
              alignItems: "center",
              justifyContent: "flex-end",
              paddingBottom: 2,
            }}
          >
            <Copy size={12} muted localize={false}>
              {`${(lower / 100).toFixed(2)}–`}
            </Copy>
            <Copy size={12} muted localize={false}>
              {`${((lower + 25) / 100).toFixed(2)}%`}
            </Copy>
            {lower === currentLower ? (
              <Copy size={12} muted>
                当前
              </Copy>
            ) : null}
          </View>
        ))}
      </View>
      {rows.map((row) => (
        <View
          key={row.meeting_date}
          style={{ flexDirection: "row", height: rowHeight }}
        >
          {row.cells.map((value, index) => (
            <View
              key={columns[index]}
              style={{
                ...(desktop ? cell : { width: CELL_WIDTH - 2 }),
                margin: 1,
                borderRadius: 6,
                alignItems: "center",
                justifyContent: "center",
                // The Web's compare-1 heat: 8% plus up to 50% with the probability.
                backgroundColor: value
                  ? `${t.compare}${alpha(0.08 + (value / 100) * 0.5)}`
                  : "transparent",
              }}
            >
              <Copy size={12} muted={value === 0} localize={false}>
                {value === null
                  ? "—"
                  : value === 0
                    ? "0%"
                    : `${value.toFixed(1)}%`}
              </Copy>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
  return (
    <View
      accessible
      accessibilityLabel={text("各次议息会议的目标利率概率")}
      style={{ flexDirection: "row" }}
    >
      <View style={{ paddingRight: 8 }}>
        <View style={{ height: HEAD_HEIGHT, justifyContent: "flex-end" }}>
          <Copy size={12} muted>
            会议
          </Copy>
        </View>
        {rows.map((row) => (
          <View
            key={row.meeting_date}
            style={{ height: rowHeight, justifyContent: "center" }}
          >
            <Copy size={12} localize={false}>
              {row.meeting_date}
            </Copy>
          </View>
        ))}
      </View>
      {desktop ? (
        table
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {table}
        </ScrollView>
      )}
    </View>
  );
}

function PanelSkeleton() {
  return (
    <LoadingStatus label="正在获取 FedWatch 数据">
      {/* Mirrors the loaded body: decision row, three odds, cut line, rate path, odds table. */}
      <Skeleton width={phone(128)} height={14} />
      <View style={{ flexDirection: "row", gap: 12 }}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={{ flex: 1, gap: 4 }}>
            <Skeleton width={phone(48)} height={14} />
            <Skeleton width={phone(80)} height={24} />
          </View>
        ))}
      </View>
      <Skeleton height={16} />
      <Skeleton height={CHART_HEIGHT} radius={12} />
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} height={ROW_HEIGHT - 6} />
      ))}
    </LoadingStatus>
  );
}

export function FedWatchPanel({ user }: { user: string }) {
  const desktop = useDesktop();
  const t = useTheme();
  const { locale } = usePreferences();
  const intl = locale === "en" ? "en-US" : "zh-CN";
  const [open, setOpen] = useState(true);
  const [info, setInfo] = useState(false);
  const r = useResource(
    `fedwatch:${user}:${open}`,
    (signal) =>
      open ? readFedWatch(user, signal) : Promise.resolve(undefined),
    35_000,
    { cache: true },
  );
  useVisiblePolling(r.refresh, POLL_MS, open);
  const data = r.data;
  const probabilities = data?.probabilities;
  const stale = data?.status === "stale" || !!r.error;
  const refreshing = r.loading && !!data;
  const percent = (value: number) =>
    new Intl.NumberFormat(intl, {
      style: "percent",
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(value / 100);
  const groups = probabilities
    ? [
        { label: "降息", value: probabilities.cut },
        { label: "维持不变", value: probabilities.unchanged },
        { label: "加息", value: probabilities.hike },
      ]
    : [];
  const grid = data ? meetingGrid(data) : { columns: [], rows: [] };
  return (
    <Glass clear={desktop} style={{ paddingHorizontal: 16 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((value) => !value)}
        style={{
          minHeight: phone(64),
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <View>
          <Copy size={14} bold>
            利率走势
          </Copy>
          <Copy size={12} muted localize={false}>
            CME FedWatch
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
        />
      </Pressable>
      {open && (
        <View
          style={{
            borderTopWidth: 1,
            borderColor: t.border,
            paddingTop: 12,
            paddingBottom: 12,
            gap: 12,
          }}
        >
          {r.loading && !data ? (
            <PanelSkeleton />
          ) : (
            <>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  minHeight: 44,
                }}
              >
                <Copy size={12} muted>
                  {data?.meeting_date
                    ? `议息决议：${data.meeting_date}`
                    : "下次议息会议"}
                </Copy>
                <Pressable
                  accessibilityRole="button"
                  disabled={refreshing}
                  hitSlop={8}
                  onPress={r.refresh}
                  style={({ pressed }) => ({
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 999,
                    backgroundColor: pressed ? t.wash : "transparent",
                    opacity: refreshing ? 0.5 : 1,
                  })}
                >
                  <Copy size={13} bold>
                    {refreshing ? "刷新中…" : "刷新"}
                  </Copy>
                </Pressable>
              </View>
              {stale && probabilities ? (
                <Copy size={12} muted>
                  数据已过期，请核对来源时间。
                </Copy>
              ) : null}
              {probabilities && data ? (
                <>
                  <View style={{ flexDirection: "row", gap: 12 }}>
                    {groups.map(({ label, value }) => (
                      <View key={label} style={{ flex: 1, gap: 4 }}>
                        <Copy size={12} muted>
                          {label}
                        </Copy>
                        <Copy size={desktop ? 24 : 20} bold localize={false}>
                          {percent(value)}
                        </Copy>
                      </View>
                    ))}
                  </View>
                  <Copy
                    size={12}
                    muted
                  >{`降息 25 基点：${percent(probabilities.cut_25)} · 降息 50+ 基点：${percent(probabilities.cut_50_plus)}`}</Copy>
                  {data.meetings && data.meetings.length > 1 ? (
                    <View style={{ gap: 8 }}>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        <Copy size={14} bold>
                          利率路径预期
                        </Copy>
                        <InfoButton
                          open={info}
                          onPress={() => setInfo((value) => !value)}
                        />
                      </View>
                      {info ? (
                        <Copy size={12} muted>
                          每个点是 CME
                          联邦基金期货对该次会议各目标区间的概率，按区间中值加权得到的预期利率。
                        </Copy>
                      ) : null}
                      <RatePathChart
                        meetings={data.meetings}
                        current={data.current_target}
                      />
                    </View>
                  ) : null}
                  <OddsGrid
                    columns={grid.columns}
                    rows={grid.rows}
                    currentLower={data.current_target?.lower_bp}
                  />
                </>
              ) : (
                <Copy size={12} muted>
                  {r.error === errorForStatus(401)
                    ? "请登录后查看 FedWatch 数据。"
                    : "FedWatch 数据暂不可用，请重试刷新。"}
                </Copy>
              )}
            </>
          )}
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              columnGap: 16,
              rowGap: 4,
            }}
          >
            <Pressable
              accessibilityRole="link"
              hitSlop={8}
              onPress={() =>
                void Linking.openURL(SOURCE_URL).catch(() => undefined)
              }
              style={{
                minHeight: 44,
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
              }}
            >
              <Copy size={12} muted localize={false}>
                CME FedWatch
              </Copy>
              <SymbolView
                name={{
                  ios: "arrow.up.right",
                  android: "north_east",
                  web: "north_east",
                }}
                size={10}
                tintColor={t.secondary}
              />
            </Pressable>
            {data?.as_of ? (
              <Copy size={12} muted>
                {`来源时间：${new Intl.DateTimeFormat(intl, {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: "America/Chicago",
                }).format(new Date(data.as_of))} CT`}
              </Copy>
            ) : null}
          </View>
        </View>
      )}
    </Glass>
  );
}
