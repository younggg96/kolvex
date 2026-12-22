import { router, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { View } from "react-native";
import { BriefArticle } from "../../components/BriefArticle";
import { BriefCreatorViews } from "../../components/BriefCreatorViews";
import { useNow } from "../../lib/useNow";
import { BriefCalendar, BriefIconButton } from "../../components/BriefCalendar";
import { ShareButton } from "../../components/ContentShare";
import { AuthGate, Filters, ResourceState } from "../../components/Content";
import { ArticleSkeleton, ChartSkeleton } from "../../components/Skeletons";
import { Button, Copy, Glass, Page, phone } from "../../components/UI";
import {
  briefReadingDate,
  editionNames,
  isWeekendBriefDate,
  shiftBriefDate,
  utcBriefDate,
} from "../../lib/briefDates";
import { brief } from "../../lib/contentApi";
import { BRIEF_TYPES, isBriefType } from "../../lib/contentTypes";
import { useText } from "../../lib/i18n";
import { useDesktop } from "../../lib/layout";
import { useTheme } from "../../lib/theme";
import { useResource } from "../../lib/useResource";
import { useAuth } from "../../state/Auth";
import { usePreferences } from "../../state/Preferences";

const editions = BRIEF_TYPES.map((type) => [type, editionNames[type]] as const);
const skeleton = (
  <>
    <ChartSkeleton height={phone(210)} />
    <ArticleSkeleton />
  </>
);

export default function Briefs() {
  return (
    <AuthGate skeleton={skeleton} title="日报">
      <Library />
    </AuthGate>
  );
}

function Library() {
  const user = useAuth().session!.user.id;
  const { locale } = usePreferences();
  const t = useTheme();
  const text = useText();
  const params = useLocalSearchParams<{ date?: string; type?: string }>();
  const { date, type, today, id } = briefReadingDate(
    params,
    new Date(useNow()),
  );
  const [calendarOpen, setCalendarOpen] = useState(false);
  const weekend = isWeekendBriefDate(date);
  const desktop = useDesktop();
  const resource = useResource(`brief-edition:${user}:${id}`, (signal) =>
    brief(id, user, signal),
  );
  const label = new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(utcBriefDate(date));

  function selectDate(value: string) {
    router.setParams({ date: value, type });
    setCalendarOpen(false);
  }

  const dateBar = (
    <DateBar desktop={desktop}>
      <Button
        label={`选择简报日期：${label}`}
        icon={
          <SymbolView
            name={{
              ios: "calendar",
              android: "calendar_today",
              web: "calendar_today",
            }}
            size={phone(16)}
            tintColor={t.text}
          />
        }
        trailingIcon={
          <SymbolView
            name={{
              ios: "chevron.down",
              android: "expand_more",
              web: "expand_more",
            }}
            size={phone(12)}
            tintColor={t.text}
          />
        }
        onPress={() => setCalendarOpen(true)}
      >
        {label}
      </Button>
      <View style={{ flexDirection: "row", gap: phone(8) }}>
        <BriefIconButton
          label="前一天"
          icon={{
            ios: "chevron.left",
            android: "chevron_left",
            web: "chevron_left",
          }}
          onPress={() => selectDate(shiftBriefDate(date, -1))}
        />
        <BriefIconButton
          label="后一天"
          icon={{
            ios: "chevron.right",
            android: "chevron_right",
            web: "chevron_right",
          }}
          onPress={() => selectDate(shiftBriefDate(date, 1))}
        />
      </View>
    </DateBar>
  );

  return (
    <Page
      title="日报"
      hideTitle
      // The Web drops the glass track on desktop: the date row sits in the page.
      floatingHeader={desktop ? undefined : <View>{dateBar}</View>}
    >
      {desktop && dateBar}
      <View
        style={{
          marginHorizontal: 2,
          marginTop: desktop ? 0 : -phone(12),
          gap: desktop ? 24 : 16,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: phone(8),
          }}
        >
          {weekend ? (
            <View style={{ flex: 1, paddingVertical: phone(8), gap: phone(4) }}>
              <Copy size={18} bold>
                周末简报
              </Copy>
              <Copy size={12} muted>
                周末每天一篇，不分盘前、盘中或盘后
              </Copy>
            </View>
          ) : (
            <View style={{ flex: 1, minWidth: 0 }}>
              <Filters
                size="sm"
                values={editions}
                value={type}
                onChange={(value) => {
                  if (isBriefType(value))
                    router.setParams({ date, type: value });
                }}
              />
            </View>
          )}
          {!!resource.data && (
            <ShareButton
              target={{
                kind: "brief",
                sourceId: resource.data.payload.brief.id,
              }}
            />
          )}
          {desktop ? (
            <Button
              size="sm"
              onPress={resource.refresh}
              disabled={resource.loading}
              icon={
                <SymbolView
                  name={{
                    ios: "arrow.clockwise",
                    android: "refresh",
                    web: "refresh",
                  }}
                  size={13}
                  tintColor={t.text}
                />
              }
            >
              刷新
            </Button>
          ) : (
            <BriefIconButton
              label="刷新"
              icon={{
                ios: "arrow.clockwise",
                android: "refresh",
                web: "refresh",
              }}
              size={phone(44)}
              onPress={resource.refresh}
              disabled={resource.loading}
              glass={false}
            />
          )}
        </View>
        <ResourceState skeleton={skeleton} resource={resource} />
        {resource.data === null && !resource.loading && !resource.error && (
          <View style={{ alignItems: "center", paddingVertical: phone(48) }}>
            <Copy
              size={20}
              bold
            >{`这一天的${text(weekend ? "周末简报" : editionNames[type])}尚未发布`}</Copy>
          </View>
        )}
        {!!resource.data && (
          <BriefArticle
            key={id}
            document={resource.data.payload}
            afterSections={
              <BriefCreatorViews brief={resource.data.payload.brief} />
            }
          />
        )}
      </View>
      {calendarOpen && (
        <BriefCalendar
          user={user}
          value={date}
          today={today}
          onClose={() => setCalendarOpen(false)}
          onChange={selectDate}
        />
      )}
    </Page>
  );
}

/** Phones float the date row in a glass track; desktop sets it straight in the page. */
function DateBar({
  desktop,
  children,
}: {
  desktop: boolean;
  children: React.ReactNode;
}) {
  const row = {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  } as const;
  if (desktop) return <View style={row}>{children}</View>;
  return (
    <Glass material style={[row, { borderRadius: phone(28), padding: 8 }]}>
      {children}
    </Glass>
  );
}
