import {
  useRef,
  useState,
  type ComponentRef,
  type PropsWithChildren,
  type ReactNode,
} from "react";
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SymbolView } from "expo-symbols";
import { CardsSkeleton } from "../components/Skeletons";
import { useAuth } from "../state/Auth";
import { apiRequest } from "../lib/http";
import { useResource } from "../lib/useResource";
import {
  Button,
  Copy,
  Glass,
  GlassIconButton,
  Page,
  phone,
} from "../components/UI";
import { useDesktop } from "../lib/layout";
import { StockBadge } from "../components/StockBadge";
import { AuthGate, Filters, ResourceState } from "../components/Content";
import {
  EVENT_CATEGORIES,
  calendarDays,
  eventOrder,
  eventTime,
  type MarketEvent,
} from "../lib/marketEvents";
import { usePreferences } from "../state/Preferences";
import { useTheme } from "../lib/theme";
import { safeExternal } from "../lib/links";
import { useText } from "../lib/i18n";
import { BackHeader } from "../components/BackHeader";

type CalendarData = {
  events: MarketEvent[];
  timezone: string;
  today: string;
  start_date: string;
  end_date_exclusive: string;
};

const skeleton = (
  <CardsSkeleton
    lines={[
      { size: 14, width: "40%" },
      { size: 14, lines: 2, width: "80%" },
      { size: 12, width: "50%" },
    ]}
  />
);

/** The Web's board: seven day columns in a 168rem grid with 16px gaps. */
const DAY_WIDTH = 370;
const DAY_GAP = 16;

export default function Calendar({
  lead,
}: {
  /** Wide windows: the Markets tabs, which share their row with this page's controls. */
  lead?: ReactNode;
}) {
  const auth = useAuth();
  return (
    <>
      {!(auth.ready && auth.session) && lead}
      <AuthGate title="市场日历" skeleton={skeleton}>
        <Events lead={lead} />
      </AuthGate>
    </>
  );
}

function dayLabel(day: string, english: boolean) {
  return new Intl.DateTimeFormat(english ? "en-US" : "zh-CN", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    weekday: "short",
  }).format(new Date(`${day}T12:00:00Z`));
}

