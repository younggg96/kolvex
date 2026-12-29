// The Web's X opinions page (components/x/XContentExplorer + XCreatorSummaries) at phone
// size: creators with their AI briefs, then the original posts as one list card.
import { useState, type ReactNode } from "react";
import { Image, Linking, Pressable, ScrollView, View } from "react-native";
import { useDesktop } from "../lib/layout";
import { SearchPill } from "./SearchPill";
import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import type { XMediaAsset, XPost, XPostAnalysis } from "../lib/contentTypes";
import { preparedChinese } from "../lib/xTranslation";
import { apiRequest } from "../lib/http";
import { safeExternal } from "../lib/links";
import { useText } from "../lib/i18n";
import { useTheme } from "../lib/theme";
import { useResource } from "../lib/useResource";
import { badgeText, loadXActivity, orderByActivity } from "../lib/xActivity";
import { usePreferences } from "../state/Preferences";
import { CompanyLogo } from "./CompanyLogo";
import { Field, Pager } from "./Content";
import { TranslatableText } from "./Translate";
import { PlatformHeading } from "./PlatformHeading";
import {
  Button,
  Copy,
  Failure,
  Glass,
  LoadingStatus,
  Skeleton,
  styles,
} from "./UI";
import { XPostAnalysisNote } from "./XPostAnalysisNote";
import { XPostMedia } from "./XPostMedia";
import { ShareButton } from "./ContentShare";

type Creator = {
  username: string;
  display_name: string;
  avatar_url?: string | null;
};
type Brief = { headline: string; basis: string; risks: string };
type Summary = {
  username: string;
  coverage_start: string;
  coverage_end: string;
  content: { zh: Brief; en?: Brief };
  sources: { id: string; url: string }[];
};
type Post = {
  id: string;
  author_username: string;
  creator?: { display_name?: string; avatar_url?: string | null } | null;
  published_at: string;
  text: string;
  quoted_texts?: string[];
  translation_zh?: XPost["translation_zh"];
  ai_analysis?: XPostAnalysis | null;
  truncated?: boolean;
  media_links?: string[];
  media_assets?: XMediaAsset[];
  cashtags: string[];
  url: string;
  metrics: Record<string, number | null | undefined>;
};
const METRICS: [string, string][] = [
  ["replies", "回复"],
  ["reposts", "转发"],
  ["likes", "点赞"],
  ["bookmarks", "收藏"],
  ["views", "浏览"],
];
const ALL_CREATORS = "全部博主";
const TICKER = /^[A-Za-z][A-Za-z0-9.\-]{0,9}$/;

function Avatar({ uri, name }: { uri?: string | null; name: string }) {
  const t = useTheme();
  return uri ? (
    <Image
      source={{ uri }}
      style={{ width: 32, height: 32, borderRadius: 16 }}
    />
  ) : (
    <View
      style={{
        width: 32,
        height: 32,
        borderRadius: 16,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: t.wash,
      }}
    >
      <Copy size={12} bold localize={false}>
        {name.replace(/^@/, "").slice(0, 1).toUpperCase()}
      </Copy>
    </View>
  );
}
function OpenLink({ url, label }: { url: string; label: string }) {
  const t = useTheme();
  const safe = safeExternal(url);
  if (!safe) return null;
  return (
    <Pressable
      accessibilityRole="link"
      hitSlop={8}
      onPress={() => void Linking.openURL(safe).catch(() => {})}
      style={{ flexDirection: "row", alignItems: "center", gap: 3 }}
    >
      <Copy size={12}>{label}</Copy>
      <SymbolView
        name={{
          ios: "arrow.up.right",
          android: "open_in_new",
          web: "open_in_new",
        }}
        size={10}
        tintColor={t.text}
      />
    </Pressable>
  );
}

