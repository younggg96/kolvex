// The Web's community member page (components/community/CommunityMemberPage.tsx): the member's
// return and whatever totals they share, their holdings, then the comments. The Web reuses the
// Portfolio page's tables, which the App does not have; here each holding is a row with the
// same columns, and a column the member keeps private is left out entirely (communityColumns),
// never shown as ***.
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { BackHeader } from "../../components/BackHeader";
import {
  CommunityComments,
  MemberAvatar,
} from "../../components/CommunityComments";
import {
  CommunityDisclaimer,
  ReturnValue,
  useSyncedLabel,
} from "../../components/CommunityParts";
import { CompanyLogo } from "../../components/CompanyLogo";
import {
  Button,
  Copy,
  Failure,
  Glass,
  LoadingStatus,
  Page,
  Skeleton,
} from "../../components/UI";
import { withSign } from "../../lib/format";
import { ApiError } from "../../lib/http";
import {
  communityColumns,
  getCommunityMember,
  holdingTicker,
  memberName,
  type CommunityHolding,
  type CommunityMember,
} from "../../lib/portfolioCommunity";
import { useTheme } from "../../lib/theme";
import { useResource } from "../../lib/useResource";
import { useAuth } from "../../state/Auth";
import { usePreferences } from "../../state/Preferences";

