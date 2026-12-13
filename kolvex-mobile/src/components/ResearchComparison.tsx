import { useState } from "react";
import { Linking, Modal, Pressable, ScrollView, View } from "react-native";
import type { AnswerCheck } from "../lib/contentTypes";
import {
  getRun,
  type ResearchRun,
  type WorkspaceDetail,
} from "../lib/researchWorkspaceApi";
import { compareResearchRuns } from "../lib/researchRunComparison";
import { useResource } from "../lib/useResource";
import { useTheme } from "../lib/theme";
import { usePreferences } from "../state/Preferences";
import { useText } from "../lib/i18n";
import { Button, Copy } from "./UI";
import { TextBody } from "./Content";
import { formatRunTime, StanceText, TOOL_NAMES } from "./Workspace";

export function AnswerCheckNote({ check }: { check?: AnswerCheck | null }) {
  const [open, setOpen] = useState(false);
  const t = useTheme();
  const text = useText();
  const { locale } = usePreferences();
  if (!check || (!check.matched && !check.mismatch && !check.data_gaps?.length))
    return null;
  return (
    <View style={{ gap: 6 }}>
      {!!(check.matched || check.mismatch) && (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen(!open)}
          hitSlop={5}
        >
          <Copy
            size={13}
            color={check.mismatch ? t.warning : t.secondary}
            localize={false}
          >
            {check.mismatch ? text("数字与来源不符") : text("数字已核对")} ·{" "}
            {check.mismatch || check.matched} {open ? "⌃" : "⌄"}
          </Copy>
        </Pressable>
      )}
      {open &&
        check.claims
          .filter((c) => c.status === (check.mismatch ? "mismatch" : "matched"))
          .map((c, i) => (
            <Copy key={i} size={13} muted localize={false}>
              {c.text}
              {c.expected
                ? ` · ${text("来源数据")} ${c.expected.label} ${c.expected.value.toLocaleString(locale === "en" ? "en-US" : "zh-CN", { maximumFractionDigits: 4 })}`
                : ""}
            </Copy>
          ))}
      {open && check.unverified > 0 && (
        <Copy size={13} muted localize={false}>
          {text("未核实")} · {check.unverified}
        </Copy>
      )}
      {check.data_gaps?.map(({ tool, kind }, i) => (
        <Copy key={i} size={13} muted localize={false}>
          {TOOL_NAMES[tool] ? text(TOOL_NAMES[tool]) : tool} ·{" "}
          {kind === "no_data" ? text("暂无数据") : text("数据暂不可用")}
        </Copy>
      ))}
    </View>
  );
}

