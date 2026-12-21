import {
  savedWorkspaceLink,
  groupSources,
  sourceGroups,
  researchTickers,
} from "../../lib/chatResearch";
import { useAssistant, agentName } from "../../components/AssistantPreferences";
import { AnswerCheckNote } from "../../components/ResearchComparison";
import { workspaceErrorText, TOOL_NAMES } from "../../components/Workspace";
import { allowedAgents } from "../../lib/aiAssistantSettings";
import {
  startChatResearch,
  workspaceErrorCode,
  isChatAgent,
  type ChatResearchRequest,
} from "../../lib/researchWorkspaceApi";
import { findSymbols } from "../../lib/stockMentions";
import { useChatWorkspace } from "../../components/ChatWorkspace";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { CardsSkeleton } from "../../components/Skeletons";
import { router, Stack, useLocalSearchParams } from "expo-router";
import ChatGlassButton from "../../components/native/ChatGlassButton";
import {
  Keyboard,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChatComposer } from "../../components/ChatComposer";
import { useText } from "../../lib/i18n";
import { useTheme } from "../../lib/theme";
import { usePreferences } from "../../state/Preferences";
import { useAuth } from "../../state/Auth";
import { ConfirmAction } from "../../components/ConfirmAction";
import { conversation } from "../../lib/contentApi";
import { quote } from "../../lib/api";
import { demoMode } from "../../lib/config";
import { isSymbol } from "../../lib/models";
import { useResource } from "../../lib/useResource";
import { parseSkills } from "../../lib/chatSkills";
import { FreeQuotaError } from "../../lib/freeAllowance";
import { formatTokens, type TokenUsage } from "../../lib/tokenUsage";
import { sendChat, TeamLaunchError } from "../../lib/stream";
import type { Conversation, WebSource } from "../../lib/contentTypes";
import { isSavedMessageId, type ShareCard } from "../../lib/contentShare";
import { visibleQuestion } from "../../lib/pageEvidence";
import { ShareButton } from "../../components/ContentShare";
import { AuthGate, ResourceState, TextBody } from "../../components/Content";
import {
  Backdrop,
  Button,
  Copy,
  Failure,
  Glass,
  GlassIconButton,
  phone,
  styles,
} from "../../components/UI";
import { canPullToRefresh, isMac, useDesktop } from "../../lib/layout";
import { ChatHistorySheet } from "../../components/ChatHistorySheet";

// Copy applies the app's 0.875 scale, yielding roughly 17pt type on device. The Mac app
// has no such scale and reads like the Web: 15px on a 28px line.
const prose = isMac
  ? { size: 15, lineHeight: 28, headingGap: 12 }
  : { size: 19.5, headingGap: 10 };
const question = { size: prose.size, lineHeight: isMac ? 24 : undefined };