function Events({ lead }: { lead?: ReactNode }) {
  const desktop = useDesktop();
  const [view, setView] = useState("calendar");
  const user = useAuth().session!.user.id;
  const t = useTheme();
  const english = usePreferences().locale === "en";
  const [week, setWeek] = useState("1");
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const r = useResource(`events:${user}`, (signal) =>
    apiRequest<CalendarData>("/market/events", {
      signal,
      authenticated: true,
      expectedUser: user,
    }),
  );
  const data = r.data;
  const days = data ? calendarDays(data.start_date, Number(week) * 7) : [];
  const weekEvents = data
    ? data.events.filter((event) => days.includes(event.event_date))
    : [];
  const itemsOn = (day: string) =>
    weekEvents
      .filter((event) => event.event_date === day)
      .sort(
        (a, b) => eventOrder(a) - eventOrder(b) || a.id.localeCompare(b.id),
      );
  const activeDay =
    data && pickedDay && days.includes(pickedDay)
      ? pickedDay
      : data && days.includes(data.today)
        ? data.today
        : (weekEvents.map((event) => event.event_date).sort()[0] ?? days[0]);
  if (desktop)
    return (
      <Page
        floatingHeader={lead ? undefined : <BackHeader />}
        title="市场日历"
        onRefresh={r.refresh}
        refreshing={r.loading}
      >
        <View style={[styles.row, { flexWrap: "wrap", gap: 12 }]}>
          {lead}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              marginLeft: "auto",
            }}
          >
            <Filters
              values={[
                ["calendar", "日历"],
                ["list", "列表"],
              ]}
              value={view}
              onChange={setView}
            />
            <Button
              label="刷新日历"
              onPress={r.refresh}
              disabled={r.loading}
              icon={
                <SymbolView
                  name={{
                    ios: "arrow.clockwise",
                    android: "refresh",
                    web: "refresh",
                  }}
                  size={14}
                  tintColor={t.text}
                />
              }
            >
              刷新
            </Button>
          </View>
        </View>
        <ResourceState resource={r} skeleton={skeleton} />
        {data && (
          <Board
            // A new week starts at its first day, as on the Web.
            key={`${week}:${view}`}
            calendar={view === "calendar"}
            week={week}
            onWeek={setWeek}
            summary={`${days[0]} ~ ${days[6]} · ${weekEvents.length} 个事件`}
            empty={!weekEvents.length}
          >
            {days.map((day) => {
              const items = itemsOn(day);
              if (view === "list" && !items.length) return null;
              const card = (
                <DayCard
                  key={day}
                  day={day}
                  items={items}
                  today={data.today}
                  english={english}
                  fill={view === "calendar"}
                  collapsible={view === "calendar"}
                />
              );
              return view === "calendar" ? (
                <View key={day} style={{ width: DAY_WIDTH }}>
                  {card}
                </View>
              ) : (
                card
              );
            })}
          </Board>
        )}
      </Page>
    );
  return (
    <Page
      floatingHeader={<BackHeader />}
      title="市场日历"
      onRefresh={r.refresh}
      refreshing={r.loading}
    >
      <ResourceState resource={r} skeleton={skeleton} />
      {data && (
        <>
          <View style={styles.row}>
            <Filters
              size="sm"
              values={[
                ["0", "上周"],
                ["1", "本周"],
                ["2", "下周"],
              ]}
              value={week}
              onChange={setWeek}
            />
            <RefreshButton onPress={r.refresh} disabled={r.loading} />
          </View>
          <Copy size={12} muted localize={false}>
            {`${days[0]} ~ ${days[6]} · ${weekEvents.length} 个事件`}
          </Copy>
          <View
            accessibilityRole="radiogroup"
            style={{ flexDirection: "row", gap: phone(4) }}
          >
            {days.map((day) => {
              const date = new Date(`${day}T12:00:00Z`);
              const selected = day === activeDay;
              const hasEvents = weekEvents.some(
                (event) => event.event_date === day,
              );
              return (
                <Pressable
                  key={day}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setPickedDay(day)}
                  style={{
                    flex: 1,
                    minHeight: phone(56),
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 2,
                    borderRadius: phone(16),
                    backgroundColor: selected ? t.thumb : "transparent",
                  }}
                >
                  <Copy
                    size={12}
                    color={selected ? t.onThumb : t.secondary}
                    localize={false}
                  >
                    {new Intl.DateTimeFormat(english ? "en-US" : "zh-CN", {
                      timeZone: "UTC",
                      weekday: "short",
                    }).format(date)}
                  </Copy>
                  <Copy
                    size={14}
                    bold
                    color={
                      selected
                        ? t.onThumb
                        : day === data.today
                          ? t.accent
                          : t.text
                    }
                    localize={false}
                  >
                    {date.getUTCDate()}
                  </Copy>
                  <View
                    style={{
                      width: phone(4),
                      height: phone(4),
                      borderRadius: 2,
                      backgroundColor: hasEvents
                        ? selected
                          ? t.onThumb
                          : t.text
                        : "transparent",
                    }}
                  />
                </Pressable>
              );
            })}
          </View>
          <DayCard
            day={activeDay}
            items={itemsOn(activeDay)}
            today={data.today}
            english={english}
          />
        </>
      )}
    </Page>
  );
}

/**
 * The Web's calendar card on wide windows: the week tabs, a note and the day arrows over
 * either the seven day columns, scrolled sideways, or the days listed down the page.
 */
