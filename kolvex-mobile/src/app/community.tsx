// The Web's 持仓社区 (components/community/CommunityPage.tsx): members who chose to list their
// holdings, each with return, top five holdings, holding count and last sync; the header button
// opens the sharing sheet. Signed-in only, as on the Web.
import { useState } from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { BackHeader } from "../components/BackHeader";
import { MemberAvatar } from "../components/CommunityComments";
import {
  CommunityDisclaimer,
  ReturnValue,
  useSyncedLabel,
} from "../components/CommunityParts";
import { JoinCommunitySheet } from "../components/JoinCommunitySheet";
import {
  Button,
  Copy,
  Failure,
  Glass,
  LoadingStatus,
  Page,
  Skeleton,
} from "../components/UI";
import {
  getCommunityMembership,
  getCommunityOverview,
  holdingTicker,
  memberName,
  type CommunityMemberSummary,
} from "../lib/portfolioCommunity";
import { useTheme } from "../lib/theme";
import { useResource } from "../lib/useResource";
import { useAuth } from "../state/Auth";
import { usePreferences } from "../state/Preferences";

function MemberRow({
  member,
  first,
}: {
  member: CommunityMemberSummary;
  first: boolean;
}) {
  const t = useTheme();
  const { locale } = usePreferences();
  const synced = useSyncedLabel();
  const name = memberName(member, locale !== "en");
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() =>
        router.push({
          pathname: "/community-member/[userId]",
          params: { userId: member.user_id },
        })
      }
      style={({ pressed }) => ({
        flexDirection: "row",
        gap: 12,
        paddingVertical: 12,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: t.border,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <MemberAvatar member={member} />
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ flexShrink: 1 }}>
            <Copy size={15} bold lines={1} localize={false}>
              {name}
            </Copy>
          </View>
          {member.is_self ? (
            <View
              style={{
                paddingHorizontal: 8,
                paddingVertical: 1,
                borderRadius: 999,
                backgroundColor: t.tint,
              }}
            >
              <Copy size={11} color={t.secondaryOnTint}>
                我
              </Copy>
            </View>
          ) : null}
          <View style={{ marginLeft: "auto" }}>
            <ReturnValue
              value={member.return_percent}
              shared={member.visible.return_percent}
            />
          </View>
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 8 }}>
          {member.top_holdings.map((holding) => (
            <Copy
              key={`${holding.symbol}-${holding.position_type}`}
              size={12}
              muted
              localize={false}
            >
              {`${holdingTicker(holding)}${
                holding.weight_percent != null
                  ? ` ${holding.weight_percent.toFixed(1)}%`
                  : ""
              }`}
            </Copy>
          ))}
        </View>
        <Copy size={12} muted>
          {member.positions_count != null
            ? `${member.positions_count} 只持仓 · ${synced(member.last_synced_at)}`
            : synced(member.last_synced_at)}
        </Copy>
      </View>
    </Pressable>
  );
}

export default function CommunityScreen() {
  const t = useTheme();
  const user = useAuth().session!.user.id;
  const [revision, setRevision] = useState(0);
  const [sheet, setSheet] = useState(false);
  const [notice, setNotice] = useState("");
  const overview = useResource(`community:${user}:${revision}`, (signal) =>
    getCommunityOverview(user, signal),
  );
  const membership = useResource(
    `community-membership:${user}:${revision}`,
    (signal) => getCommunityMembership(user, signal),
  );
  const listed = Boolean(membership.data?.listed);
  const joinButton = (
    <Button
      variant={listed ? undefined : "primary"}
      onPress={() => setSheet(true)}
      disabled={membership.loading && !membership.data}
    >
      {listed ? "分享设置" : "分享我的持仓"}
    </Button>
  );
  const members = overview.data?.members ?? [];
  return (
    <Page
      floatingHeader={<BackHeader />}
      title="持仓社区"
      onRefresh={() => setRevision((value) => value + 1)}
      refreshing={overview.loading && !!overview.data}
    >
      <View style={{ alignItems: "flex-start" }}>{joinButton}</View>
      {notice ? (
        <Copy size={13} color={t.accent}>
          {notice}
        </Copy>
      ) : null}
      {overview.loading && !overview.data ? (
        <LoadingStatus label="正在加载社区">
          <Glass style={{ padding: 16, gap: 16 }}>
            {[0, 1, 2].map((index) => (
              <View key={index} style={{ flexDirection: "row", gap: 12 }}>
                <Skeleton width={40} height={40} radius={20} />
                <View style={{ flex: 1, gap: 6 }}>
                  <Skeleton width="50%" height={14} />
                  <Skeleton width="80%" height={12} />
                </View>
              </View>
            ))}
          </Glass>
        </LoadingStatus>
      ) : !overview.data ? (
        <Failure message="社区加载失败。" retry={overview.refresh} />
      ) : members.length === 0 ? (
        <Glass style={{ padding: 16, gap: 12, alignItems: "flex-start" }}>
          <Copy size={14} muted>
            还没有人分享持仓。
          </Copy>
          {!listed ? joinButton : null}
        </Glass>
      ) : (
        <Glass style={{ paddingHorizontal: 16, paddingVertical: 4 }}>
          {overview.error ? (
            <View style={{ paddingTop: 8 }}>
              <Copy size={12} muted>
                刷新失败，显示的是之前的数据。
              </Copy>
            </View>
          ) : null}
          {members.map((member, index) => (
            <MemberRow
              key={member.user_id}
              member={member}
              first={index === 0}
            />
          ))}
        </Glass>
      )}
      <CommunityDisclaimer />
      <JoinCommunitySheet
        user={user}
        open={sheet}
        onClose={() => setSheet(false)}
        membership={membership.data}
        onSaved={(_result, message) => {
          setNotice(message);
          setRevision((value) => value + 1);
        }}
      />
    </Page>
  );
}
