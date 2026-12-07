// The Web's CreatorDistillationCard (components/youtube/CreatorDistillationCard.tsx), read only:
// an AI summary of one YouTube creator's recorded opinions, every point expandable to the
// videos it rests on. Shown only once a profile exists. Generating a profile is an admin
// action that makes a paid model call, so it stays on the Web.
import { useState, type ReactNode } from "react";
import { Linking, Pressable, View } from "react-native";
import { SymbolView } from "expo-symbols";
import {
  claimShift,
  claimSources,
  horizonShares,
  pickText,
  type CreatorDistillation,
  type DistillClaim,
  type DistilledProfile,
  type DistillEvidence,
  type DistillHorizon,
} from "../lib/creatorDistillation";
import { apiRequest } from "../lib/http";
import { safeExternal } from "../lib/links";
import { formatOpinionDate } from "../lib/opinionDates";
import { useTheme } from "../lib/theme";
import { useResource } from "../lib/useResource";
import { usePreferences } from "../state/Preferences";
import { Copy, Glass, phone } from "./UI";

const SENTIMENTS: Record<string, string> = {
  bullish: "看多",
  bearish: "看空",
  mixed: "分歧",
  neutral: "中性",
};

function useSentimentColor() {
  const t = useTheme();
  return (value: string | null | undefined) =>
    value === "bullish"
      ? t.accent
      : value === "bearish"
        ? t.negative
        : t.secondary;
}

/** The Web's ⓘ: a small button that shows or hides a note below the heading. */
function InfoButton({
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
      accessibilityLabel={label}
      accessibilityState={{ expanded: open }}
      hitSlop={12}
      onPress={onPress}
    >
      <SymbolView
        name={{ ios: "info.circle", android: "info", web: "info" }}
        size={14}
        tintColor={t.secondary}
      />
    </Pressable>
  );
}

/** "N 个出处", expandable to date · ticker · direction · video for each cited opinion. */
function Sources({
  claim,
  evidence,
}: {
  claim: DistillClaim;
  evidence: Record<string, DistillEvidence>;
}) {
  const t = useTheme();
  const tone = useSentimentColor();
  const { locale } = usePreferences();
  const [open, setOpen] = useState(false);
  const sources = claimSources(claim, evidence);
  if (!sources.length) return null;
  return (
    <View style={{ gap: 6 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        hitSlop={8}
        onPress={() => setOpen((value) => !value)}
        style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
      >
        <Copy size={12} muted>{`${sources.length} 个出处`}</Copy>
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
      {open &&
        sources.map((source) => {
          const url = source.video_url ? safeExternal(source.video_url) : null;
          return (
            <View
              key={source.id}
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                alignItems: "baseline",
                columnGap: 8,
              }}
            >
              <Copy size={12} muted localize={false}>
                {formatOpinionDate(source.opinion_date, locale)}
              </Copy>
              {!!source.ticker && (
                <Copy size={12} bold localize={false}>
                  {source.ticker}
                </Copy>
              )}
              <Copy size={12} color={tone(source.sentiment)}>
                {SENTIMENTS[source.sentiment ?? "neutral"] ?? "中性"}
              </Copy>
              {url ? (
                <Copy
                  size={12}
                  role="link"
                  lines={1}
                  localize={!source.video_title}
                  onPress={() =>
                    void Linking.openURL(url).catch(() => undefined)
                  }
                >
                  {`${source.video_title || "视频"} ↗`}
                </Copy>
              ) : source.video_title ? (
                <Copy size={12} lines={1} localize={false}>
                  {source.video_title}
                </Copy>
              ) : null}
            </View>
          );
        })}
    </View>
  );
}

