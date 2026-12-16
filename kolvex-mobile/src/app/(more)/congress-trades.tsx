import { useEffect, useState } from "react";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import { SymbolView } from "expo-symbols";
import { router, useLocalSearchParams } from "expo-router";
import { AuthGate, Field, Pager } from "../../components/Content";
import { Note, SecState, useFormat } from "../../components/SecResearch";
import { CardsSkeleton } from "../../components/Skeletons";
import { CompanyLogo } from "../../components/CompanyLogo";
import { SelectMenu, ToolbarSearch } from "../../components/DesktopControls";
import { OptionGroup, OptionSheet } from "../../components/OptionSheet";
import { Copy, Glass, Page, phone, styles } from "../../components/UI";
import {
  CONGRESS_TICKER,
  cleanAssetName,
  congressTrades,
  type CongressTrade,
} from "../../lib/congressApi";
import { useText } from "../../lib/i18n";
import { useDesktop } from "../../lib/layout";
import { safeExternal } from "../../lib/links";
import { useTheme } from "../../lib/theme";
import { useResource } from "../../lib/useResource";
import { useAuth } from "../../state/Auth";

const skeleton = (
  <CardsSkeleton
    count={5}
    lines={[
      { size: 16, width: "30%" },
      { size: 12, width: "70%" },
      { size: 14, width: "55%" },
      { size: 12, width: "45%" },
    ]}
  />
);
const SIDES = { buy: "买入", sell: "卖出", exchange: "交换", other: "其他" };
const CHAMBERS = { house: "众议院", senate: "参议院" };

export default function CongressTradesScreen() {
  const { ticker, member } = useLocalSearchParams<{
    ticker?: string;
    member?: string;
  }>();
  const initial =
    typeof ticker === "string" && CONGRESS_TICKER.test(ticker)
      ? ticker.toUpperCase()
      : "";
  const initialMember = typeof member === "string" ? member.slice(0, 100) : "";
  return (
    <AuthGate title="国会议员交易" skeleton={skeleton}>
      <Trades
        key={`${initial}:${initialMember}`}
        initialTicker={initial}
        initialMember={initialMember}
      />
    </AuthGate>
  );
}

type Filter = {
  ticker: string;
  member: string;
  chamber: string;
  direction: string;
};

function query({ ticker, member, chamber, direction }: Filter) {
  const params = new URLSearchParams();
  if (ticker) params.set("ticker", ticker);
  if (member.trim()) params.set("member", member.trim());
  if (chamber !== "all") params.set("chamber", chamber);
  if (direction !== "all") params.set("direction", direction);
  return params.toString();
}