const usd = (value: number) =>
  `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** A member who left the community (or never joined) reads as 404, not as a failure. */
async function readMember(user: string, userId: string, signal: AbortSignal) {
  try {
    return await getCommunityMember(user, userId, signal);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

function optionLabel(holding: CommunityHolding) {
  const kind = holding.option_type ? holding.option_type.toUpperCase() : "";
  const strike = holding.strike_price != null ? `$${holding.strike_price}` : "";
  return [holding.expiration_date, strike, kind].filter(Boolean).join(" ");
}

function HoldingRow({
  holding,
  member,
  first,
}: {
  holding: CommunityHolding;
  member: CommunityMember;
  first: boolean;
}) {
  const t = useTheme();
  const option = holding.position_type === "option";
  const columns = communityColumns(
    member.visible,
    option ? "option" : "equity",
  );
  const ticker = holdingTicker(holding);
  const figures: [string, string, string?][] = [];
  if (columns.price && holding.price != null)
    figures.push([
      "价格",
      holding.price_source === "broker"
        ? `${usd(holding.price)} · 券商价`
        : usd(holding.price),
    ]);
  if (columns.cost && holding.average_purchase_price != null)
    figures.push(["成本", usd(holding.average_purchase_price)]);
  if (columns.units && holding.units != null)
    figures.push([
      option ? "合约数" : "股数",
      holding.units.toLocaleString("en-US"),
    ]);
  if (columns.value && holding.market_value != null)
    figures.push(["市值", usd(holding.market_value)]);
  if (columns.pnl && holding.open_pnl != null)
    figures.push([
      "总盈亏",
      withSign(holding.open_pnl, usd),
      holding.open_pnl > 0
        ? t.accent
        : holding.open_pnl < 0
          ? t.negative
          : undefined,
    ]);
  return (
    <View
      style={{
        paddingVertical: 12,
        gap: 8,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: t.border,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <CompanyLogo symbol={ticker} size={32} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Copy
              size={15}
              bold
              role="link"
              localize={false}
              onPress={() =>
                router.push({
                  pathname: "/stock/[symbol]",
                  params: { symbol: ticker },
                })
              }
            >
              {ticker}
            </Copy>
            {option && holding.is_short != null ? (
              <Copy size={12} muted>
                {holding.is_short ? "卖出" : "买入"}
              </Copy>
            ) : null}
          </View>
          <Copy size={12} muted lines={1} localize={false}>
            {option ? optionLabel(holding) : (holding.security_name ?? "")}
          </Copy>
        </View>
        <View style={{ alignItems: "flex-end", gap: 2 }}>
          {columns.return ? (
            <ReturnValue value={holding.return_percent} shared />
          ) : null}
          {columns.weight && holding.weight_percent != null ? (
            <Copy size={12} muted localize={false}>
              {`${holding.weight_percent.toFixed(1)}%`}
            </Copy>
          ) : null}
        </View>
      </View>
      {figures.length ? (
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            columnGap: 16,
            rowGap: 4,
          }}
        >
          {figures.map(([label, value, color]) => (
            <View key={label} style={{ flexDirection: "row", gap: 4 }}>
              <Copy size={12} muted>
                {label}
              </Copy>
              <Copy size={12} localize={false} color={color}>
                {value}
              </Copy>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function MemberDetail({
  member,
  user,
}: {
  member: CommunityMember;
  user: string;
}) {
  const { locale } = usePreferences();
  const synced = useSyncedLabel();
  const { visible } = member;
  const stats: [string, React.ReactNode][] = [
    [
      "收益率",
      <ReturnValue
        key="r"
        value={member.return_percent}
        shared={visible.return_percent}
        size={20}
      />,
    ],
  ];
  if (visible.positions_count && member.positions_count != null)
    stats.push([
      "持仓数量",
      <Copy key="n" size={20} bold localize={false}>
        {String(member.positions_count)}
      </Copy>,
    ]);
  if (visible.total_value && member.total_value != null)
    stats.push([
      "总市值（USD）",
      <Copy key="v" size={20} bold localize={false}>
        {usd(member.total_value)}
      </Copy>,
    ]);
  if (visible.total_pnl && member.total_pnl != null)
    stats.push([
      "总盈亏（USD）",
      <Copy key="p" size={20} bold localize={false}>
        {withSign(member.total_pnl, usd)}
      </Copy>,
    ]);
  const equities = member.holdings.filter(
    (holding) => holding.position_type !== "option",
  );
  const options = member.holdings.filter(
    (holding) => holding.position_type === "option",
  );
  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <MemberAvatar member={member} size={56} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Copy size={24} bold lines={1} localize={false}>
            {memberName(member, locale !== "en")}
          </Copy>
          <Copy size={14} muted localize={false}>
            {synced(member.last_synced_at)}
          </Copy>
        </View>
      </View>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          columnGap: 32,
          rowGap: 12,
        }}
      >
        {stats.map(([label, value]) => (
          <View key={label} style={{ gap: 4 }}>
            <Copy size={12} muted>
              {label}
            </Copy>
            {value}
          </View>
        ))}
      </View>
      {member.holdings.length === 0 ? (
        <Glass style={{ padding: 16 }}>
          <Copy size={14} muted>
            没有公开的持仓。
          </Copy>
        </Glass>
      ) : (
        <Glass style={{ paddingHorizontal: 16, paddingVertical: 4 }}>
          {[...equities, ...options].map((holding, index) => (
            <HoldingRow
              key={`${holding.symbol}-${holding.position_type}`}
              holding={holding}
              member={member}
              first={index === 0}
            />
          ))}
        </Glass>
      )}
      <CommunityComments user={user} ownerId={member.user_id} />
    </>
  );
}

export default function CommunityMemberScreen() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const user = useAuth().session!.user.id;
  const id = typeof userId === "string" ? userId : "";
  const member = useResource(`community-member:${user}:${id}`, (signal) =>
    readMember(user, id, signal),
  );
  return (
    <Page
      floatingHeader={<BackHeader />}
      title="社区"
      hideTitle
      onRefresh={member.refresh}
      refreshing={member.loading && !!member.data}
    >
      {member.data ? (
        <MemberDetail member={member.data} user={user} />
      ) : member.data === null ? (
        <Glass style={{ padding: 16, gap: 12, alignItems: "flex-start" }}>
          <Copy size={14} muted>
            该用户没有在社区分享持仓。
          </Copy>
          <Button onPress={() => router.navigate("/community")}>
            返回社区
          </Button>
        </Glass>
      ) : member.loading ? (
        <LoadingStatus label="正在加载持仓">
          <Skeleton width={200} height={56} />
          <Skeleton height={240} radius={16} />
        </LoadingStatus>
      ) : (
        <Failure message="持仓加载失败。" retry={member.refresh} />
      )}
      <CommunityDisclaimer />
    </Page>
  );
}
