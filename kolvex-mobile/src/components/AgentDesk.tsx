import { useEffect, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import {
  CHAT_AGENTS,
  attachChat,
  detachChat,
  isChatAgent,
  type ChatAgent,
  type WorkspaceDetail,
} from "../lib/researchWorkspaceApi";
import { useText } from "../lib/i18n";
import {
  conversation,
  createConversation,
  streamActive,
} from "../lib/contentApi";
import { useResource } from "../lib/useResource";
import { panelSkills } from "../lib/aiAssistantSettings";
import { sendChat } from "../lib/stream";
import { useAssistant, agentName } from "./AssistantPreferences";
import { AnswerCheckNote } from "./ResearchComparison";
import { ChatComposer } from "./ChatComposer";
import { ConfirmAction } from "./ConfirmAction";
import { TextBody } from "./Content";
import { Button, Copy, Glass, Failure, styles } from "./UI";
import { TOOL_NAMES } from "./Workspace";

export function AgentDesk({
  detail,
  user,
  reload,
}: {
  detail: WorkspaceDetail;
  user: string;
  reload: () => void;
}) {
  const { settings, ready } = useAssistant();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [width, setWidth] = useState(0);
  const text = useText();
  const panels = detail.chats
    .filter((c) => isChatAgent(c.agent))
    .sort((a, b) => a.added_at.localeCompare(b.added_at));
  async function update(change: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      await change();
      setOpen(false);
      reload();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  async function add(agent: ChatAgent) {
    const chat = await createConversation(
      user,
      new AbortController().signal,
      text(agentName(agent)),
    );
    await attachChat(detail.id, chat.id, user, agent);
  }
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.row}>
        <Copy bold size={16}>
          Agent 面板
        </Copy>
        <Button
          size="sm"
          disabled={busy || !ready}
          onPress={() => setOpen(!open)}
        >
          {open ? "取消" : "添加 Agent"}
        </Button>
      </View>
      {!panels.length && (
        <Copy size={14} muted>
          每个面板保留与一位专项研究员的对话，研究员可以看到本工作区的股票和研究背景。
        </Copy>
      )}
      {!!error && <Failure message="Agent 面板更新失败，请重试。" />}
      {open && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {CHAT_AGENTS.filter((a) => !settings.disabledAgents.includes(a)).map(
            (agent) => (
              <Button
                key={agent}
                disabled={busy}
                size="sm"
                onPress={() => void update(() => add(agent))}
              >
                {agentName(agent)}
              </Button>
            ),
          )}
        </View>
      )}
      <View
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}
      >
        {panels.map(
          (chat) =>
            isChatAgent(chat.agent) && (
              <View
                key={chat.id}
                style={{
                  width: width >= 680 ? Math.floor((width - 12) / 2) : "100%",
                }}
              >
                <Panel
                  id={chat.id}
                  user={user}
                  agent={chat.agent}
                  symbols={detail.tickers}
                  remove={() => void update(() => detachChat(chat.id, user))}
                  updating={busy}
                />
              </View>
            ),
        )}
      </View>
    </View>
  );
}

function Panel({
  id,
  user,
  agent,
  symbols,
  remove,
  updating,
}: {
  id: string;
  user: string;
  agent: ChatAgent;
  symbols: string[];
  remove: () => void;
  updating: boolean;
}) {
  const { settings, ready } = useAssistant();
  const [model, setModel] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [partial, setPartial] = useState("");
  const [activity, setActivity] = useState("");
  const [failure, setFailure] = useState("");
  const action = useRef<AbortController | null>(null);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const text = useText();
  const history = useResource(`agent:${user}:${id}`, async (signal) => {
    const active = await streamActive(id, user, signal);
    const data = await conversation(id, user, signal);
    return {
      active,
      messages: data.messages.filter((m) => m.role !== "system"),
    };
  });
  const refresh = history.refresh;
  const active = history.data?.active;
  useEffect(() => {
    if (!active || history.loading || history.error || sending) return;
    const timer = setTimeout(refresh, 3000);
    return () => clearTimeout(timer);
  }, [active, history.loading, history.error, sending, refresh]);
  useEffect(() => () => action.current?.abort(), []);
  async function submit() {
    const content = draft.trim();
    if (
      !content ||
      !model ||
      action.current ||
      active ||
      !ready ||
      history.loading ||
      history.error
    )
      return;
    const controller = new AbortController();
    action.current = controller;
    setSending(true);
    setFailure("");
    setActivity("");
    setPartial("");
    try {
      await sendChat(
        id,
        user,
        content,
        controller.signal,
        (event) => {
          if (event.type === "token") {
            setActivity("");
            setPartial((old) => old + (event.content ?? ""));
          }
          if (event.type === "token_reset") setPartial("");
          if (event.type === "tool_start")
            setActivity(
              (event.tool && TOOL_NAMES[event.tool]) || "正在查询资料…",
            );
        },
        { model, skills: panelSkills(settings, agent), agent },
      );
      setDraft("");
    } catch {
      setFailure("回复未完成。请核对已保存的消息。");
    } finally {
      action.current = null;
      setSending(false);
      setPartial("");
      refresh();
    }
  }
  return (
    <Glass style={{ padding: 12, gap: 10 }}>
      <View style={styles.row}>
        <Copy bold>{agentName(agent)}</Copy>
        <ConfirmAction
          label="移除面板"
          description="从工作区移除这个对话？"
          disabled={sending || active || updating}
          onConfirm={remove}
        />
      </View>
      <ScrollView
        nestedScrollEnabled
        ref={scroll}
        style={{ height: 235 }}
        contentContainerStyle={{ gap: 10 }}
        onContentSizeChange={() =>
          scroll.current?.scrollToEnd({ animated: false })
        }
      >
        {history.data?.messages.map((m) =>
          m.role === "user" ? (
            <Copy key={m.id} bold localize={false}>
              {m.content}
            </Copy>
          ) : (
            <View key={m.id} style={{ gap: 6 }}>
              <TextBody text={m.content} symbols={symbols} size={15} />
              <AnswerCheckNote check={m.answer_check} />
            </View>
          ),
        )}
        {sending && (
          <Copy bold localize={false}>
            {draft}
          </Copy>
        )}
        {!!partial && <TextBody text={partial} symbols={symbols} size={15} />}
        {(sending || active) && !partial && (
          <Copy muted>{activity || "正在研究…"}</Copy>
        )}
      </ScrollView>
      {!!failure && <Failure message={failure} />}
      {!!history.error && (
        <Button size="sm" onPress={refresh}>
          重新加载对话
        </Button>
      )}
      <ChatComposer
        user={user}
        value={draft}
        model={model}
        onModel={setModel}
        onChange={setDraft}
        onSend={() => void submit()}
        busy={sending}
        onStop={() => action.current?.abort()}
        disabled={!ready || !!active || history.loading || !!history.error}
        placeholder={text("向研究员提问…")}
      />
    </Glass>
  );
}