export function XOverview({
  revision,
  tabs,
}: {
  revision: number;
  /** The posts / daily sentiment switch, under the heading as on the Web. */
  tabs?: ReactNode;
}) {
  const [author, setAuthor] = useState("");
  return (
    <>
      <XTitle />
      {tabs}
      <Creators revision={revision} author={author} onAuthor={setAuthor} />
      <Posts key={author} revision={revision} author={author} />
    </>
  );
}

function XTitle() {
  const desktop = useDesktop();
  return (
    <PlatformHeading platform="x" title="X 博主观点" size={desktop ? 30 : 24} />
  );
}

function Creators({
  revision,
  author,
  onAuthor,
}: {
  revision: number;
  author: string;
  onAuthor: (username: string) => void;
}) {
  const t = useTheme();
  const text = useText();
  const { locale } = usePreferences();
  const creators = useResource(`x-overview-creators:${revision}`, (signal) =>
    apiRequest<{ creators: Creator[] }>("/x-content/creators", { signal }),
  );
  const briefs = useResource(`x-overview-summaries:${revision}`, (signal) =>
    apiRequest<{ generated_at: string; summaries: Summary[] }>(
      "/x-content/summaries",
      { signal, timeout: 35_000 },
    ),
  );
  // A failed request only hides the badges; it never shows a guessed count.
  const activity = useResource(`x-activity:${revision}`, (signal) =>
    loadXActivity(signal),
  );
  const counts = activity.data?.counts ?? {};
  const [open, setOpen] = useState<string | null>(null);
  const desktop = useDesktop();
  const ring = desktop ? 88 : 74;
  const summaries = new Map(
    (briefs.data?.summaries ?? []).map((s) => [s.username, s]),
  );
  const entries = new Map<string, Creator | undefined>(
    (creators.data?.creators ?? []).map((c) => [c.username, c]),
  );
  for (const username of summaries.keys())
    if (!entries.has(username)) entries.set(username, undefined);
  const date = (iso: string) =>
    new Date(iso).toLocaleDateString(locale === "en" ? "en-US" : "zh-CN", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  const selected = author ? summaries.get(author) : undefined;
  const content = selected
    ? (locale === "en" && selected.content.en) || selected.content.zh
    : null;
  return (
    // The Web's XCreatorSummaries: an avatar rail of creators, then the chosen one's AI analysis.
    <View style={{ gap: 8 }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: desktop ? 12 : 8, paddingHorizontal: 4 }}
      >
        <RailItem
          label={ALL_CREATORS}
          selected={!author}
          size={ring}
          onPress={() => onAuthor("")}
        >
          <SymbolView
            name={{ ios: "person.2", android: "group", web: "group" }}
            size={ring / 3}
            tintColor={t.text}
          />
        </RailItem>
        {orderByActivity([...entries], activity.data?.order ?? []).map(
          ([username, creator]) => {
            const name = creator?.display_name || `@${username}`;
            const count = counts[username] ?? 0;
            return (
              <RailItem
                key={username}
                label={name}
                localize={false}
                selected={author === username}
                size={ring}
                badge={count}
                hint={
                  count === 1
                    ? text("昨日至今 1 条新推文")
                    : count
                      ? text(`昨日至今 ${count} 条新推文`)
                      : undefined
                }
                onPress={() => onAuthor(username)}
              >
                {creator?.avatar_url ? (
                  <Image
                    source={{ uri: creator.avatar_url }}
                    style={{ width: "100%", height: "100%" }}
                  />
                ) : (
                  <Copy size={18} bold localize={false}>
                    {name.replace(/^@/, "").slice(0, 1).toUpperCase()}
                  </Copy>
                )}
              </RailItem>
            );
          },
        )}
      </ScrollView>
      {!!creators.error && !creators.data && (
        <Failure message="暂时无法加载博主列表。" retry={creators.refresh} />
      )}
      {!!author && briefs.loading && !briefs.data && (
        <LoadingStatus label="正在加载 AI 分析…">
          <Skeleton height={16} width="85%" />
        </LoadingStatus>
      )}
      {!!author && !!briefs.error && !briefs.data && (
        <Failure message="暂时无法加载 AI 分析。" retry={briefs.refresh} />
      )}
      {!!selected && !!content && (
        <Glass clear style={{ padding: desktop ? 16 : 12 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: open === author }}
            onPress={() => setOpen(open === author ? null : author)}
            style={({ pressed }) => ({
              flexDirection: "row",
              gap: 8,
              minHeight: 44,
              paddingHorizontal: 8,
              paddingVertical: 8,
              borderRadius: 12,
              backgroundColor: pressed ? t.wash : "transparent",
            })}
          >
            <View style={{ flex: 1, flexDirection: "row", flexWrap: "wrap" }}>
              <Copy size={12} bold muted>
                AI 分析
              </Copy>
              <Copy size={14} localize={false}>
                {`  ${content.headline}`}
              </Copy>
            </View>
            <SymbolView
              name={{
                ios: open === author ? "chevron.up" : "chevron.down",
                android: "expand_more",
                web: "expand_more",
              }}
              size={12}
              tintColor={t.secondary}
            />
          </Pressable>
          {open === author && (
            <View style={{ gap: 16, paddingHorizontal: 8, paddingBottom: 8 }}>
              <Copy size={12} muted localize={false}>
                {`${date(selected.coverage_start)}${selected.coverage_start !== selected.coverage_end ? ` – ${date(selected.coverage_end)}` : ""}`}
              </Copy>
              {!!briefs.data?.generated_at && (
                <Copy size={12} muted>
                  {`生成于 ${date(briefs.data.generated_at)}`}
                </Copy>
              )}
              <View style={{ gap: 4 }}>
                <Copy size={14} bold>
                  观点依据
                </Copy>
                <Copy size={14} muted localize={false} selectable>
                  {content.basis}
                </Copy>
              </View>
              <View style={{ gap: 4 }}>
                <Copy size={14} bold>
                  风险与限制
                </Copy>
                <Copy size={14} muted localize={false} selectable>
                  {content.risks}
                </Copy>
              </View>
              <View style={{ gap: 6 }}>
                <Copy size={14} bold>
                  依据原帖
                </Copy>
                <View
                  style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}
                >
                  {selected.sources.map((source, i) => (
                    <OpenLink
                      key={source.id}
                      url={source.url}
                      label={`#${i + 1}`}
                    />
                  ))}
                </View>
              </View>
            </View>
          )}
        </Glass>
      )}
      {!!author && !!briefs.data && !selected && (
        <Copy size={12} muted>
          暂无 AI 分析
        </Copy>
      )}
    </View>
  );
}

