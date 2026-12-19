// The Web's 动态 page (components/person-updates/*): a rail of people with the count of new
// updates since yesterday, the update count with the active topic, a filter sheet (person,
// topic), then the timeline. Differences: the publication time zones open in place under the
// time instead of a popover, the filters live in the shared native OptionSheet, the timeline
// renders 30 rows at a time (显示更多) instead of all of them at once, and the share button is
// left out until content sharing is ported (MIGRATION item 10).
import { useLocalSearchParams } from "expo-router";
import { PersonAvatar } from "../../components/PersonAvatar";
import { useState } from "react";
import { Image, Linking, Pressable, ScrollView, View } from "react-native";
import { SymbolView } from "expo-symbols";
import {
  Button,
  Copy,
  Failure,
  Glass,
  GlassIconButton,
  LoadingStatus,
  Page,
  Skeleton,
  phone,
} from "../../components/UI";
import { OptionGroup, OptionSheet } from "../../components/OptionSheet";
import { ShareButton } from "../../components/ContentShare";
import { StockBadge } from "../../components/StockBadge";
import { useText } from "../../lib/i18n";
import { safeExternal } from "../../lib/links";
import {
  FED_GROUP,
  PERSON_UPDATE_ZONES,
  isFedOfficial,
  matchesPersonFilter,
  personAvatar,
  personUpdatePeople,
  personUpdateRail,
  personUpdateTime,
  readPersonUpdates,
  type PersonUpdate,
  type PersonUpdatePerson,
} from "../../lib/personUpdates";
import { normalizeSymbol } from "../../lib/stockMentions";
import { useTheme } from "../../lib/theme";
import { useResource } from "../../lib/useResource";
import { usePreferences } from "../../state/Preferences";