function Trades({
  initialTicker,
  initialMember,
}: {
  initialTicker: string;
  initialMember: string;
}) {
  const t = useTheme();
  const user = useAuth().session!.user.id;
  // What the list shows; chamber, side and member apply as soon as they change.
  const [filter, setFilter] = useState<Filter>({
    ticker: initialTicker,
    member: initialMember,
    chamber: "all",
    direction: "all",
  });
  const [page, setPage] = useState(1);
  const [member, setMember] = useState("");
  const [open, setOpen] = useState(false);
  const desktop = useDesktop();
  // The desktop toolbar's search fields apply once typing settles, as on the Web.
  const [draft, setDraft] = useState({
    ticker: initialTicker,
    member: initialMember,
  });
  const draftTicker = draft.ticker.trim();
  const invalidTicker = !!draftTicker && !CONGRESS_TICKER.test(draftTicker);
  useEffect(() => {
    if (!desktop) return;
    const timer = setTimeout(() => {
      const next = {
        ticker: invalidTicker ? "" : draftTicker.toUpperCase(),
        member: draft.member.trim(),
      };
      setFilter((old) =>
        old.ticker === next.ticker && old.member === next.member
          ? old
          : { ...old, ...next },
      );
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [desktop, draftTicker, draft.member, invalidTicker]);
  const applied = query(filter);
  const resource = useResource(
    `congress:${applied}:${page}:${user}`,
    (signal) => congressTrades(applied, page, user, signal),
    15_000,
  );
  const rows = resource.data?.trades ?? [];
  const filtered =
    filter.chamber !== "all" ||
    filter.direction !== "all" ||
    !!filter.member.trim();

  function apply(next: Partial<Filter>) {
    setFilter((old) => ({ ...old, ...next }));
    setPage(1);
  }

  return (
    <Page
      title="国会议员交易"
      actions={
        desktop ? undefined : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="筛选交易"
            onPress={() => {
              setMember(filter.member);
              setOpen(true);
            }}
            hitSlop={4}
            style={({ pressed }) => ({ opacity: pressed ? 0.65 : 1 })}
          >
            <Glass
              style={{
                width: phone(40),
                height: phone(40),
                borderRadius: phone(20),
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <SymbolView
                name={{
                  ios: "line.3.horizontal.decrease",
                  android: "filter_list",
                  web: "filter_list",
                }}
                size={phone(16)}
                tintColor={t.text}
              />
            </Glass>
            {filtered && (
              <View
                style={{
                  position: "absolute",
                  top: 2,
                  right: 2,
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: t.accent,
                }}
              />
            )}
          </Pressable>
        )
      }
      onRefresh={resource.refresh}
      refreshing={resource.loading && !!resource.data}
    >
      {!desktop && !!filter.ticker && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`移除股票筛选 ${filter.ticker}`}
          onPress={() => apply({ ticker: "" })}
          hitSlop={6}
          style={({ pressed }) => ({
            alignSelf: "flex-start",
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            minHeight: phone(36),
            paddingLeft: 4,
            paddingRight: 12,
            borderRadius: 999,
            backgroundColor: t.wash,
            opacity: pressed ? 0.65 : 1,
          })}
        >
          <CompanyLogo symbol={filter.ticker} size={phone(28)} />
          <Copy size={14} bold localize={false}>
            {filter.ticker}
          </Copy>
          <SymbolView
            name={{ ios: "xmark", android: "close", web: "close" }}
            size={phone(11)}
            tintColor={t.secondary}
          />
        </Pressable>
      )}
      {desktop ? (
        <Glass clear style={{ padding: 0, overflow: "hidden" }}>
          <View
            accessibilityRole="toolbar"
            accessibilityLabel="筛选交易"
            style={{ flexDirection: "row", gap: 8, padding: 16 }}
          >
            <View style={{ width: 176 }}>
              <ToolbarSearch
                value={draft.ticker}
                onChange={(ticker) => setDraft((old) => ({ ...old, ticker }))}
                placeholder="股票代码"
                invalid={invalidTicker}
                characters
                maxLength={20}
              />
            </View>
            <View style={{ flex: 1 }}>
              <ToolbarSearch
                value={draft.member}
                onChange={(value) =>
                  setDraft((old) => ({ ...old, member: value }))
                }
                placeholder="议员姓名"
                maxLength={100}
              />
            </View>
            <View style={{ width: 144 }}>
              <SelectMenu
                label="议院"
                value={filter.chamber}
                options={[
                  ["all", "参众两院"],
                  ["house", "众议院"],
                  ["senate", "参议院"],
                ]}
                onChange={(chamber) => apply({ chamber })}
              />
            </View>
            <View style={{ width: 144 }}>
              <SelectMenu
                label="交易类型"
                value={filter.direction}
                options={[
                  ["all", "全部交易"],
                  ["buy", "买入"],
                  ["sell", "卖出"],
                  ["exchange", "交换"],
                  ["other", "其他"],
                ]}
                onChange={(direction) => apply({ direction })}
              />
            </View>
          </View>
          {invalidTicker && (
            <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
              <Copy size={13} color={t.negative}>
                请输入有效的股票代码。
              </Copy>
            </View>
          )}
          <View style={{ borderTopWidth: 1, borderColor: t.border }}>
            {rows.length > 0 ? (
              <>
                <TableHeader />
                {rows.map((row, index) => (
                  <TableRow
                    key={row.id}
                    row={row}
                    last={index === rows.length - 1}
                  />
                ))}
              </>
            ) : (
              <View style={{ padding: 16 }}>
                <SecState
                  resource={resource}
                  skeleton={skeleton}
                  empty={!rows.length}
                  emptyText={
                    resource.data?.synced
                      ? "没有符合条件的披露记录。"
                      : "国会交易披露数据尚未导入。"
                  }
                  errorText="暂时无法加载国会交易，请重试。"
                />
              </View>
            )}
          </View>
        </Glass>
      ) : (
        <>
          <SecState
            resource={resource}
            skeleton={skeleton}
            empty={!rows.length}
            emptyText={
              resource.data?.synced
                ? "没有符合条件的披露记录。"
                : "国会交易披露数据尚未导入。"
            }
            errorText="暂时无法加载国会交易，请重试。"
          />
          {rows.length > 0 && (
            <Glass clear style={{ paddingHorizontal: 16 }}>
              {rows.map((row, index) => (
                <TradeRow key={row.id} row={row} first={index === 0} />
              ))}
            </Glass>
          )}
        </>
      )}
      {(page > 1 || !!resource.data?.has_more) && (
        <Pager
          page={page}
          hasMore={!!resource.data?.has_more}
          loading={resource.loading}
          onChange={setPage}
        />
      )}
      <View style={{ flexDirection: "row", gap: 16 }}>
        <ExternalLink
          url="https://disclosures-clerk.house.gov/FinancialDisclosure"
          label="众议院披露"
        />
        <ExternalLink
          url="https://efdsearch.senate.gov/search/"
          label="参议院披露"
        />
      </View>
      <OptionSheet
        title="筛选交易"
        visible={open}
        onClose={() => {
          if (member.trim() !== filter.member) apply({ member: member.trim() });
          setOpen(false);
        }}
        onReset={
          filtered
            ? () => {
                setMember("");
                apply({ member: "", chamber: "all", direction: "all" });
              }
            : undefined
        }
      >
        <OptionGroup
          label="议院"
          options={[
            ["all", "全部"],
            ["house", "众议院"],
            ["senate", "参议院"],
          ]}
          value={filter.chamber}
          onChange={(chamber) => apply({ chamber })}
        />
        <OptionGroup
          label="交易类型"
          options={[
            ["all", "全部"],
            ["buy", "买入"],
            ["sell", "卖出"],
            ["exchange", "交换"],
            ["other", "其他"],
          ]}
          value={filter.direction}
          onChange={(direction) => apply({ direction })}
        />
        <Field
          label="议员姓名"
          placeholder="例如 Nancy Pelosi"
          value={member}
          maxLength={100}
          autoCorrect={false}
          textContentType="name"
          returnKeyType="done"
          onSubmitEditing={() => apply({ member: member.trim() })}
          onChangeText={setMember}
        />
      </OptionSheet>
    </Page>
  );
}

function TradeRow({ row, first }: { row: CongressTrade; first: boolean }) {
  const t = useTheme();
  const text = useText();
  const f = useFormat();
  const ticker = row.ticker?.toUpperCase();
  const tickerValid = !!ticker && CONGRESS_TICKER.test(ticker);
  const color =
    row.direction === "buy"
      ? t.accent
      : row.direction === "sell"
        ? t.negative
        : t.secondary;
  return (
    <Pressable
      accessibilityRole={tickerValid ? "link" : undefined}
      disabled={!tickerValid}
      onPress={() => router.push(`/stock/${encodeURIComponent(ticker!)}`)}
      style={({ pressed }) => ({
        flexDirection: "row",
        gap: 12,
        paddingVertical: 14,
        borderTopWidth: first ? 0 : StyleSheet.hairlineWidth,
        borderColor: t.border,
        opacity: pressed ? 0.65 : 1,
      })}
    >
      {ticker ? (
        <CompanyLogo symbol={ticker} size={phone(36)} />
      ) : (
        <View style={{ width: phone(36) }} />
      )}
      <View style={{ flex: 1, gap: 4 }}>
        <View style={styles.row}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Copy size={16} bold localize={false}>
              {ticker || "证券"}
            </Copy>
            <View
              style={{
                borderRadius: 999,
                paddingHorizontal: 8,
                paddingVertical: 2,
                backgroundColor: t.wash,
              }}
            >
              <Copy size={12} bold color={color}>
                {SIDES[row.direction]}
              </Copy>
            </View>
          </View>
          <Copy size={14} bold localize={false}>
            {row.amount_range ?? "—"}
          </Copy>
        </View>
        <Copy size={13} lines={1} localize={false}>
          {row.member_name}
          {row.chamber ? ` · ${text(CHAMBERS[row.chamber])}` : ""}
        </Copy>
        <View style={styles.row}>
          <Copy size={12} muted>
            {`交易 ${f.date(row.trade_date)} · 申报 ${f.date(row.filed_date)}`}
          </Copy>
          {!!row.source_url && (
            <ExternalLink url={row.source_url} label="原文" />
          )}
        </View>
      </View>
    </Pressable>
  );
}

/** The Web's desktop table: security, member, side, range, dates, source. */
const COLUMNS = {
  security: { flex: 3, minWidth: 220 },
  member: { flex: 2, minWidth: 150 },
  side: { width: 88 },
  range: { flex: 1.6, minWidth: 160, alignItems: "flex-end" as const },
  traded: { width: 140, alignItems: "flex-end" as const },
  filed: { width: 140, alignItems: "flex-end" as const },
  source: { width: 72, alignItems: "flex-end" as const },
};
const CELL = { paddingHorizontal: 12, justifyContent: "center" as const };

function TableHeader() {
  const t = useTheme();
  const head = (key: keyof typeof COLUMNS, label: string) => (
    <View style={[CELL, COLUMNS[key]]}>
      <Copy size={12} muted>
        {label}
      </Copy>
    </View>
  );
  return (
    <View
      style={{
        flexDirection: "row",
        paddingHorizontal: 4,
        paddingVertical: 12,
        borderBottomWidth: 1,
        borderColor: t.border,
      }}
    >
      {head("security", "证券")}
      {head("member", "议员")}
      {head("side", "交易类型")}
      {head("range", "申报金额区间（美元）")}
      {head("traded", "交易日")}
      {head("filed", "申报日")}
      {head("source", "来源")}
    </View>
  );
}

function TableRow({ row, last }: { row: CongressTrade; last: boolean }) {
  const t = useTheme();
  const f = useFormat();
  const ticker = row.ticker?.toUpperCase() || null;
  const tickerValid = !!ticker && CONGRESS_TICKER.test(ticker);
  const cleaned = row.asset_name ? cleanAssetName(row.asset_name) : "";
  const asset = cleaned && cleaned.toUpperCase() !== ticker ? cleaned : "";
  const safe = row.source_url ? safeExternal(row.source_url) : null;
  const color =
    row.direction === "buy"
      ? t.accent
      : row.direction === "sell"
        ? t.negative
        : t.text;
  return (
    <Pressable
      accessibilityRole={tickerValid ? "link" : undefined}
      disabled={!tickerValid}
      onPress={() => router.push(`/stock/${encodeURIComponent(ticker!)}`)}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        minHeight: 60,
        paddingHorizontal: 4,
        paddingVertical: 12,
        borderBottomWidth: last ? 0 : 1,
        borderColor: t.border,
        backgroundColor: pressed ? t.wash : "transparent",
      })}
    >
      <View style={[CELL, COLUMNS.security, { flexDirection: "row", gap: 12 }]}>
        {tickerValid ? (
          <CompanyLogo symbol={ticker!} size={32} />
        ) : (
          <View
            style={{
              width: 32,
              height: 32,
              borderRadius: 16,
              backgroundColor: t.wash,
            }}
          />
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Copy size={14} bold lines={1} localize={!ticker && !asset}>
            {ticker ?? (asset || "证券")}
          </Copy>
          {!!ticker && !!asset && (
            <Copy size={12} muted lines={1} localize={false}>
              {asset}
            </Copy>
          )}
        </View>
      </View>
      <View style={[CELL, COLUMNS.member]}>
        <Copy size={14} lines={1} localize={false}>
          {row.member_name}
        </Copy>
        {!!row.chamber && (
          <Copy size={12} muted>
            {CHAMBERS[row.chamber]}
          </Copy>
        )}
      </View>
      <View style={[CELL, COLUMNS.side]}>
        <Copy size={14} bold color={color}>
          {SIDES[row.direction]}
        </Copy>
      </View>
      <View style={[CELL, COLUMNS.range]}>
        <Copy size={14} localize={false}>
          {row.amount_range ?? "—"}
        </Copy>
      </View>
      <View style={[CELL, COLUMNS.traded]}>
        <Copy size={14} localize={false}>
          {f.date(row.trade_date)}
        </Copy>
      </View>
      <View style={[CELL, COLUMNS.filed]}>
        <Copy size={14} muted localize={false}>
          {f.date(row.filed_date)}
        </Copy>
      </View>
      <View style={[CELL, COLUMNS.source]}>
        {safe ? (
          <SourceLink url={safe} member={row.member_name} />
        ) : (
          <Copy size={14} muted>
            —
          </Copy>
        )}
      </View>
    </Pressable>
  );
}

function SourceLink({ url, member }: { url: string; member: string }) {
  const t = useTheme();
  const [failed, setFailed] = useState(false);
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`查看${member}的原始申报`}
      hitSlop={8}
      onPress={() => void Linking.openURL(url).catch(() => setFailed(true))}
      style={{ flexDirection: "row", alignItems: "center", gap: 2 }}
    >
      <Copy size={14} color={failed ? t.negative : t.secondary}>
        原文
      </Copy>
      <SymbolView
        name={{
          ios: "arrow.up.right",
          android: "north_east",
          web: "north_east",
        }}
        size={11}
        tintColor={failed ? t.negative : t.secondary}
      />
    </Pressable>
  );
}

function ExternalLink({ url, label }: { url: string; label: string }) {
  const t = useTheme();
  const [failed, setFailed] = useState(false);
  const safe = safeExternal(url);
  if (!safe) return null;
  return (
    <Copy
      size={12}
      role="link"
      color={failed ? t.negative : t.accent}
      onPress={() => void Linking.openURL(safe).catch(() => setFailed(true))}
    >
      {label}
    </Copy>
  );
}