export default function ChatRoom() {
  return (
    <AuthGate
      skeleton={
        <CardsSkeleton
          count={2}
          lines={[
            { size: 12, width: "30%" },
            { size: 16, width: "60%", lines: 4 },
          ]}
        />
      }
      title="Ask Kolvex"
    >
      <Room />
    </AuthGate>
  );
}
function Room() {
  const params = useLocalSearchParams<{
    id: string;
    ticker?: string;
    /** A first question handed over by the new-chat page. */
    q?: string;
    sources?: string;
    model?: string;
    skills?: string;
  }>();
  const id = params.id;
  const user = useAuth().session!.user.id;
  const ticker =
    typeof params.ticker === "string" && isSymbol(params.ticker)
      ? params.ticker
      : "";
  const resource = useResource(`${user}:${id}`, (signal) =>
    conversation(id, user, signal),
  );
  const market = useResource(`context:${ticker}`, (signal) =>
    ticker && !demoMode ? quote(ticker, signal) : Promise.resolve(null),
  );
  const assistant = useAssistant();
  const [offer, setOffer] = useState<ChatResearchRequest>();
  const [receipt, setReceipt] = useState<{ workspace: string; run: string }>();
  const [autoMessage, setAutoMessage] = useState<string>();
  const [launchError, setLaunchError] = useState<string>();
  const [launching, setLaunching] = useState(false);
  const launchLock = useRef(false);
  async function confirm() {
    if (!offer || launchLock.current) return;
    launchLock.current = true;
    setLaunching(true);
    setLaunchError(undefined);
    try {
      const next = await startChatResearch(id, user, offer);
      if (alive.current) {
        setOffer(undefined);
        setReceipt({ workspace: next.workspace_id, run: next.id });
        workspace.refresh();
      }
    } catch (e) {
      if (alive.current)
        setLaunchError(workspaceErrorText(workspaceErrorCode(e)));
    } finally {
      launchLock.current = false;
      if (alive.current) setLaunching(false);
    }
  }
  const [model, setModel] = useState(
    typeof params.model === "string" ? params.model : "",
  );
  const [attach, setAttach] = useState(true);
  const [providersRevision, setProvidersRevision] = useState(0);
  const [sources] = useState(
    typeof params.sources === "string" && params.sources
      ? params.sources.split(",")
      : ["plaid", "portfolio", "web"],
  );
  const [customSkills, setSkills] = useState(() =>
    typeof params.skills === "string" ? parseSkills(params.skills) : undefined,
  );
  const skills = customSkills ?? assistant.settings.defaultSkills;
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [partial, setPartial] = useState("");
  const [sent, setSent] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string>();
  const [uncertain, setUncertain] = useState(false);
  const [replacement, setReplacement] = useState<Conversation>();
  const action = useRef<AbortController | null>(null);
  const alive = useRef(true);
  const t = useTheme();
  const text = useText();
  const { locale } = usePreferences();
  const insets = useSafeAreaInsets();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [composerHeight, setComposerHeight] = useState(96);
  const [keyboard, setKeyboard] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardWillShow", (event) =>
      setKeyboard(event.endCoordinates.height),
    );
    const hide = Keyboard.addListener("keyboardWillHide", () => setKeyboard(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      action.current?.abort();
    };
  }, []);
  async function recover() {
    if (action.current) return;
    const controller = new AbortController();
    action.current = controller;
    setRecovering(true);
    try {
      const current = await conversation(id, user, controller.signal);
      if (!alive.current) return;
      setReplacement(current);
      setUncertain(false);
      setPartial("");
      setSent("");
      setError(undefined);
      if (
        sent &&
        current.messages.filter((message) => message.role === "user").at(-1)
          ?.content === sent
      )
        setInput("");
    } catch (e) {
      if (alive.current)
        setError(e instanceof Error ? e.message : "刷新失败，请重试。");
    } finally {
      action.current = null;
      if (alive.current) setRecovering(false);
    }
  }
  // `again` is the reader's explicit retry of the unconfirmed turn; never automatic.
  async function send(again?: string) {
    const content = (again ?? input).trim();
    if (
      action.current ||
      launchLock.current ||
      !assistant.ready ||
      (uncertain && again === undefined) ||
      !content ||
      content.length > 100000
    )
      return;
    if (!model) {
      setInput(content);
      setError("请先选择模型。");
      return;
    }
    const controller = new AbortController();
    action.current = controller;
    setUncertain(false);
    const deadline = setTimeout(() => controller.abort(), 180000);
    setBusy(true);
    setPartial("");
    setError(undefined);
    setSent(content);
    setOffer(undefined);
    setReceipt(undefined);
    setAutoMessage(undefined);
    setLaunchError(undefined);
    setStatus("正在连接研究助手…");
    const tickers = researchTickers(content, data?.messages ?? [], ticker);
    const context =
      attach && market.data
        ? JSON.stringify({
            source: "Kolvex 市场报价",
            symbol: ticker,
            quote: market.data,
          })
        : undefined;
    try {
      await sendChat(
        id,
        user,
        content,
        controller.signal,
        (event) => {
          if (!alive.current) return;
          if (event.type === "token") {
            setPartial((old) => old + (event.content ?? ""));
            setStatus("正在撰写回复…");
          }
          if (event.type === "token_reset") setPartial("");
          if (event.type === "status")
            setStatus(
              (
                {
                  routing: "正在理解问题…",
                  planning: "正在准备研究…",
                  writing: "正在撰写回复…",
                } as Record<string, string>
              )[event.stage ?? ""] ?? "正在研究…",
            );
          if (event.type === "agent" && isChatAgent(event.agent))
            setStatus(text(agentName(event.agent)));
          if (event.type === "tool_start")
            setStatus(
              text(
                event.tool && TOOL_NAMES[event.tool]
                  ? TOOL_NAMES[event.tool]
                  : "正在查询资料…",
              ),
            );
          if (
            event.type === "agent_suggestion" &&
            assistant.settings.multiAgent === "ask" &&
            event.message_id &&
            event.question !== undefined
          ) {
            const allowed = allowedAgents(assistant.settings, skills);
            const agents = [...new Set(event.agents?.filter(isChatAgent))]
              .filter((a) => allowed.includes(a))
              .slice(0, assistant.settings.maxAgents);
            const symbols = findSymbols(event.question);
            if (agents.length >= 2)
              setOffer({
                message_id: event.message_id,
                question: event.question,
                agents,
                model,
                skills,
                sources,
                context,
                tickers: symbols.length ? symbols.slice(0, 10) : tickers,
              });
          }
          if (event.type === "done" && event.workspace_id && event.run_id) {
            setAutoMessage(event.message_id);
            setReceipt({ workspace: event.workspace_id, run: event.run_id });
            workspace.refresh();
          }
          if (event.type === "done" && event.content) setPartial(event.content);
        },
        {
          context,
          sources,
          model,
          skills,
          settings: assistant.settings,
          tickers,
        },
      );
      // Reconcile the authoritative history before re-enabling Send. A stream's
      // done event may not guarantee that every storage write succeeded.
      const current = await conversation(id, user, controller.signal);
      if (alive.current) {
        setReplacement(current);
        setSent("");
        setPartial("");
        setInput("");
        setStatus("回复已完成");
      }
    } catch (failure) {
      if (alive.current) {
        setUncertain(true);
        // The weekly free allowance: say so, and re-read which models are still usable.
        if (failure instanceof TeamLaunchError)
          setError(workspaceErrorText(failure.message));
        else if (failure instanceof FreeQuotaError) {
          setProvidersRevision((value) => value + 1);
          setError(failure.message);
        } else
          setError(
            controller.signal.aborted
              ? "回复已停止。消息可能已保存，请读取最新记录后继续。"
              : "回复未完成。消息可能已保存，请读取最新记录后继续。",
          );
      }
    } finally {
      clearTimeout(deadline);
      action.current = null;
      if (alive.current) setBusy(false);
    }
  }
  const data = replacement ?? resource.data;
  const workspace = useChatWorkspace(id, user);
  // Tickers the reader named in their own questions become links in the answers, as on the Web.
  const knownSymbols = [
    ...new Set(
      (data?.messages ?? [])
        .filter((message) => message.role === "user")
        .flatMap((message) => findSymbols(message.content))
        .concat(sent ? findSymbols(sent) : []),
    ),
  ];
  // The new-chat page's question is sent once, after the conversation has loaded.
  const opening = useRef(false);
  const sendOpening = useEffectEvent((question: string) => void send(question));
  useEffect(() => {
    if (
      !assistant.ready ||
      opening.current ||
      !resource.data ||
      typeof params.q !== "string"
    )
      return;
    const question = params.q;
    const empty = !resource.data.messages.length;
    // Deferred out of the effect body; marked done only when it actually runs.
    const timer = setTimeout(() => {
      opening.current = true;
      if (empty) sendOpening(question);
    }, 0);
    return () => clearTimeout(timer);
  }, [resource.data, params.q, assistant.ready]);
  const timeOf = (iso?: string) =>
    iso
      ? new Date(iso).toLocaleTimeString(locale === "en" ? "en-US" : "zh-CN", {
          hour: "numeric",
          minute: "2-digit",
        })
      : "";
  const bottom = keyboard ? keyboard + 8 : Math.max(12, insets.bottom) + 4;
  const desktop = useDesktop();
  const title =
    data?.title && data.title !== "New Chat" ? data.title : text("新对话");
  const newChat = () =>
    router.dismissTo({
      pathname: "/chat",
      params: { fresh: Date.now().toString() },
    });
  return (
    <View style={{ flex: 1, backgroundColor: t.background }}>
      {/* As in ChatGPT, no title: new chat and the workspace sit together on the right. */}
      <Stack.Screen
        options={{
          headerTitle: "",
          // Wide windows use the Web's own bar below instead of the native header.
          headerShown: !desktop,
          ...(Platform.OS !== "ios" && {
            headerRight: () => (
              <View style={{ flexDirection: "row", gap: 8 }}>
                <ChatGlassButton
                  icon="new"
                  label={text("新建对话")}
                  onPress={newChat}
                />
                {workspace.available && (
                  <ChatGlassButton
                    icon={workspace.workspace ? "workspaceFilled" : "workspace"}
                    label={text(workspace.label)}
                    onPress={workspace.press}
                  />
                )}
              </View>
            ),
          }),
        }}
      />
      {Platform.OS === "ios" && !desktop && (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button
            icon="square.and.pencil"
            accessibilityLabel={text("新建对话")}
            onPress={newChat}
          />
          <Stack.Toolbar.Button
            icon={workspace.workspace ? "folder.fill" : "folder"}
            accessibilityLabel={text(workspace.label)}
            hidden={!workspace.available}
            disabled={workspace.loading}
            onPress={workspace.press}
          />
        </Stack.Toolbar>
      )}
      {workspace.sheet}
      {desktop && (
        // The Web's thread bar (ChatDetailContainer): history, title, new chat, workspace.
        <View
          style={{
            zIndex: 2,
            marginTop: insets.top + 16,
            height: 56,
            paddingHorizontal: 24,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
          }}
        >
          <ChatHistorySheet user={user} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Copy size={15} bold lines={1} localize={false}>
              {title}
            </Copy>
          </View>
          <GlassIconButton
            icon={{ ios: "square.and.pencil", android: "edit", web: "edit" }}
            label="新对话"
            onPress={newChat}
          />
          {workspace.available && (
            <GlassIconButton
              icon={
                workspace.workspace
                  ? { ios: "folder.fill", android: "folder", web: "folder" }
                  : {
                      ios: "folder",
                      android: "folder_open",
                      web: "folder_open",
                    }
              }
              label={workspace.label}
              selected={!!workspace.workspace}
              disabled={workspace.loading}
              onPress={workspace.press}
            />
          )}
        </View>
      )}
      <ScrollView
        ref={scroll}
        style={{ flex: 1, zIndex: 1 }}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        onContentSizeChange={() =>
          scroll.current?.scrollToEnd({ animated: false })
        }
        refreshControl={
          canPullToRefresh ? (
            <RefreshControl
              refreshing={recovering}
              onRefresh={() => {
                if (!busy) void recover();
              }}
              tintColor={t.accent}
            />
          ) : undefined
        }
        contentContainerStyle={{
          paddingLeft: Math.max(desktop ? 16 : 14, insets.left),
          paddingRight: Math.max(desktop ? 16 : 14, insets.right),
          // On the Web the thread reads in a centred max-w-3xl column.
          ...(desktop && {
            width: "100%",
            maxWidth: 768,
            alignSelf: "center",
          }),
          paddingTop: phone(8),
          paddingBottom: bottom + composerHeight + 16,
          gap: phone(24),
        }}
      >
        <ResourceState
          skeleton={
            <CardsSkeleton
              count={2}
              lines={[
                { size: 12, width: "30%" },
                { size: 16, width: "60%", lines: 4 },
              ]}
            />
          }
          resource={resource}
          empty={false}
          message=""
        />
        {(data?.messages ?? [])
          .filter((message) => message.role !== "system")
          .map((message, index, shown) =>
            message.role === "user" ? (
              <UserBubble
                key={message.id}
                text={visibleQuestion(message.content)}
                time={timeOf(message.created_at)}
              />
            ) : (
              <Answer
                key={message.id}
                time={timeOf(message.created_at)}
                tokens={message.token_usage}
                share={
                  isSavedMessageId(message.id)
                    ? {
                        id: message.id,
                        preview: answerPreview(
                          shown
                            .slice(0, index)
                            .reverse()
                            .find((item) => item.role === "user")?.content,
                          message.content,
                        ),
                      }
                    : undefined
                }
              >
                <SavedAnswer
                  content={message.content}
                  symbols={knownSymbols}
                  run={autoMessage === message.id ? receipt?.run : undefined}
                />
                <AnswerCheckNote check={message.answer_check} />
                {!!message.web_sources?.length && (
                  <Sources sources={message.web_sources} />
                )}
              </Answer>
            ),
          )}
        {receipt &&
          !data?.messages.some(
            (m) => m.id === autoMessage && savedWorkspaceLink(m.content),
          ) && (
            <Button
              onPress={() =>
                router.push({
                  pathname: "/workspace/[id]",
                  params: { id: receipt.workspace, run: receipt.run },
                })
              }
            >
              查看研究进度和结果
            </Button>
          )}
        {offer && !busy && !uncertain && (
          <Glass style={{ padding: 14, gap: 10 }}>
            <Copy bold>交给研究团队？</Copy>
            <Copy muted localize={false}>
              {offer.agents.map((a) => text(agentName(a))).join(" · ")}
            </Copy>
            <Copy localize={false}>{offer.question}</Copy>
            {!!launchError && <Failure message={launchError} />}
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <Button
                size="sm"
                disabled={launching}
                onPress={() => void confirm()}
              >
                {launching ? "正在启动…" : "启动团队研究"}
              </Button>
              <Button
                size="sm"
                disabled={launching}
                onPress={() => setOffer(undefined)}
              >
                暂不启动
              </Button>
            </View>
          </Glass>
        )}
        {(() => {
          // Only the latest answer offers follow-ups, and only while nothing else is in flight.
          const visible = (data?.messages ?? []).filter(
            (message) => message.role !== "system",
          );
          const last = visible[visible.length - 1];
          const questions =
            last?.role === "assistant" &&
            !busy &&
            !partial &&
            !sent &&
            !error &&
            !uncertain &&
            !recovering
              ? (last.follow_ups ?? []).filter((q) => q.trim())
              : [];
          return questions.length ? (
            <FollowUps
              questions={questions}
              onSelect={(question) => void send(question)}
            />
          ) : null;
        })()}
        {!!sent && (
          <UserBubble text={sent} time={busy ? "" : text("待核对保存状态")} />
        )}
        {(busy || !!partial) && (
          <Answer time={busy ? status : "未完成的回复，保存状态未确认"} live>
            {!!partial && (
              <TextBody text={partial} symbols={knownSymbols} {...prose} />
            )}
          </Answer>
        )}
        {!!error && <Failure message={error} />}
        {uncertain && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Button disabled={recovering} onPress={() => void recover()}>
              {recovering ? "正在读取…" : "读取最新记录"}
            </Button>
            {!!sent && (
              <ConfirmAction
                label="重试"
                description="上一轮可能已保存。重试会再次发送这个问题，并可能重复计费或产生重复消息。"
                disabled={recovering}
                onConfirm={() => void send(sent)}
              />
            )}
          </View>
        )}
        <Copy size={12} muted>
          AI 回复可能有误，请核实来源。对话仅保存在你的账户中。
        </Copy>
      </ScrollView>
      <Backdrop />
      {!uncertain && (
        <View
          onLayout={(event) =>
            setComposerHeight(event.nativeEvent.layout.height)
          }
          style={{
            position: "absolute",
            zIndex: 2,
            left: desktop ? 0 : phone(16),
            right: desktop ? 0 : phone(16),
            bottom,
            ...(desktop && { alignItems: "center", paddingHorizontal: 16 }),
          }}
        >
          <View style={{ width: "100%", maxWidth: desktop ? 768 : undefined }}>
            <ChatComposer
              value={input}
              onChange={setInput}
              onSend={() => void send()}
              onStop={() => action.current?.abort()}
              busy={busy}
              disabled={!assistant.ready || !data || recovering || launching}
              skills={skills}
              onSkills={setSkills}
              model={model}
              onModel={setModel}
              providersRevision={providersRevision}
              user={user}
              note={
                attach && market.data ? (
                  <View style={[styles.row, { gap: 8 }]}>
                    <View style={{ flex: 1 }}>
                      <Copy size={13} muted>{`使用资料 · ${ticker} 报价`}</Copy>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={text("移除报价资料")}
                      hitSlop={10}
                      disabled={busy}
                      onPress={() => setAttach(false)}
                    >
                      <Copy muted localize={false}>
                        ×
                      </Copy>
                    </Pressable>
                  </View>
                ) : undefined
              }
            />
          </View>
        </View>
      )}
    </View>
  );
}