function Board({
  calendar,
  week,
  onWeek,
  summary,
  empty,
  children,
}: PropsWithChildren<{
  calendar: boolean;
  week: string;
  onWeek: (week: string) => void;
  summary: string;
  empty: boolean;
}>) {
  const t = useTheme();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [offset, setOffset] = useState(0);
  const [viewport, setViewport] = useState(0);
  const [notes, setNotes] = useState(false);
  const end = Math.max(0, DAY_WIDTH * 7 + DAY_GAP * 6 - viewport);
  const move = (direction: -1 | 1) =>
    scroll.current?.scrollTo({
      x: Math.min(end, Math.max(0, offset + direction * (DAY_WIDTH + DAY_GAP))),
      animated: true,
    });
  return (
    <Glass clear style={{ padding: 16, gap: 12 }}>
      <View style={styles.row}>
        <Filters
          values={[
            ["0", "上周"],
            ["1", "本周"],
            ["2", "下周"],
          ]}
          value={week}
          onChange={onWeek}
        />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <GlassIconButton
            bare
            icon="info.circle"
            label="日历说明"
            tint={t.secondary}
            selected={notes}
            onPress={() => setNotes((value) => !value)}
          />
          {calendar && (
            <>
              <GlassIconButton
                icon="chevron.left"
                label="向左滚动一天"
                disabled={offset <= 1}
                onPress={() => move(-1)}
              />
              <GlassIconButton
                icon="chevron.right"
                label="向右滚动一天"
                disabled={!viewport || offset >= end - 1}
                onPress={() => move(1)}
              />
            </>
          )}
        </View>
      </View>
      {notes && (
        <View
          style={{
            gap: 4,
            padding: 12,
            borderRadius: 16,
            backgroundColor: t.wash,
          }}
        >
          <Copy size={12}>{summary}</Copy>
          {calendar && (
            <Copy size={12} muted>
              左右滑动查看全部日期
            </Copy>
          )}
        </View>
      )}
      {calendar ? (
        <ScrollView
          ref={scroll}
          horizontal
          scrollEventThrottle={32}
          onLayout={(event) => setViewport(event.nativeEvent.layout.width)}
          onScroll={(event) => setOffset(event.nativeEvent.contentOffset.x)}
          contentContainerStyle={{ gap: DAY_GAP, paddingBottom: 8 }}
        >
          {children}
        </ScrollView>
      ) : empty ? (
        <View style={{ padding: 8 }}>
          <Copy size={14} muted>
            该周暂无已发布的重点事件，管理员更新后会显示在这里。
          </Copy>
        </View>
      ) : (
        <View style={{ gap: 16 }}>{children}</View>
      )}
    </Glass>
  );
}

function DayCard({
  day,
  items,
  today,
  english,
  fill = false,
  collapsible = true,
}: {
  day: string;
  items: MarketEvent[];
  today: string;
  english: boolean;
  /** Stretch to the tallest day of the board. */
  fill?: boolean;
  /** Long summaries fold after four lines; the Web's list view shows them whole. */
  collapsible?: boolean;
}) {
  const t = useTheme();
  const desktop = useDesktop();
  const isToday = day === today;
  return (
    <Glass
      clear={desktop}
      style={{
        padding: desktop && !fill ? 20 : 16,
        gap: 12,
        flexGrow: fill ? 1 : 0,
        borderWidth: 1,
        borderColor: isToday ? t.accent : t.border,
      }}
    >
      <View style={styles.row}>
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: 8,
            flexShrink: 1,
          }}
        >
          <Copy size={14} bold localize={false}>
            {dayLabel(day, english)}
          </Copy>
          {isToday && (
            <Copy size={14} bold color={t.accent}>
              今天
            </Copy>
          )}
        </View>
        {items.length > 0 && (
          <View
            style={{
              borderRadius: 999,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: t.border,
              backgroundColor: t.surface,
              paddingHorizontal: phone(8),
              paddingVertical: phone(2),
            }}
          >
            <Copy size={11} muted localize={false}>
              {items.length}
            </Copy>
          </View>
        )}
      </View>
      {!items.length ? (
        <View style={{ alignItems: "center", paddingVertical: phone(24) }}>
          <Copy size={14} muted>
            暂无重点事件
          </Copy>
        </View>
      ) : (
        <View>
          {items.map((event, index) => (
            <EventItem
              key={event.id}
              event={event}
              english={english}
              first={index === 0}
              collapsible={collapsible}
            />
          ))}
        </View>
      )}
    </Glass>
  );
}

