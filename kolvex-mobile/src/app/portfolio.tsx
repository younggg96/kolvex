import { useState } from "react";
import { View } from "react-native";
import { SymbolView } from "expo-symbols";
import { Redirect } from "expo-router";
import { portfolioEnabled } from "../lib/productFeatures";
import { useAuth } from "../state/Auth";
import { usePreferences } from "../state/Preferences";
import { useDesktop } from "../lib/layout";
import { useText } from "../lib/i18n";
import { useTheme } from "../lib/theme";
import { useMutation } from "../lib/useMutation";
import { apiRequest } from "../lib/http";
import { useResource } from "../lib/useResource";
import { holdings } from "../lib/contentApi";
import { groupSymbol } from "../lib/positionManagement";
import { AuthGate, ResourceState, Filters } from "../components/Content";
import { BackHeader } from "../components/BackHeader";
import { ActionMenu } from "../components/DesktopControls";
import { Page, Button, Empty, Copy, Skeleton } from "../components/UI";
import { Allocation, Overview } from "../components/portfolio/Overview";
import { Changes } from "../components/portfolio/Changes";
import {
  AccountCard,
  Transactions,
  type Sparklines,
} from "../components/portfolio/Holdings";
import { Manage, type Action } from "../components/portfolio/Manage";
import { Plan } from "../components/portfolio/Plan";
import { Insights } from "../components/portfolio/Insights";
import { Valuation } from "../components/portfolio/Valuation";
import { heldStocks } from "../lib/holdingValuation";
import { useNow } from "../lib/useNow";

export default function Portfolio() {
  if (!portfolioEnabled) return <Redirect href="/" />;
  return (
    <AuthGate title="投资组合" skeleton={<Skeleton height={180} />}>
      <Positions />
    </AuthGate>
  );
}