/** The Web's "N sources" button: the linked pages the answer's tools returned, opened in the browser. */
function Sources({ sources }: { sources: WebSource[] }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const [linkError, setLinkError] = useState(false);
  const links = sources.filter((s) => /^https?:\/\//i.test(s.url));
  if (!links.length) return null;
  return (
    <View style={{ gap: 4 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        hitSlop={8}
        style={{
          minHeight: 32,
          justifyContent: "center",
          alignSelf: "flex-start",
        }}
      >
        <Copy size={13} muted>{`${links.length} 个来源`}</Copy>
      </Pressable>
      {open &&
        groupSources(links).map(({ tool, query, items }) => (
          <View
            key={JSON.stringify([tool, query])}
            style={{ gap: 4, marginTop: 8 }}
          >
            <Copy bold size={13} localize={!query}>
              {query || sourceGroups[tool] || sourceGroups.other}
            </Copy>
            {items.map((source, index) => (
              <Pressable
                key={JSON.stringify([source.url, index])}
                accessibilityRole="link"
                accessibilityLabel={`${source.title} ${source.domain}`}
                onPress={() =>
                  void Linking.openURL(source.url)
                    .then(() => setLinkError(false))
                    .catch(() => setLinkError(true))
                }
                style={({ pressed }) => ({
                  minHeight: 44,
                  justifyContent: "center",
                  paddingVertical: 6,
                  borderTopWidth: 1,
                  borderColor: t.border,
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <Copy size={14} localize={false} lines={2}>
                  {source.title}
                </Copy>
                <Copy size={12} muted localize={false}>
                  {source.published_date
                    ? `${source.domain} · ${source.published_date.slice(0, 10)}`
                    : source.domain}
                </Copy>
                {!!source.snippet && (
                  <Copy size={13} muted localize={false} lines={3}>
                    {source.snippet}
                  </Copy>
                )}
              </Pressable>
            ))}
          </View>
        ))}
      {linkError && <Failure message="无法打开链接" />}
    </View>
  );
}

/** The Web's FollowUpQuestions: tapping one sends it as the next message. */
function FollowUps({
  questions,
  onSelect,
}: {
  questions: string[];
  onSelect: (question: string) => void;
}) {
  const t = useTheme();
  const text = useText();
  return (
    <View
      accessibilityRole="list"
      accessibilityLabel={text("相关问题")}
      style={{
        borderTopWidth: 1,
        borderColor: t.border,
        paddingTop: 6,
        marginTop: -12,
      }}
    >
      <Copy size={12} muted>
        相关问题
      </Copy>
      {questions.map((question) => (
        <Pressable
          key={question}
          accessibilityRole="button"
          accessibilityLabel={question}
          onPress={() => onSelect(question)}
          style={({ pressed }) => ({
            minHeight: 44,
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            paddingVertical: 8,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Copy size={14} muted localize={false}>
            ↳
          </Copy>
          <View style={{ flex: 1 }}>
            <Copy size={15} localize={false}>
              {question}
            </Copy>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

/** The reader's question: a right-aligned glass bubble with its time below. */
function UserBubble({ text, time }: { text: string; time: string }) {
  return (
    <View style={{ alignItems: "flex-end", gap: 4 }}>
      <Glass
        style={{
          maxWidth: "88%",
          paddingHorizontal: 16,
          paddingVertical: 10,
        }}
      >
        <Copy {...question} localize={false} selectable>
          {text}
        </Copy>
      </Glass>
      {!!time && (
        <Copy size={11} muted localize={false}>
          {time}
        </Copy>
      )}
    </View>
  );
}
/** Kolvex's answer: plain prose on the page, under a "Kolvex · time" line. */
/** The Web's ReplyTokens: this answer's input and output tokens, never money. */
function ReplyTokens({ usage }: { usage: TokenUsage }) {
  const text = useText();
  const { locale } = usePreferences();
  const intl = locale === "en" ? "en-US" : "zh-CN";
  const input = formatTokens(usage.input_tokens, intl);
  const output = formatTokens(usage.output_tokens, intl);
  const cached = formatTokens(usage.cached_input_tokens, intl);
  return (
    <View
      accessible
      accessibilityLabel={text(
        `本次回答：输入 ${input} token（其中缓存命中 ${cached}），输出 ${output} token`,
      )}
    >
      <Copy size={12} muted>
        {usage.incomplete
          ? `至少 输入 ${input} · 输出 ${output} token`
          : `输入 ${input} · 输出 ${output} token`}
      </Copy>
    </View>
  );
}

/** The Web ChatBubble's local preview of a chat share, shown before the link exists. */
function answerPreview(asked: string | undefined, answer: string): ShareCard {
  const question = asked ? visibleQuestion(asked) : "";
  return {
    v: 1,
    title: question,
    summary: "",
    tickers: [],
    data: { question, answer, excerpt: false },
  };
}

function Answer({
  time,
  live = false,
  tokens,
  share,
  children,
}: {
  time: string;
  live?: boolean;
  tokens?: TokenUsage | null;
  /** Saved answers only: the message id and its local preview. */
  share?: { id: string; preview: ShareCard };
  children?: React.ReactNode;
}) {
  return (
    <View style={{ gap: 8 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          flexWrap: "wrap",
          columnGap: 8,
        }}
      >
        <Copy size={12} bold localize={false}>
          Kolvex
        </Copy>
        <Copy size={12} muted localize={live}>
          {time}
        </Copy>
        {tokens && !live ? <ReplyTokens usage={tokens} /> : null}
        {share && !live ? (
          <View style={{ marginLeft: "auto" }}>
            <ShareButton
              target={{ kind: "chat", sourceId: share.id }}
              preview={share.preview}
            />
          </View>
        ) : null}
      </View>
      {children}
    </View>
  );
}

function SavedAnswer({
  content,
  symbols,
  run,
}: {
  content: string;
  symbols: string[];
  run?: string;
}) {
  const link = savedWorkspaceLink(content);
  // As on the Web: saved answers only, and none that already draw a ```chart block.
  const visuals = !/```chart/i.test(content);
  if (!link)
    return (
      <TextBody text={content} symbols={symbols} visuals={visuals} {...prose} />
    );
  return (
    <View style={{ gap: 8 }}>
      {!!link.intro && (
        <Copy {...question} localize={false}>
          {link.intro}
        </Copy>
      )}
      <Button
        size="sm"
        onPress={() =>
          router.push({
            pathname: "/workspace/[id]",
            params: { id: link.id, ...(run ? { run } : {}) },
          })
        }
      >
        {link.label}
      </Button>
    </View>
  );
}