/** One creator in the Web's AvatarRail: a ringed round avatar, its name, and a bar under the selected one. */
export function RailItem({
  label,
  selected,
  size,
  localize = true,
  badge = 0,
  hint,
  onPress,
  children,
}: {
  label: string;
  selected: boolean;
  size: number;
  localize?: boolean;
  /** New posts since yesterday, shown as the Web's AvatarRail badge. */
  badge?: number;
  /** What the badge means, for VoiceOver. */
  hint?: string;
  onPress: () => void;
  children: React.ReactNode;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => ({
        width: size + 8,
        alignItems: "center",
        gap: 4,
        paddingTop: 4,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          padding: 3,
          borderWidth: 2,
          // The Web marks a creator with new posts by a primary ring as well as the badge.
          borderColor: badge > 0 ? t.primary : "transparent",
        }}
      >
        <View
          style={{
            flex: 1,
            borderRadius: size / 2,
            overflow: "hidden",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: t.wash,
          }}
        >
          {children}
        </View>
        {badge > 0 ? (
          <View
            style={{
              position: "absolute",
              top: -2,
              right: -2,
              minWidth: size > 80 ? 24 : 20,
              height: size > 80 ? 24 : 20,
              paddingHorizontal: 5,
              borderRadius: 999,
              borderWidth: 2,
              borderColor: t.background,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: t.brand,
            }}
          >
            <Copy
              size={size > 80 ? 12 : 11}
              lineHeight={size > 80 ? 15 : 13}
              bold
              color={t.onBrand}
              localize={false}
            >
              {badgeText(badge)}
            </Copy>
          </View>
        ) : null}
      </View>
      <Copy
        size={size > 80 ? 14 : 12}
        bold={selected}
        muted={!selected}
        lines={1}
        localize={localize}
      >
        {label}
      </Copy>
      <View
        style={{
          width: 16,
          height: 2,
          borderRadius: 1,
          backgroundColor: selected ? t.text : "transparent",
        }}
      />
    </Pressable>
  );
}