type Props = { current: ResearchRun; detail: WorkspaceDetail; user: string };
export function ResearchComparison({ current, detail, user }: Props) {
  const [choice, choose] = useState("");
  const t = useTheme();
  const { locale } = usePreferences();
  const available = detail.runs.filter(
    (item) =>
      item.id !== current.id &&
      Date.parse(item.started_at) < Date.parse(current.started_at) &&
      ["completed", "partial"].includes(item.status),
  );
  if (
    !current.synthesis ||
    !available.length ||
    !["completed", "partial"].includes(current.status)
  )
    return null;
  const close = () => choose("");
  return (
    <>
      <Button size="sm" onPress={() => choose(available[0].id)}>
        对比研究轮次
      </Button>
      {!!choice && (
        <Modal transparent animationType="fade" onRequestClose={close}>
          <View
            style={{
              flex: 1,
              justifyContent: "center",
              alignItems: "center",
              padding: 16,
            }}
          >
            <Pressable
              style={{
                position: "absolute",
                inset: 0,
                backgroundColor: t.text,
                opacity: 0.2,
              }}
              onPress={close}
            />
            <View
              style={{
                maxHeight: "90%",
                width: "100%",
                maxWidth: 896,
                backgroundColor: t.background,
                borderRadius: 18,
                padding: 20,
                gap: 16,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <Copy bold size={20}>
                  研究更新对比
                </Copy>
                <Button size="sm" onPress={close}>
                  关闭
                </Button>
              </View>
              <ScrollView contentContainerStyle={{ gap: 14 }}>
                <Copy size={14} bold>
                  对照轮次
                </Copy>
                <ScrollView horizontal contentContainerStyle={{ gap: 6 }}>
                  {available.map((item) => (
                    <Button
                      key={item.id}
                      size="sm"
                      selected={item.id === choice}
                      onPress={() => choose(item.id)}
                    >
                      {formatRunTime(item.started_at, locale)}
                    </Button>
                  ))}
                </ScrollView>
                <ComparisonBody
                  key={choice}
                  id={choice}
                  current={current}
                  user={user}
                  detail={detail}
                />
              </ScrollView>
            </View>
          </View>
        </Modal>
      )}
    </>
  );
}

function ComparisonBody({ id, user, current, detail }: Props & { id: string }) {
  const earlier = useResource(`compare:${user}:${id}`, (signal) =>
    getRun(id, user, signal),
  );
  const [read, setRead] = useState(false);
  const [sources, setSources] = useState(true);
  const [wide, setWide] = useState(false);
  const [failed, setFailed] = useState(false);
  const { locale } = usePreferences();
  const text = useText();
  const t = useTheme();
  if (earlier.loading) return <Copy muted>加载中…</Copy>;
  if (
    !earlier.data ||
    earlier.data.workspace_id !== current.workspace_id ||
    earlier.data.id !== id
  )
    return (
      <>
        <Copy>无法加载对照轮次。</Copy>
        <Button onPress={earlier.refresh}>重试</Button>
      </>
    );
  const rounds = [earlier.data, current];
  const { changedFigures, newSources } = compareResearchRuns(
    earlier.data,
    current,
  );
  const columns = (body: boolean) => (
    <View
      onLayout={(e) => setWide(e.nativeEvent.layout.width >= 580)}
      style={{ flexDirection: wide ? "row" : "column", gap: 14 }}
    >
      {rounds.map((r, i) => (
        <View
          key={r.id}
          style={{
            flex: wide ? 1 : undefined,
            gap: 6,
            backgroundColor: t.wash,
            borderRadius: 10,
            padding: 12,
          }}
        >
          <Copy muted size={13} localize={false}>
            {i ? text("本轮") : text("对照轮次")} ·{" "}
            {formatRunTime(r.started_at, locale)}
          </Copy>
          {body ? (
            r.synthesis ? (
              <TextBody symbols={detail.tickers} text={r.synthesis} size={15} />
            ) : (
              <Copy muted>暂无已保存的结论。</Copy>
            )
          ) : (
            <>
              <Copy bold localize={!r.question}>
                {r.question || "工作区研究"}
              </Copy>
              <StanceText stance={r.stance} />
              {r.status === "partial" && (
                <Copy color={t.warning}>部分完成</Copy>
              )}
            </>
          )}
        </View>
      ))}
    </View>
  );
  return (
    <>
      {columns(false)}
      <Copy bold>已校验数字变化</Copy>
      {changedFigures.length ? (
        changedFigures.map((f) => (
          <View
            key={f.key}
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              justifyContent: "space-between",
              gap: 6,
            }}
          >
            <Copy muted localize={false}>
              {f.label}
            </Copy>
            <Copy localize={false}>
              {f.before} → {f.after}
            </Copy>
          </View>
        ))
      ) : (
        <Copy muted size={14}>
          两轮暂无口径相同且数值变化的已校验数字。
        </Copy>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: sources }}
        onPress={() => setSources(!sources)}
      >
        <Copy bold localize={false}>
          {text("新增出处")} ({newSources.length}) {sources ? "⌃" : "⌄"}
        </Copy>
      </Pressable>
      {sources &&
        newSources.map((url) => (
          <Pressable
            accessibilityRole="link"
            key={url}
            onPress={() =>
              void Linking.openURL(url).catch(() => setFailed(true))
            }
          >
            <Copy size={14} localize={false} role="link">
              {url}
            </Copy>
          </Pressable>
        ))}
      {failed && <Copy color={t.warning}>无法打开链接。</Copy>}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: read }}
        onPress={() => setRead(!read)}
      >
        <Copy bold localize={false}>
          {text("查看两轮结论")} {read ? "⌃" : "⌄"}
        </Copy>
      </Pressable>
      {read && columns(true)}
    </>
  );
}
