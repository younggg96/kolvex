import { useState } from "react";
import { View } from "react-native";
import { Redirect } from "expo-router";
import { portfolioEnabled } from "../lib/productFeatures";
import { useAuth } from "../state/Auth";
import { useDesktop } from "../lib/layout";
import { useMutation } from "../lib/useMutation";
import { apiRequest } from "../lib/http";
import { useResource } from "../lib/useResource";
import { holdings } from "../lib/contentApi";
import { AuthGate, ResourceState, Filters } from "../components/Content";
import { BackHeader } from "../components/BackHeader";
import { Page, Button, Empty, Copy, Skeleton } from "../components/UI";
import { Overview } from "../components/portfolio/Overview";
import { AccountCard, Transactions } from "../components/portfolio/Holdings";
import { Manage, type Action } from "../components/portfolio/Manage";
import { Plan } from "../components/portfolio/Plan";
import { Insights } from "../components/portfolio/Insights";
import { line } from "../components/portfolio/Shared";

export default function Portfolio() {
  if (!portfolioEnabled) return <Redirect href="/" />;
  return (
    <AuthGate title="投资组合" skeleton={<Skeleton height={180} />}>
      <Positions />
    </AuthGate>
  );
}
function Positions() {
  const user = useAuth().session!.user.id;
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
  const plaid = accounts.some((a) => a.source === "plaid");
  const manual = accounts.some((a) => a.source === "manual");
  const view = tab === "transactions" && !plaid ? "holdings" : tab;
  function refresh() {
    resource.refresh();
    bump((n) => n + 1);
  }
  return (
    <Page
      title="投资组合"
      floatingHeader={desktop ? undefined : <BackHeader />}
      refreshing={resource.loading && !!data}
      onRefresh={refresh}
      actions={
        <Button size="sm" disabled={resource.loading} onPress={refresh}>
          刷新
        </Button>
      }
    >
      <View style={line}>
        <Button size="sm" onPress={() => open("import")}>
          手动导入
        </Button>
        {manual && (
          <Button size="sm" onPress={() => open("clear")}>
            清空手动持仓
          </Button>
        )}
        {accounts.some((a) => a.portfolio_positions?.length) && (
          <Button size="sm" onPress={() => open("export")}>
            导出持仓
          </Button>
        )}
        {plaid && (
          <Button
            size="sm"
            disabled={sync.busy || resource.loading}
            onPress={() =>
              sync.run(async (signal) => {
                const result = await apiRequest<{ success: boolean }>(
                  "/plaid/sync",
                  {
                    method: "POST",
                    signal,
                    authenticated: true,
                    expectedUser: user,
                    timeout: 60000,
                  },
                );
                if (!result.success)
                  throw new Error("操作未确认，请刷新后核对，勿重复提交。");
                refresh();
              })
            }
          >
            {sync.busy ? "正在同步" : "同步券商"}
          </Button>
        )}
      </View>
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
          <Filters
            value={view}
            values={[
              ["holdings", "持仓"],
              ["plan", "仓位管理"],
              ...(plaid ? [["transactions", "交易记录"] as const] : []),
              ["ai", "AI 洞察"],
            ]}
            onChange={choose}
          />
          {view === "holdings" &&
            accounts.map((a) => (
              <AccountCard key={a.id} account={a} remove={() => open(a)} />
            ))}
          {view === "plan" && <Plan accounts={accounts} />}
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
            refresh();
          }}
        />
      )}
    </Page>
  );
}