function Claim({
  claim,
  evidence,
  title,
}: {
  claim: DistillClaim;
  evidence: Record<string, DistillEvidence>;
  title?: ReactNode;
}) {
  const { locale } = usePreferences();
  return (
    <View style={{ gap: 4 }}>
      {typeof title === "string" ? (
        <Copy size={14} bold localize={false}>
          {title}
        </Copy>
      ) : (
        title
      )}
      <Copy size={14} localize={false} selectable>
        {pickText(claim.text, locale)}
      </Copy>
      <Sources claim={claim} evidence={evidence} />
    </View>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  const t = useTheme();
  return (
    <View
      style={{
        gap: 12,
        borderTopWidth: 1,
        borderColor: t.border,
        paddingTop: 16,
      }}
    >
      <Copy size={14} bold>
        {title}
      </Copy>
      {children}
    </View>
  );
}

const HORIZON_LABELS: Record<DistillHorizon, string> = {
  short: "短线（≤1 个月）",
  medium: "中线（≤12 个月）",
  long: "长线（>12 个月）",
  unspecified: "未说明",
};
/** The Web's foreground/85, /55, /30 and muted shades; neutral, since a horizon has no direction. */
const HORIZON_OPACITY: Record<DistillHorizon, number> = {
  short: 0.85,
  medium: 0.55,
  long: 0.3,
  unspecified: 1,
};

function HorizonBar({ horizon }: { horizon: Record<DistillHorizon, number> }) {
  const t = useTheme();
  const shares = horizonShares(horizon);
  if (!shares.length) return null;
  // "Not stated" is the muted fill, close to the card colour, so it also gets a hairline
  // border; otherwise its legend dot disappears in light mode.
  const fill = (key: DistillHorizon) =>
    key === "unspecified"
      ? { backgroundColor: t.tint, borderWidth: 1, borderColor: t.border }
      : { backgroundColor: t.text, opacity: HORIZON_OPACITY[key] };
  return (
    <View style={{ gap: 8 }}>
      <Copy size={12} muted>
        观点周期
      </Copy>
      <View
        style={{
          flexDirection: "row",
          height: 8,
          borderRadius: 4,
          overflow: "hidden",
        }}
      >
        {shares.map((item) => (
          <View
            key={item.key}
            style={[{ width: `${item.share}%` }, fill(item.key)]}
          />
        ))}
      </View>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          columnGap: 16,
          rowGap: 4,
        }}
      >
        {shares.map((item) => (
          <View
            key={item.key}
            style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
          >
            <View
              style={[{ width: 8, height: 8, borderRadius: 4 }, fill(item.key)]}
            />
            <Copy size={12}>{HORIZON_LABELS[item.key]}</Copy>
            <Copy size={12} muted localize={false}>{`${item.share}%`}</Copy>
          </View>
        ))}
      </View>
    </View>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ gap: 2 }}>
      <Copy size={12} muted>
        {label}
      </Copy>
      <Copy size={14} localize={false}>
        {value}
      </Copy>
    </View>
  );
}