function Posts({ revision, author }: { revision: number; author: string }) {
  const t = useTheme();
  const desktop = useDesktop();
  const { locale } = usePreferences();
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState("");
  const [ticker, setTicker] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [reload, setReload] = useState(0);
  const r = useResource(
    `x-overview-posts:${revision}:${reload}:${author}:${ticker}:${page}`,
    (signal) => {
      const query = new URLSearchParams({
        limit: "20",
        offset: String((page - 1) * 20),
      });
      if (author) query.set("author", author);
      if (ticker) query.set("ticker", ticker);
      return apiRequest<{ posts: Post[]; total: number }>(
        `/x-content/posts?${query}`,
        { signal, timeout: 35_000 },
      );
    },
  );
  const apply = () => {
    const value = draft.trim().replace(/^\$/, "");
    if (value && !TICKER.test(value)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setTicker(value.toUpperCase());
    setPage(1);
  };
  const format = new Intl.NumberFormat(locale === "en" ? "en-US" : "zh-CN");
  const when = (iso: string) =>
    new Date(iso).toLocaleString(locale === "en" ? "en-US" : "zh-CN", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  const posts = r.data?.posts ?? [];
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.row}>
        <Copy size={20} bold>
          原始推文
        </Copy>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="刷新推文"
          disabled={r.loading}
          onPress={() => setReload((v) => v + 1)}
          hitSlop={8}
          style={{
            width: 38,
            height: 38,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <SymbolView
            name={{
              ios: "arrow.clockwise",
              android: "refresh",
              web: "refresh",
            }}
            size={16}
            tintColor={t.secondary}
          />
        </Pressable>
      </View>
      <Glass
        clear={desktop}
        style={
          desktop
            ? { padding: 16, gap: 8 }
            : { paddingHorizontal: 14, paddingVertical: 12, gap: 8 }
        }
      >
        {desktop ? (
          // The Web's toolbar: a 320pt ticker search beside an outline Search button.
          <View style={{ gap: 6 }}>
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
            >
              <SearchPill
                width={320}
                value={draft}
                onSubmit={apply}
                placeholder="股票代码，例如 NVDA"
                onChange={(value) => {
                  setDraft(value);
                  setInvalid(false);
                  if (!value.trim() && ticker) {
                    setTicker("");
                    setPage(1);
                  }
                }}
              />
              <Button onPress={apply}>搜索</Button>
            </View>
            {invalid && (
              <Copy size={14} color={t.negative}>
                请输入有效的股票代码。
              </Copy>
            )}
          </View>
        ) : (
          <View
            style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}
          >
            <View style={{ flex: 1 }}>
              <Field
                label="股票代码"
                placeholder="股票代码，例如 NVDA"
                value={draft}
                autoCapitalize="characters"
                autoCorrect={false}
                returnKeyType="search"
                onSubmitEditing={apply}
                error={invalid ? "请输入有效的股票代码。" : undefined}
                onChangeText={(value) => {
                  setDraft(value);
                  setInvalid(false);
                  if (!value.trim() && ticker) {
                    setTicker("");
                    setPage(1);
                  }
                }}
              />
            </View>
            <Button onPress={apply}>搜索</Button>
          </View>
        )}
        {r.loading && !r.data ? (
          <View style={{ gap: 12, paddingVertical: 8 }}>
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} height={60} />
            ))}
          </View>
        ) : r.error && !r.data ? (
          <Failure message="暂时无法加载推文。" retry={r.refresh} />
        ) : !posts.length ? (
          <Copy size={14} muted>
            {ticker || author ? "没有符合筛选条件的推文。" : "此页暂无推文。"}
          </Copy>
        ) : (
          posts.map((post, index) => {
            const name = post.creator?.display_name || post.author_username;
            const quotes = post.quoted_texts ?? [];
            const chinese = preparedChinese(
              post.translation_zh,
              locale,
              quotes.length,
            );
            return (
              <View
                key={post.id}
                style={{
                  gap: 12,
                  paddingVertical: 14,
                  borderTopWidth: index ? 1 : 0,
                  borderColor: t.border,
                }}
              >
                <View style={[styles.row, { alignItems: "flex-start" }]}>
                  <View style={{ flex: 1, flexDirection: "row", gap: 10 }}>
                    <Avatar uri={post.creator?.avatar_url} name={name} />
                    <View style={{ flex: 1 }}>
                      <Copy size={14} bold localize={false}>
                        {name}
                      </Copy>
                      <Copy size={12} muted localize={false}>
                        {`@${post.author_username} · ${when(post.published_at)}`}
                      </Copy>
                    </View>
                  </View>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    <OpenLink url={post.url} label="查看原帖" />
                    <ShareButton
                      target={{ kind: "x_post", sourceId: post.id }}
                    />
                  </View>
                </View>
                <TranslatableText
                  text={post.text}
                  size={15}
                  prepared={chinese?.[0]}
                />
                {quotes.map((text, i) => (
                  <TranslatableText
                    key={i}
                    text={text}
                    size={14}
                    muted
                    prepared={chinese?.[i + 1]}
                  />
                ))}
                <XPostMedia
                  assets={post.media_assets}
                  sourceLinks={post.media_links ?? []}
                />
                {post.truncated && (
                  <Copy size={12} muted>
                    正文不完整，请前往 X 阅读全文。
                  </Copy>
                )}
                <XPostAnalysisNote analysis={post.ai_analysis} />
                {post.cashtags.length > 0 && (
                  <View
                    style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
                  >
                    {post.cashtags.map((tag) => (
                      <Pressable
                        key={tag}
                        accessibilityRole="button"
                        accessibilityLabel={`打开 ${tag} 行情`}
                        onPress={() =>
                          router.push(`/stock/${encodeURIComponent(tag)}`)
                        }
                        style={({ pressed }) => ({
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                          paddingLeft: 4,
                          paddingRight: 10,
                          paddingVertical: 4,
                          borderRadius: 999,
                          borderWidth: 1,
                          borderColor: t.rim,
                          backgroundColor: pressed ? t.wash : "transparent",
                        })}
                      >
                        <CompanyLogo symbol={tag} size={20} />
                        <Copy size={12} bold localize={false}>
                          {tag}
                        </Copy>
                      </Pressable>
                    ))}
                  </View>
                )}
                <View
                  style={{ flexDirection: "row", flexWrap: "wrap", gap: 14 }}
                >
                  {METRICS.map(([key, label]) =>
                    post.metrics?.[key] != null ? (
                      <View key={key} style={{ flexDirection: "row", gap: 4 }}>
                        <Copy size={12} muted>
                          {label}
                        </Copy>
                        <Copy size={12} muted localize={false}>
                          {format.format(post.metrics[key]!)}
                        </Copy>
                      </View>
                    ) : null,
                  )}
                </View>
              </View>
            );
          })
        )}
        {(page > 1 || page * 20 < (r.data?.total ?? 0)) && (
          <Pager
            page={page}
            hasMore={page * 20 < (r.data?.total ?? 0)}
            loading={r.loading}
            onChange={setPage}
          />
        )}
      </Glass>
    </View>
  );
}