/** The Web's PersonUpdatesPeopleRail: everyone, then each person, with new-update badges. */
function PeopleRail({
  people,
  selected,
  onSelect,
}: {
  people: PersonUpdatePerson[];
  selected: string;
  onSelect: (name: string) => void;
}) {
  const t = useTheme();
  const text = useText();
  const items = [
    {
      name: "",
      label: "全部人物",
      avatar: null,
      fedOfficial: false,
      newCount: 0,
    },
    ...personUpdateRail(people),
  ];
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityLabel={text("人物")}
      contentContainerStyle={{ gap: 14, paddingVertical: 2 }}
    >
      {items.map((person) => {
        const active = person.name === selected;
        const label =
          person.name === FED_GROUP
            ? text("美联储官员")
            : person.name
              ? person.label
              : text("全部人物");
        return (
          <Pressable
            key={person.name || "all"}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={label}
            accessibilityHint={
              person.newCount
                ? text(`昨日至今 ${person.newCount} 条新动态`)
                : undefined
            }
            onPress={() => onSelect(person.name)}
            style={({ pressed }) => ({
              width: 64,
              alignItems: "center",
              gap: 6,
              opacity: pressed ? 0.65 : 1,
            })}
          >
            <View
              style={{
                padding: 2,
                borderRadius: 999,
                borderWidth: 2,
                borderColor: active ? t.accent : "transparent",
              }}
            >
              {person.name ? (
                <PersonAvatar
                  label={person.label}
                  src={person.avatar}
                  fedOfficial={person.fedOfficial}
                  size={44}
                />
              ) : (
                <View
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 22,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: t.tint,
                  }}
                >
                  <SymbolView
                    name={{ ios: "person.2", android: "group", web: "group" }}
                    size={20}
                    tintColor={t.text}
                  />
                </View>
              )}
              {person.newCount ? (
                <View
                  style={{
                    position: "absolute",
                    top: -2,
                    right: -4,
                    minWidth: 18,
                    height: 18,
                    paddingHorizontal: 4,
                    borderRadius: 9,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: t.brand,
                  }}
                >
                  <Copy size={11} bold color={t.onBrand} localize={false}>
                    {String(person.newCount)}
                  </Copy>
                </View>
              ) : null}
            </View>
            <Copy
              size={11}
              lines={1}
              bold={active}
              muted={!active}
              localize={false}
            >
              {label}
            </Copy>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function sourceHost(href: string) {
  try {
    return new URL(href).hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
}

/** The Web's UpdateTime: name and PT time; tapping shows PT, ET and Beijing time. */
function UpdateTime({
  person,
  publishedAt,
}: {
  person: string;
  publishedAt: string;
}) {
  const t = useTheme();
  const text = useText();
  const { locale } = usePreferences();
  const intl = locale === "en" ? "en-US" : "zh-CN";
  const [open, setOpen] = useState(false);
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityHint={text("发布时间与时区")}
        onPress={() => setOpen((value) => !value)}
        style={{ minHeight: 40, justifyContent: "center" }}
      >
        <Copy size={14} bold lines={1} localize={false}>
          {person}
        </Copy>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Copy size={12} muted localize={false}>
            {`${personUpdateTime(publishedAt, intl, PERSON_UPDATE_ZONES[0][0])} PT`}
          </Copy>
          <SymbolView
            name={{
              ios: open ? "chevron.up" : "chevron.down",
              android: open ? "expand_less" : "expand_more",
              web: open ? "expand_less" : "expand_more",
            }}
            size={9}
            tintColor={t.secondary}
          />
        </View>
      </Pressable>
      {open ? (
        <View
          style={{
            marginTop: 4,
            padding: 10,
            gap: 4,
            borderRadius: 10,
            backgroundColor: t.tint,
          }}
        >
          {PERSON_UPDATE_ZONES.map(([zone, en, zh]) => (
            <View
              key={zone}
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <Copy size={12} muted localize={false}>
                {locale === "en" ? en : zh}
              </Copy>
              <Copy size={12} localize={false}>
                {personUpdateTime(publishedAt, intl, zone)}
              </Copy>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function UpdateImage({ src, alt }: { src: string; alt: string }) {
  const [ratio, setRatio] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const safe = safeExternal(src);
  if (!safe || failed) return null;
  return (
    <Image
      source={{ uri: safe }}
      accessibilityLabel={alt}
      resizeMode="contain"
      onLoad={(event) => {
        const { width, height } = event.nativeEvent.source;
        if (width && height) setRatio(width / height);
      }}
      onError={() => setFailed(true)}
      style={{
        width: "100%",
        maxHeight: phone(256),
        aspectRatio: ratio ?? 16 / 9,
        borderRadius: 16,
      }}
    />
  );
}

/**
 * The Web's UpdateSummary: four lines, with the toggle only when text is cut off. React Native
 * does not report truncation, so an invisible full copy is measured against the visible one.
 */
function UpdateSummary({ summary }: { summary: string }) {
  const [open, setOpen] = useState(false);
  const [visible, setVisible] = useState(0);
  const [full, setFull] = useState(0);
  const cut = visible > 0 && full > visible + 1;
  return (
    <View>
      <View
        onLayout={(event) => {
          if (!open) setVisible(event.nativeEvent.layout.height);
        }}
      >
        <Copy size={14} muted lines={open ? undefined : 4} localize={false}>
          {summary}
        </Copy>
      </View>
      {open ? null : (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          pointerEvents="none"
          onLayout={(event) => setFull(event.nativeEvent.layout.height)}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            opacity: 0,
          }}
        >
          <Copy size={14} muted localize={false}>
            {summary}
          </Copy>
        </View>
      )}
      {open || cut ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen((value) => !value)}
          style={({ pressed }) => ({
            minHeight: 44,
            marginBottom: -phone(8),
            alignSelf: "flex-start",
            justifyContent: "center",
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Copy size={12} bold muted>
            {open ? "收起全文" : "展开全文"}
          </Copy>
        </Pressable>
      ) : null}
    </View>
  );
}

const BATCH = 30;

const IMPACT = { high: "高影响", medium: "中等影响", low: "低影响" } as const;

function UpdateRow({ item, last }: { item: PersonUpdate; last: boolean }) {
  const t = useTheme();
  const text = useText();
  const { locale } = usePreferences();
  const url = safeExternal(item.source_url);
  const host = sourceHost(item.source_url);
  const tickers = [...new Set(item.tickers.map(normalizeSymbol))];
  const tags = [...new Set(item.tags)];
  return (
    <View
      style={{
        paddingVertical: phone(20),
        gap: phone(12),
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: t.border,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
        <View style={{ paddingTop: 2 }}>
          <PersonAvatar
            label={item.person_cn}
            src={personAvatar(item)}
            fedOfficial={isFedOfficial(item)}
            size={36}
          />
        </View>
        <UpdateTime
          person={locale === "en" ? item.person : item.person_cn}
          publishedAt={item.published_at}
        />
        <View
          style={{
            marginTop: 8,
            paddingHorizontal: 8,
            paddingVertical: 1,
            borderRadius: 999,
            borderWidth: item.impact === "high" ? 0 : 1,
            borderColor: t.border,
            backgroundColor:
              item.impact === "high" ? `${t.warning}22` : "transparent",
          }}
        >
          <Copy
            size={11}
            bold={item.impact === "high"}
            color={item.impact === "high" ? t.warning : t.secondary}
          >
            {IMPACT[item.impact]}
          </Copy>
        </View>
        <View style={{ marginTop: 2 }}>
          <ShareButton target={{ kind: "person_update", sourceId: item.id }} />
        </View>
      </View>
      <View style={{ gap: phone(6) }}>
        <Copy size={16} bold localize={false}>
          {item.title}
        </Copy>
        <UpdateSummary key={item.summary} summary={item.summary} />
      </View>
      {item.image_url && item.image_alt ? (
        <UpdateImage
          key={item.image_url}
          src={item.image_url}
          alt={item.image_alt}
        />
      ) : null}
      <View>
        {tickers.length ? (
          <View
            accessibilityLabel={text("相关股票")}
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: 6,
              marginBottom: phone(12),
            }}
          >
            {tickers.map((ticker) => (
              <StockBadge key={ticker} symbol={ticker} />
            ))}
          </View>
        ) : null}
        {tags.length ? (
          <View
            accessibilityLabel={text("相关主题")}
            style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}
          >
            {tags.map((tag) => (
              <View
                key={tag}
                style={{
                  maxWidth: "100%",
                  paddingHorizontal: 8,
                  paddingVertical: 1,
                  borderRadius: 999,
                  backgroundColor: t.tint,
                }}
              >
                <Copy size={11} color={t.secondaryOnTint} localize={false}>
                  {tag}
                </Copy>
              </View>
            ))}
          </View>
        ) : null}
        {url ? (
          <Pressable
            accessibilityRole="link"
            onPress={() => void Linking.openURL(url).catch(() => {})}
            style={({ pressed }) => ({
              minHeight: 44,
              alignSelf: "flex-start",
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Copy size={12} bold>
              查看原文
            </Copy>
            {host ? (
              <Copy size={12} muted localize={false}>
                {host}
              </Copy>
            ) : null}
            <SymbolView
              name={{
                ios: "arrow.up.right",
                android: "open_in_new",
                web: "open_in_new",
              }}
              size={11}
              tintColor={t.text}
            />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** Mirrors the loaded page: avatar rail, count + filter row, then timeline rows. */
function UpdatesLoading() {
  return (
    <LoadingStatus label="正在加载动态">
      <View style={{ flexDirection: "row", gap: 14 }}>
        {[0, 1, 2, 3, 4].map((index) => (
          <View key={index} style={{ width: 64, alignItems: "center", gap: 6 }}>
            <Skeleton width={48} height={48} radius={24} />
            <Skeleton width={40} height={10} />
          </View>
        ))}
      </View>
      <Skeleton width={64} height={14} />
      <Glass style={{ padding: 16, gap: 20 }}>
        {[0, 1, 2].map((index) => (
          <View key={index} style={{ gap: 8 }}>
            <View
              style={{ flexDirection: "row", gap: 10, alignItems: "center" }}
            >
              <Skeleton width={36} height={36} radius={18} />
              <View style={{ gap: 6 }}>
                <Skeleton width={96} height={14} />
                <Skeleton width={80} height={10} />
              </View>
            </View>
            <Skeleton width="70%" height={16} />
            {[0, 1, 2, 3].map((line) => (
              <Skeleton key={line} height={13} />
            ))}
            <Skeleton width={48} height={11} />
          </View>
        ))}
      </Glass>
    </LoadingStatus>
  );
}

export default function PersonUpdatesScreen() {
  const { person } = useLocalSearchParams<{ person?: string }>();
  const initial = typeof person === "string" ? person : "";
  return <Timeline key={initial} initial={initial} />;
}
function Timeline({ initial }: { initial: string }) {
  const t = useTheme();
  const text = useText();
  const [revision, setRevision] = useState(0);
  // "New since yesterday" is measured from when the page loaded or was last refreshed;
  // reading the clock during render would make it impure.
  const [now, setNow] = useState(() => Date.now());
  const [person, setPerson] = useState(initial);
  const [tag, setTag] = useState("");
  const [sheet, setSheet] = useState(false);
  const [shown, setShown] = useState(BATCH);
  const resource = useResource(
    `person-updates:${revision}`,
    readPersonUpdates,
    20_000,
    { cache: true },
  );
  const items = resource.data;
  const clear = () => {
    setPerson("");
    setTag("");
    setShown(BATCH);
  };
  const choosePerson = (value: string) => {
    setPerson(value);
    setShown(BATCH);
  };
  const chooseTag = (value: string) => {
    setTag(value);
    setShown(BATCH);
  };

  let body: React.ReactNode;
  if (resource.error && !items)
    body = <Failure message="暂时无法加载动态。" retry={resource.refresh} />;
  else if (!items) body = <UpdatesLoading />;
  else if (!items.length)
    body = (
      <Copy size={14} muted>
        暂无动态。
      </Copy>
    );
  else {
    const people = personUpdatePeople(items, now);
    const tags = Array.from(new Set(items.flatMap((item) => item.tags))).sort(
      (a, b) => a.localeCompare(b),
    );
    const filtered = items.filter(
      (item) =>
        matchesPersonFilter(item, person) && (!tag || item.tags.includes(tag)),
    );
    const personOptions: [string, string][] = [
      ["", text("全部人物")],
      ...(people.some((entry) => entry.fedOfficial)
        ? [[FED_GROUP, text("美联储官员")] as [string, string]]
        : []),
      ...people.map((entry) => [entry.name, entry.label] as [string, string]),
    ];
    const topicOptions: [string, string][] = [
      ["", text("全部主题")],
      ...tags.map((value) => [value, value] as [string, string]),
    ];
    body = (
      <>
        <PeopleRail people={people} selected={person} onSelect={choosePerson} />
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 10,
              flexShrink: 1,
            }}
          >
            <Copy size={12} muted>{`${filtered.length} 条动态`}</Copy>
            {tag ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={text(`移除主题 ${tag}`)}
                onPress={() => chooseTag("")}
                hitSlop={6}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  minHeight: phone(36),
                  paddingHorizontal: 12,
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: t.border,
                  opacity: pressed ? 0.65 : 1,
                })}
              >
                <Copy size={13} localize={false}>
                  {tag}
                </Copy>
                <SymbolView
                  name={{ ios: "xmark", android: "close", web: "close" }}
                  size={10}
                  tintColor={t.secondary}
                />
              </Pressable>
            ) : null}
          </View>
          <GlassIconButton
            icon={{
              ios: "line.3.horizontal.decrease",
              android: "filter_list",
              web: "filter_list",
            }}
            label="筛选"
            badge={!!(person || tag)}
            onPress={() => setSheet(true)}
          />
        </View>
        {filtered.length ? (
          <Glass style={{ paddingHorizontal: 16 }}>
            {filtered.slice(0, shown).map((item, index) => (
              <UpdateRow
                key={item.id}
                item={item}
                last={index === Math.min(shown, filtered.length) - 1}
              />
            ))}
          </Glass>
        ) : null}
        {filtered.length > shown ? (
          <Button onPress={() => setShown((value) => value + BATCH)}>
            显示更多
          </Button>
        ) : null}
        {filtered.length ? null : (
          <View style={{ gap: 12, alignItems: "flex-start" }}>
            <Copy size={14} muted>
              没有符合筛选条件的动态。
            </Copy>
            <Button onPress={clear}>清除筛选</Button>
          </View>
        )}
        <OptionSheet
          title="筛选动态"
          visible={sheet}
          onClose={() => setSheet(false)}
          onReset={person || tag ? clear : undefined}
        >
          <OptionGroup
            label="人物"
            options={personOptions}
            value={person}
            onChange={choosePerson}
            localize={false}
          />
          <OptionGroup
            label="主题"
            options={topicOptions}
            value={tag}
            onChange={chooseTag}
            localize={false}
          />
        </OptionSheet>
      </>
    );
  }

  return (
    <Page
      title="动态"
      onRefresh={() => {
        setNow(Date.now());
        setRevision((value) => value + 1);
      }}
      refreshing={resource.loading && !!items}
    >
      {body}
    </Page>
  );
}