function EventItem({
  event,
  english,
  first,
  collapsible,
}: {
  event: MarketEvent;
  english: boolean;
  first: boolean;
  collapsible: boolean;
}) {
  const t = useTheme();
  const desktop = useDesktop();
  const [hover, setHover] = useState(false);
  const [open, setOpen] = useState(false);
  const title = english ? event.title_en || event.title : event.title;
  const summary = english ? event.summary_en || event.summary : event.summary;
  const clamp = collapsible && summary.length > 160;
  return (
    <Pressable
      // Only for the hover wash: the links and badges inside are the controls.
      accessible={false}
      focusable={false}
      onHoverIn={desktop ? () => setHover(true) : undefined}
      onHoverOut={desktop ? () => setHover(false) : undefined}
      style={{
        paddingVertical: phone(12),
        borderTopWidth: first ? 0 : StyleSheet.hairlineWidth,
        borderTopColor: t.border,
        // The Web's hover wash reaches 8px past the text on each side.
        marginHorizontal: desktop ? -8 : 0,
        paddingHorizontal: desktop ? 8 : 0,
        borderRadius: desktop ? 16 : 0,
        backgroundColor: hover ? t.field : "transparent",
      }}
    >
      <View style={{ gap: phone(8) }}>
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Copy size={12} bold localize={false}>
            {`${eventTime(event, english)} ET`}
          </Copy>
          <Copy size={12} muted>
            {EVENT_CATEGORIES[event.category][english ? 0 : 1]}
          </Copy>
          {event.importance === "high" && (
            <View
              style={{
                borderRadius: 999,
                backgroundColor: t.wash,
                paddingHorizontal: phone(8),
                paddingVertical: phone(2),
              }}
            >
              <Copy size={12}>重大</Copy>
            </View>
          )}
          {event.is_hot && (
            <View
              style={{
                borderRadius: 999,
                backgroundColor: `${t.negative}1A`,
                paddingHorizontal: phone(8),
                paddingVertical: phone(2),
              }}
            >
              <Copy size={12} color={t.negative}>
                热门
              </Copy>
            </View>
          )}
        </View>
        {event.tickers.length > 0 && (
          <View
            style={{ flexDirection: "row", flexWrap: "wrap", gap: phone(6) }}
          >
            {event.tickers.map((ticker) => (
              <StockBadge key={ticker} symbol={ticker} />
            ))}
          </View>
        )}
        <Copy size={15} bold selectable localize={false}>
          {title}
        </Copy>
        {!!summary && (
          <View style={{ gap: phone(4) }}>
            <Copy
              size={14}
              lineHeight={24}
              muted
              selectable
              localize={false}
              lines={clamp && !open ? 4 : undefined}
            >
              {summary}
            </Copy>
            {clamp && (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                onPress={() => setOpen((value) => !value)}
                style={{ alignSelf: "flex-start", paddingVertical: phone(4) }}
              >
                <Copy size={12} muted role="link">
                  {open ? "收起详情" : "事件详情"}
                </Copy>
              </Pressable>
            )}
          </View>
        )}
        {!!event.source_url && (
          <EventSource
            url={event.source_url}
            name={event.source_name || "查看来源"}
          />
        )}
      </View>
    </Pressable>
  );
}

/** The Web's event source line: a small underlined link with ↗. */
function EventSource({ url, name }: { url: string; name: string }) {
  const t = useTheme();
  const text = useText();
  const safe = safeExternal(url);
  if (!safe) return null;
  return (
    <Pressable
      accessibilityRole="link"
      hitSlop={8}
      onPress={() => void Linking.openURL(safe).catch(() => undefined)}
      style={({ pressed }) => ({
        alignSelf: "flex-start",
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Text
        style={{
          color: t.text,
          fontSize: 11,
          lineHeight: 16,
          textDecorationLine: "underline",
        }}
      >
        {`${text(name)} ↗`}
      </Text>
    </Pressable>
  );
}

/** The Web's MarketRefreshButton: a bordered circle beside the week tabs. */
function RefreshButton({
  onPress,
  disabled,
}: {
  onPress: () => void;
  disabled: boolean;
}) {
  const t = useTheme();
  const size = phone(40);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="刷新日历"
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={Math.max(0, (44 - size) / 2)}
      onPress={onPress}
      style={({ pressed }) => ({
        opacity: disabled ? 0.45 : pressed ? 0.65 : 1,
      })}
    >
      <Glass
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <SymbolView
          name={{ ios: "arrow.clockwise", android: "refresh", web: "refresh" }}
          size={phone(16)}
          tintColor={t.text}
        />
      </Glass>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
});