/** How long ago something happened, in the largest whole unit. */
function ago(time: number, now: number) {
  const minutes = Math.floor((now - time) / 60_000);
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} 小时前` : `${Math.floor(hours / 24)} 天前`;
}

/** Every held ticker's intraday line in one request; the backend takes 60 at a time. */
async function loadSparklines(symbols: string[], signal: AbortSignal) {
  const lines: Sparklines = {};
  for (let i = 0; i < symbols.length; i += 60) {
    const { data } = await apiRequest<{ data?: Sparklines }>(
      `/market/sparklines?interval=5m&symbols=${encodeURIComponent(symbols.slice(i, i + 60).join(","))}`,
      { signal },
    );
    Object.assign(lines, data);
  }
  return { lines, at: Date.now() };
}

function Positions() {
  const now = useNow();
  const user = useAuth().session!.user.id;
  const text = useText();
  const { locale } = usePreferences();
  const updated = (when: string) =>
    locale === "en" ? `Updated ${when}` : `${when}更新`;
  const t = useTheme();
  const resource = useResource(
    "holdings:" + user,
    (signal) => holdings(user, signal),
    30000,
  );
  const [revision, bump] = useState(0);
  const [tab, choose] = useState("holdings");
  const [action, open] = useState<Action>();
  const [missing, warn] = useState<string[]>([]);
  const sync = useMutation();
  const desktop = useDesktop();
  const data = resource.data;
  const accounts = data?.accounts ?? [];
  const positions = accounts.flatMap((a) => a.portfolio_positions ?? []);
  const symbols = [
    ...new Set(
      positions.map((p) => groupSymbol(p).toUpperCase()).filter(Boolean),
    ),
  ].sort();
  const sparklines = useResource(
    `sparklines:${symbols.join(",")}:${revision}`,
    (signal) => loadSparklines(symbols, signal),
    20000,
  );
  const tickers = [
    ...new Set(
      positions
        .filter((p) => p.position_type !== "option")
        .map((p) => p.symbol.trim().toUpperCase()),
    ),
  ];
  const plaid = accounts.some((a) => a.source === "plaid");
  const manual = accounts.some((a) => a.source === "manual");
  const valuationStocks = heldStocks(accounts);
  const view =
    (tab === "transactions" && !plaid) ||
    (tab === "valuation" && !valuationStocks.length)
      ? "holdings"
      : tab;
  const busy = sync.busy || resource.loading;
  function reload() {
    resource.refresh();
    bump((n) => n + 1);
  }
  /** As on the Web: ask the broker for fresh holdings; manual imports have none to ask. */
  function refresh() {
    if (!plaid) return reload();
    void sync.run(async (signal) => {
      const result = await apiRequest<{ success: boolean }>("/plaid/sync", {
        method: "POST",
        signal,
        authenticated: true,
        expectedUser: user,
        timeout: 60000,
      });
      if (!result.success)
        throw new Error("操作未确认，请刷新后核对，勿重复提交。");
      reload();
    });
  }
  const controls = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      {desktop && !!data && (
        <Copy size={12} muted localize={false}>
          {data.last_synced_at
            ? updated(text(ago(Date.parse(data.last_synced_at), now)))
            : text("尚未同步")}
        </Copy>
      )}
      <Button
        size="sm"
        disabled={busy}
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
        onPress={refresh}
      >
        {sync.busy ? "正在同步" : "刷新"}
      </Button>
      <ActionMenu
        label="设置"
        icon={{ ios: "slider.horizontal.3", android: "tune", web: "tune" }}
        items={[
          {
            label: manual ? "重新导入持仓" : "手动导入持仓",
            icon: {
              ios: "square.and.arrow.down",
              android: "input",
              web: "input",
            },
            onPress: () => open("import"),
          },
          ...(positions.length
            ? [
                {
                  label: "导出持仓",
                  icon: {
                    ios: "square.and.arrow.up",
                    android: "download",
                    web: "download",
                  } as const,
                  onPress: () => open("export"),
                },
              ]
            : []),
          ...(manual
            ? [
                {
                  label: "清除手动导入",
                  icon: {
                    ios: "trash",
                    android: "delete",
                    web: "delete",
                  } as const,
                  danger: true,
                  onPress: () => open("clear"),
                },
              ]
            : []),
        ]}
      />
    </View>
  );
  return (
    <Page
      title={desktop ? "投资组合" : "我的持仓组合"}
      hideTitle={desktop}
      floatingHeader={desktop ? undefined : <BackHeader />}
      refreshing={resource.loading && !!data}
      onRefresh={reload}
      actions={desktop ? undefined : controls}
    >
      {desktop && (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <Copy size={18} bold>
            我的持仓组合
          </Copy>
          {controls}
        </View>
      )}
      {!!sync.error && <Copy>{sync.error}</Copy>}
      {!!missing.length && <Copy muted>未取得报价 · {missing.join(", ")}</Copy>}
      <ResourceState resource={resource} skeleton={<Skeleton height={180} />} />
      {data && !accounts.length && (
        <Empty
          title="暂无持仓"
          message="可手动导入持仓，或在网页版连接券商后刷新。"
        />
      )}
      {!!accounts.length && data && (
        <>
          <Overview data={data} revision={revision} />
          <Changes tickers={tickers} revision={revision} />
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 16,
            }}
          >
            <View style={{ flexShrink: 1 }}>
              <Filters
                value={view}
                values={[
                  ["holdings", "持仓"],
                  ...(valuationStocks.length
                    ? [["valuation", "估值"] as const]
                    : []),
                  ["plan", "仓位管理"],
                  ...(plaid ? [["transactions", "交易记录"] as const] : []),
                  ["ai", "AI 洞察"],
                ]}
                onChange={choose}
              />
            </View>
            {desktop && !!sparklines.data && (
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
              >
                <SymbolView
                  name={{ ios: "clock", android: "schedule", web: "schedule" }}
                  size={12}
                  tintColor={t.secondary}
                />
                <Copy size={12} muted>
                  {ago(sparklines.data.at, now)}
                </Copy>
              </View>
            )}
          </View>
          {view === "holdings" &&
            accounts.map((a) => (
              <AccountCard
                key={a.id}
                account={a}
                sparklines={sparklines.data?.lines ?? {}}
                remove={() => open(a)}
              />
            ))}
          {view === "valuation" && (
            <Valuation stocks={valuationStocks} revision={revision} />
          )}
          {view === "plan" && (
            <>
              <Plan accounts={accounts} />
              <Allocation positions={positions} />
            </>
          )}
          {view === "transactions" && <Transactions revision={revision} />}
          {view === "ai" && <Insights />}
        </>
      )}
      {!!action && (
        <Manage
          action={action}
          accounts={accounts}
          close={() => open(undefined)}
          updated={(symbols) => {
            open(undefined);
            warn(symbols);
            choose("holdings");
            reload();
          }}
        />
      )}
    </Page>
  );
}
