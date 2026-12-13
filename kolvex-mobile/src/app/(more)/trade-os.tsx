import AsyncStorage from "@react-native-async-storage/async-storage";
import { useState, useEffect } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { Page, Button, Copy } from "../../components/UI";
import { Filters } from "../../components/Content";
import { useAuth } from "../../state/Auth";
import { type Signal, type TradingAccount } from "../../lib/tradeOs";
import { Status, useTrade, row } from "../../components/trade/Shared";
import { Today, StrategyView } from "../../components/trade/Today";
import { Plans } from "../../components/trade/Plans";
import { Accounts, Journal, Stats } from "../../components/trade/Accounts";

export default function TradeOS() {
  const params = useLocalSearchParams<Signal & { view?: string }>();
  const user = useAuth().session?.user.id;
  return <Workspace key={user + JSON.stringify(params)} params={params} />;
}
function Workspace({ params }: { params: Signal & { view?: string } }) {
  const accounts = useTrade<TradingAccount[]>("/accounts");
  const key = "trade-os:account:" + useAuth().session?.user.id;
  const [selected, select] = useState<string>();
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(key)
      .catch(() => null)
      .then((id) => {
        if (active) select((current) => current ?? id ?? "");
      });
    return () => {
      active = false;
    };
  }, [key]);
  function setSelected(id: string) {
    select(id);
    void AsyncStorage.setItem(key, id).catch(() => {});
  }
  const account =
    selected === undefined
      ? undefined
      : (accounts.data?.find((a) => a.id === selected) ?? accounts.data?.[0]);
  const [view, setView] = useState(
    params.view === "journal" || params.view === "analytics"
      ? "trades"
      : params.view &&
          ["settings", "strategies", "trades"].includes(params.view)
        ? params.view
        : "today",
  );
  const [tab, setTab] = useState(
    params.view === "journal" || params.view === "analytics"
      ? params.view
      : "plans",
  );
  const [signal, setSignal] = useState<Signal | null>(
    params.symbol ? params : null,
  );
  const settings = () => setView("settings");
  function create(s: Signal) {
    setSignal(s);
    setTab("plans");
    setView("trades");
  }
  return (
    <Page
      title="Trade OS"
      badge="Beta"
      scrollKey={view + tab}
      actions={
        <Button size="sm" selected={view === "settings"} onPress={settings}>
          账户设置
        </Button>
      }
    >
      <View style={{ ...row, justifyContent: "space-between" }}>
        <Filters
          values={[
            ["today", "今天"],
            ["trades", "交易"],
            ["strategies", "策略"],
          ]}
          value={view}
          onChange={setView}
        />
        {view !== "strategies" && accounts.data && account && (
          <View style={{ maxWidth: "100%" }}>
            <Filters
              size="sm"
              values={accounts.data.map((a) => [a.id, a.account_name])}
              value={account.id}
              onChange={setSelected}
            />
          </View>
        )}
      </View>
      <Status request={accounts} />
      {accounts.data?.length === 0 &&
        view !== "settings" &&
        view !== "strategies" && (
          <Button onPress={settings}>创建交易账户</Button>
        )}
      <View key={account?.id} style={{ gap: 20 }}>
        {view === "today" && <Today account={account} create={create} />}
        {view === "strategies" && <StrategyView />}
        {view === "settings" && (
          <Accounts
            account={account}
            created={(id) => {
              setSelected(id);
              accounts.refresh();
            }}
          />
        )}
        {view === "trades" && account && (
          <>
            <View style={{ ...row, justifyContent: "space-between" }}>
              <Filters
                size="sm"
                values={[
                  ["plans", "计划"],
                  ["journal", "复盘"],
                  ["analytics", "统计"],
                ]}
                value={tab}
                onChange={setTab}
              />
              <View style={row}>
                <Button size="sm" onPress={settings}>
                  导入成交
                </Button>
                {tab === "plans" && (
                  <Button
                    size="sm"
                    variant="primary"
                    block={false}
                    onPress={() => setSignal(signal ? null : {})}
                  >
                    {signal ? "收起" : "新建计划"}
                  </Button>
                )}
              </View>
            </View>
            {tab === "plans" && (
              <Plans
                account={account}
                signal={signal}
                close={() => setSignal(null)}
              />
            )}
            {tab === "journal" && <Journal id={account.id} />}
            {tab === "analytics" && <Stats id={account.id} />}
          </>
        )}
      </View>
      <Copy muted size={12}>
        Trade OS 不会替你下单。每笔计划都需单独审批。
      </Copy>
    </Page>
  );
}