function ProfileBody({ data }: { data: DistilledProfile }) {
  const t = useTheme();
  const tone = useSentimentColor();
  const { locale } = usePreferences();
  const { profile, stats, evidence } = data;
  const traits = [
    profile.style && { key: "style", title: "风格", claim: profile.style },
    profile.horizon && {
      key: "horizon",
      title: "持有周期",
      claim: profile.horizon,
    },
  ].filter(Boolean) as { key: string; title: string; claim: DistillClaim }[];
  return (
    <View style={{ gap: 16 }}>
      {profile.one_liner && (
        <View style={{ gap: 4 }}>
          <Copy size={18} bold localize={false} selectable>
            {pickText(profile.one_liner.text, locale)}
          </Copy>
          <Sources claim={profile.one_liner} evidence={evidence} />
        </View>
      )}
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          columnGap: 32,
          rowGap: 12,
        }}
      >
        <Fact
          label="时间跨度"
          value={`${formatOpinionDate(stats.first_date, locale)} – ${formatOpinionDate(stats.last_date, locale)}`}
        />
        <Fact label="视频" value={String(stats.video_count)} />
        <Fact label="股票" value={String(stats.ticker_count)} />
      </View>
      <HorizonBar horizon={stats.horizon} />
      {traits.length > 0 && (
        <Group title="投资方式">
          {traits.map((item) => (
            <Claim
              key={item.key}
              claim={item.claim}
              evidence={evidence}
              title={
                <Copy size={14} bold>
                  {item.title}
                </Copy>
              }
            />
          ))}
        </Group>
      )}
      {profile.lenses.length > 0 && (
        <Group title="判断依据">
          {profile.lenses.map((claim, index) => (
            <Claim
              key={index}
              claim={claim}
              evidence={evidence}
              title={claim.label ? pickText(claim.label, locale) : undefined}
            />
          ))}
        </Group>
      )}
      {profile.themes.length > 0 && (
        <Group title="常聊主题">
          {profile.themes.map((claim, index) => (
            <Claim
              key={index}
              claim={claim}
              evidence={evidence}
              title={
                <View
                  style={{
                    flexDirection: "row",
                    flexWrap: "wrap",
                    alignItems: "baseline",
                    columnGap: 8,
                  }}
                >
                  {!!claim.label && (
                    <Copy size={14} bold localize={false}>
                      {pickText(claim.label, locale)}
                    </Copy>
                  )}
                  {!!claim.tickers?.length && (
                    <Copy size={12} muted localize={false}>
                      {claim.tickers.join(" · ")}
                    </Copy>
                  )}
                </View>
              }
            />
          ))}
        </Group>
      )}
      {profile.risks.length > 0 && (
        <Group title="常提风险">
          {profile.risks.map((claim, index) => (
            <Claim key={index} claim={claim} evidence={evidence} />
          ))}
        </Group>
      )}
      {profile.shifts.length > 0 && (
        <Group title="观点转向">
          {profile.shifts.map((claim, index) => {
            const fact = claimShift(claim, stats.shifts);
            return (
              <Claim
                key={index}
                claim={claim}
                evidence={evidence}
                title={
                  <View
                    style={{
                      flexDirection: "row",
                      flexWrap: "wrap",
                      alignItems: "center",
                      columnGap: 6,
                    }}
                  >
                    {!!claim.ticker && (
                      <Copy size={14} bold localize={false}>
                        {claim.ticker}
                      </Copy>
                    )}
                    {fact && (
                      <>
                        <Copy size={12} color={tone(fact.from_sentiment)}>
                          {SENTIMENTS[fact.from_sentiment]}
                        </Copy>
                        <View accessible accessibilityLabel="转为">
                          <SymbolView
                            name={{
                              ios: "arrow.right",
                              android: "arrow_forward",
                              web: "arrow_forward",
                            }}
                            size={10}
                            tintColor={t.secondary}
                          />
                        </View>
                        <Copy size={12} color={tone(fact.to_sentiment)}>
                          {SENTIMENTS[fact.to_sentiment]}
                        </Copy>
                        <Copy size={12} muted localize={false}>
                          {formatOpinionDate(fact.to_date, locale)}
                        </Copy>
                      </>
                    )}
                  </View>
                }
              />
            );
          })}
        </Group>
      )}
    </View>
  );
}

export function CreatorDistillationCard({
  channelId,
  revision,
}: {
  channelId: string;
  revision: number;
}) {
  const t = useTheme();
  const { locale } = usePreferences();
  const [info, setInfo] = useState(false);
  const r = useResource(
    `creator-distillation:${channelId}:${revision}`,
    (signal) =>
      apiRequest<CreatorDistillation>(
        `/youtube-opinions/creators/${encodeURIComponent(channelId)}/distillation`,
        { signal },
      ),
  );
  const data = r.data?.profile;
  // Readers only see the card once there is something to read; loading, errors and
  // "no profile yet" all render nothing, as on the Web for non-admins.
  if (!data) return null;
  const newer = r.data?.new_opinions_since;
  const generated = formatOpinionDate(data.generated_at, locale);
  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Copy size={18} bold>
            博主画像
          </Copy>
          <InfoButton
            label="关于博主画像"
            open={info}
            onPress={() => setInfo((value) => !value)}
          />
        </View>
        {info && (
          <Copy size={12} muted>
            由 AI
            根据这位博主已记录的观点归纳，每条结论都能展开查看出处视频；不评价观点对错。
          </Copy>
        )}
      </View>
      <Glass style={{ padding: 16, gap: 16 }}>
        <ProfileBody data={data} />
        <View
          style={{
            borderTopWidth: 1,
            borderColor: t.border,
            paddingTop: phone(12),
          }}
        >
          <Copy size={12} muted>
            {data.sampled_count < data.opinion_count
              ? `基于 ${data.opinion_count} 条观点中的 ${data.sampled_count} 条`
              : `基于 ${data.opinion_count} 条观点`}
            {" · "}
            {`生成于 ${generated}`}
            {newer ? " · " : null}
            {newer ? `之后新增 ${newer} 条观点未纳入` : null}
          </Copy>
        </View>
      </Glass>
    </View>
  );
}
