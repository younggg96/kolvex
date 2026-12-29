import { VideoShare } from "../../../components/VideoShare";
import type { Opinion } from "../../../lib/models";
import { useState } from "react";
import { CardsSkeleton } from "../../../components/Skeletons";
import { useLocalSearchParams, router } from "expo-router";
import {
  authorPosts,
  catalogue,
  creatorProfile,
  xCreators,
} from "../../../lib/featureApi";
import { useResource } from "../../../lib/useResource";
import { XInsights } from "../../../components/XInsights";
import { XPostAnalysisNote } from "../../../components/XPostAnalysisNote";
import { XPostMedia } from "../../../components/XPostMedia";
import { TranslatableText } from "../../../components/Translate";
import { usePreferences } from "../../../state/Preferences";
import { preparedChinese } from "../../../lib/xTranslation";
import type { XPost } from "../../../lib/contentTypes";
import { ShareButton } from "../../../components/ContentShare";
import { isSymbol, number } from "../../../lib/models";
import { View } from "react-native";
import { Page, Glass, Copy, Button, Chip } from "../../../components/UI";
import {
  CoverageNote,
  OtherCreatorOpinions,
} from "../../../components/CreatorExtras";
import {
  Filters,
  Pager,
  ResourceState,
  SourceLink,
} from "../../../components/Content";
import { useStockOutcomes } from "../../../lib/useStockOutcomes";
import { CreatorDistillationCard } from "../../../components/CreatorDistillationCard";
import { CreatorReviewCard } from "../../../components/CreatorReviewCard";
import { OpinionCard } from "../../../components/OpinionCard";
import { CreatorShare } from "../../../components/CreatorShare";
import { BackHeader } from "../../../components/BackHeader";
export default function CreatorDetail() {
  const p = useLocalSearchParams<{
    id: string;
    platform: string;
    ticker?: string;
  }>();
  const ticker =
    typeof p.ticker === "string" && isSymbol(p.ticker.toUpperCase())
      ? p.ticker.toUpperCase()
      : "";
  return p.platform === "youtube" ? (
    <YouTube key={`${p.id}:${ticker}`} id={p.id} ticker={ticker} />
  ) : p.platform === "x" ? (
    <XProfile id={p.id} />
  ) : (
    <Page floatingHeader={<BackHeader />} title="创作者">
      <Copy>未知来源</Copy>
    </Page>
  );
}
function YouTube({ id, ticker }: { id: string; ticker: string }) {
  const [page, setPage] = useState(1);
  const [mode, setMode] = useState("opinions");
  // Pull to refresh also reloads the creator profile card, which owns its request.
  const [revision, setRevision] = useState(0);
  const profile = useResource(`creator:${id}`, (s) => creatorProfile(id, s));
  const history = useResource(`creator-history:${id}:${ticker}:${page}`, (s) =>
    catalogue(
      s,
      `&channel_id=${encodeURIComponent(id)}${ticker ? `&ticker=${encodeURIComponent(ticker)}` : ""}&offset=${(page - 1) * 20}`,
    ),
  );
  // One request for the page: the history cards and 其他博主的看法 share it.
  const outcomes = useStockOutcomes(ticker);
  const c = profile.data;
  return (
    <Page
      floatingHeader={<BackHeader />}
      title={c?.channel_title || "创作者资料"}
      titleLocalize={!c?.channel_title}
      onRefresh={() => {
        profile.refresh();
        history.refresh();
        setRevision((value) => value + 1);
      }}
      refreshing={profile.loading || history.loading}
    >
      <ResourceState
        skeleton={
          <CardsSkeleton
            count={1}
            lines={[
              { size: 16, width: "60%", lines: 3 },
              { size: 16, width: "40%" },
              { size: 16, width: "30%" },
            ]}
          />
        }
        resource={profile}
        empty={!c}
        message="资料暂不可用"
      />
      {c && (
        <Glass style={{ padding: 16, gap: 12 }}>
          <Copy size={14} localize={!c.description}>
            {c.description || "暂无简介"}
          </Copy>
          <Copy muted size={12}>
            {c.country || "地区未提供"} · 订阅{" "}
            {c.hidden_subscriber_count
              ? "未公开"
              : number(c.subscriber_count, 0)}{" "}
            · 视频 {number(c.video_count, 0)}
          </Copy>
          <Copy muted size={12}>
            {c.profile_status === "available"
              ? "公开频道资料"
              : "部分资料来自已导入内容"}
          </Copy>
          {!!c.channel_url && (
            <SourceLink url={c.channel_url}>打开频道</SourceLink>
          )}
          <CoverageNote channelId={id} titles />
          <CreatorShare creator={c} />
        </Glass>
      )}
      {/* The Web shows the profile on the creator overview, not on a creator × stock page. */}
      {!ticker && (
        <CreatorDistillationCard channelId={id} revision={revision} />
      )}
      {/* The Web's sidebar card, on the creator overview only. */}
      {!ticker && <CreatorReviewCard channelId={id} revision={revision} />}
      {!!ticker && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Chip selected onPress={() => {}}>
            {ticker}
          </Chip>
          <Button
            onPress={() =>
              router.replace(`/creator/youtube/${encodeURIComponent(id)}`)
            }
          >
            查看全部观点
          </Button>
        </View>
      )}
      <ResourceState
        skeleton={
          <CardsSkeleton
            lines={[
              { size: 16, width: "40%" },
              { size: 12, width: "50%" },
              { size: 16, width: "60%", lines: 3 },
            ]}
            buttons={1}
          />
        }
        resource={history}
        empty={!history.data?.latest.length}
        message="暂无观点"
      />
      <Filters
        values={[
          ["opinions", "按观点"],
          ["videos", "按视频"],
        ]}
        value={mode}
        onChange={setMode}
      />
      {mode === "videos" ? (
        <VideoHistory
          rows={history.data?.latest ?? []}
          id={id}
          name={c?.channel_title}
          outcomes={outcomes}
        />
      ) : (
        history.data?.latest.map((o) => (
          <OpinionCard
            key={o.id}
            item={o}
            creatorLink={false}
            {...outcomes(o.id)}
          />
        ))
      )}
      <Pager
        page={page}
        hasMore={history.data?.pagination?.has_more ?? false}
        loading={history.loading}
        onChange={setPage}
      />
      {!!ticker && (
        <OtherCreatorOpinions
          ticker={ticker}
          currentCreator={id}
          outcomes={outcomes}
        />
      )}
    </Page>
  );
}
function XProfile({ id }: { id: string }) {
  const { locale } = usePreferences();
  const chinese = (post: XPost) =>
    preparedChinese(
      post.translation_zh,
      locale,
      post.quoted_texts?.length ?? 0,
    );
  const [page, setPage] = useState(1);
  const r = useResource(`x:${id}:${page}`, (s) => authorPosts(id, page, s));
  const profiles = useResource("x-profiles", xCreators);
  const c = profiles.data?.creators.find((x) => x.username === id);
  return (
    <Page
      floatingHeader={<BackHeader />}
      title={c?.display_name || `@${id}`}
      titleLocalize={!c?.display_name}
    >
      <Copy size={14} localize={!c?.bio}>
        {c?.bio || "原文来自 X，观点保留来源。"}
      </Copy>
      <Copy muted size={12}>
        关注者 {number(c?.followers_count, 0)}
      </Copy>
      <XInsights author={id} />
      <ResourceState
        skeleton={
          <CardsSkeleton
            lines={[
              { size: 16, width: "30%" },
              { size: 16, width: "70%", lines: 3 },
            ]}
            buttons={1}
          />
        }
        resource={r}
        empty={!r.data?.posts.length}
        message="暂无原文"
      />
      {r.data?.posts.map((p) => (
        <Glass key={p.id} style={{ padding: 16, gap: 12 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Copy muted size={12}>
              {p.published_at}
            </Copy>
            <ShareButton target={{ kind: "x_post", sourceId: p.id }} />
          </View>
          <TranslatableText
            text={p.text}
            size={15}
            prepared={chinese(p)?.[0]}
          />
          {p.quoted_texts?.map((text, i) => (
            <TranslatableText
              key={i}
              text={text}
              muted
              prepared={chinese(p)?.[i + 1]}
            />
          ))}
          <XPostMedia assets={p.media_assets} sourceLinks={p.media_links} />
          <XPostAnalysisNote analysis={p.ai_analysis} />
          {p.cashtags.map((t) => (
            <Button
              key={t}
              onPress={() => router.push(`/stock/${encodeURIComponent(t)}`)}
            >
              {t}
            </Button>
          ))}
          <SourceLink url={p.url}>查看原文</SourceLink>
        </Glass>
      ))}
      <Pager
        page={page}
        hasMore={page * 20 < (r.data?.total ?? 0)}
        loading={r.loading}
        onChange={setPage}
      />
    </Page>
  );
}

function VideoHistory({
  rows,
  id,
  name,
  outcomes,
}: {
  rows: Opinion[];
  id: string;
  name?: string;
  outcomes: ReturnType<typeof useStockOutcomes>;
}) {
  const groups = new Map<string, Opinion[]>();
  for (const row of rows) {
    const key = row.video_id || row.id;
    const items = groups.get(key) ?? [];
    items.push(row);
    groups.set(key, items);
  }
  return (
    <>
      {[...groups].map(([key, items]) => {
        const first = items[0];
        return (
          <View key={key} style={{ gap: 10 }}>
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
            >
              <View style={{ flex: 1, gap: 4 }}>
                <Copy bold localize={false}>
                  {first.video_title || first.video_id || first.ticker}
                </Copy>
                <Copy muted size={13} localize={false}>
                  {first.opinion_date}
                </Copy>
              </View>
              {!!first.video_id && (
                <VideoShare
                  creator={{ channel_id: id, channel_title: name }}
                  videoId={first.video_id}
                />
              )}
            </View>
            {!!first.video_summary && (
              <Copy size={14} localize={false}>
                {first.video_summary}
              </Copy>
            )}
            {items.map((o) => (
              <OpinionCard
                key={o.id}
                item={o}
                creatorLink={false}
                {...outcomes(o.id)}
              />
            ))}
          </View>
        );
      })}
    </>
  );
}
