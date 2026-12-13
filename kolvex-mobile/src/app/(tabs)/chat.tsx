import { useAssistant } from "../../components/AssistantPreferences";
// The Web's new-chat page (/dashboard/chat, ChatWelcome variant="dock"): a round history
// button, three suggested questions as quiet rows, and the composer docked above the dock.
import { useContext, useEffect, useRef, useState } from "react";
import { Keyboard, Platform, Pressable, ScrollView, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChatComposer } from "../../components/ChatComposer";
import { ChatHistorySheet } from "../../components/ChatHistorySheet";
import { useDesktop } from "../../lib/layout";
import { AppDrawerContext } from "../../components/AppDrawer";
import { AuthGate } from "../../components/Content";
import { CardsSkeleton } from "../../components/Skeletons";
import {
  Backdrop,
  Copy,
  Failure,
  GlassIconButton,
  TabBarSpace,
  phone,
} from "../../components/UI";
import { type ChatSkill } from "../../lib/chatSkills";
import { createConversation } from "../../lib/contentApi";
import { useText } from "../../lib/i18n";
import { isSymbol } from "../../lib/models";
import { useTheme } from "../../lib/theme";
import { useAuth } from "../../state/Auth";

/** Pages worth opening, shown as chips under the composer on wide windows (the Web's referenceLinks). */
const REFERENCES = [
  {
    label: "比较博主的股票观点",
    href: "/opinions",
    icon: {
      ios: "play.rectangle",
      android: "smart_display",
      web: "smart_display",
    },
  },
  {
    label: "查看投资组合",
    href: "/portfolio",
    icon: { ios: "briefcase", android: "work", web: "work" },
  },
] as const;

const SUGGESTIONS = [
  "NVDA 上博主最近怎么说？",
  "哪些观点和我的持仓有关？",
  "最近谁转强、谁转弱？",
];
/** Height of the custom Dock on Android and web. */
const DOCK = 54;

export default function NewChat() {
  const { fresh } = useLocalSearchParams<{ fresh?: string }>();
  return (
    <AuthGate
      title="对话"
      skeleton={
        <CardsSkeleton lines={[{ size: 16 }, { size: 12, width: "40%" }]} />
      }
    >
      <Welcome key={fresh ?? "chat"} />
    </AuthGate>
  );
}

function Welcome() {
  const t = useTheme();
  const text = useText();
  const insets = useSafeAreaInsets();
  const user = useAuth().session!.user.id;
  const { ticker, history: openHistory } = useLocalSearchParams<{
    ticker?: string;
    /** kolvex://chat?history=1 opens the history drawer. */
    history?: string;
  }>();
  const symbol =
    typeof ticker === "string" && isSymbol(ticker) ? ticker : undefined;
  const [query, setQuery] = useState("");
  // The Web's welcome sends every source; skills choose what the reply may use.
  const sources = ["plaid", "portfolio", "web"];
  const assistant = useAssistant();
  const [customSkills, setSkills] = useState<ChatSkill[]>();
  const skills = customSkills ?? assistant.settings.defaultSkills;
  const [model, setModel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  // The history lives in the app drawer, below the menu (see the tabs layout).
  const openDrawer = useContext(AppDrawerContext);
  const tabBarSpace = useContext(TabBarSpace);
  useEffect(() => {
    if (openHistory === "1") openDrawer?.();
  }, [openHistory, openDrawer]);

  const [keyboard, setKeyboard] = useState(0);
  const action = useRef<AbortController | null>(null);
  useEffect(() => () => action.current?.abort(), []);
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

  /** Creates the conversation and opens it; the conversation page sends the question. */
  async function start(question: string) {
    const content = question.trim();
    if (!assistant.ready || !content || action.current) return;
    if (!model) {
      setQuery(content);
      setError("请先选择模型。");
      return;
    }
    const controller = new AbortController();
    action.current = controller;
    setBusy(true);
    setError(undefined);
    try {
      const item = await createConversation(user, controller.signal);
      if (controller.signal.aborted) return;
      setQuery("");
      router.push({
        pathname: "/chat/[id]",
        params: {
          id: item.id,
          q: content,
          sources: sources.join(","),
          skills: skills.join(","),
          model,
          ...(symbol ? { ticker: symbol } : {}),
        },
      });
    } catch (e) {
      if (!controller.signal.aborted)
        setError(e instanceof Error ? e.message : "创建未确认，请重试。");
    } finally {
      action.current = null;
      setBusy(false);
    }
  }

  const desktop = useDesktop();
  const composer = (
    <ChatComposer
      value={query}
      onChange={setQuery}
      onSend={() => void start(query)}
      busy={busy}
      disabled={!assistant.ready}
      skills={skills}
      onSkills={setSkills}
      model={model}
      onModel={(next) => {
        setModel(next);
        setError((previous) =>
          previous === "请先选择模型。" ? undefined : previous,
        );
      }}
      user={user}
    />
  );
  const suggestionRows = SUGGESTIONS.map((suggestion) => (
    <SuggestionRow
      key={suggestion}
      label={suggestion}
      desktop={desktop}
      busy={busy}
      onPress={() => void start(text(suggestion))}
    />
  ));
  if (desktop)
    // The Web's /dashboard/chat at md and up: the history button in a 56pt bar, the
    // suggestions at the top of a 672pt column, the composer at its foot, and two page
    // links under it.
    return (
      <View style={{ flex: 1, backgroundColor: t.background }}>
        <Backdrop />
        <View
          style={{
            // Clears the Mac title bar, then the Web's h-14 row.
            marginTop: insets.top + 16,
            height: 56,
            paddingHorizontal: 24,
            flexDirection: "row",
            alignItems: "center",
          }}
        >
          <ChatHistorySheet user={user} />
        </View>
        <View style={{ flex: 1, paddingHorizontal: 32, paddingTop: 40 }}>
          <View
            style={{
              flex: 1,
              width: "100%",
              maxWidth: 672,
              alignSelf: "center",
            }}
          >
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: 0 }}
            >
              {suggestionRows}
              {!!error && <Failure message={error} />}
            </ScrollView>
            {composer}
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                gap: 6,
                marginTop: 16,
                paddingBottom: 40,
              }}
            >
              {REFERENCES.map((item) => (
                <ReferenceChip key={item.href} item={item} />
              ))}
            </View>
          </View>
        </View>
      </View>
    );

  // iOS: just above the floating glass tab bar; Android and web: above the Dock.
  const dockTop =
    Platform.OS === "ios"
      ? insets.bottom + tabBarSpace
      : Math.max(16, insets.bottom) + DOCK;
  const bottom =
    Math.max(keyboard, dockTop) + (Platform.OS === "ios" ? phone(10) : 14);
  return (
    <View style={{ flex: 1, backgroundColor: t.background }}>
      <Backdrop />
      <View
        style={{
          paddingTop: insets.top + 2,
          paddingHorizontal: 16,
          minHeight: insets.top + 2 + 48,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        {/* The same round ≡ button as the other tabs: it opens the drawer, whose
            chat history sits below the menu. */}
        {/* Wide windows show the history in the desktop sidebar instead. */}
        {openDrawer && (
          <GlassIconButton
            icon={{ ios: "line.3.horizontal", android: "menu", web: "menu" }}
            label="打开导航菜单"
            onPress={() => {
              Keyboard.dismiss();
              openDrawer();
            }}
          />
        )}
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: phone(16),
          paddingTop: phone(24),
          paddingBottom: bottom + 140,
        }}
      >
        {suggestionRows}
        {!!error && <Failure message={error} />}
      </ScrollView>
      <View
        style={{
          position: "absolute",
          left: phone(16),
          right: phone(16),
          bottom,
        }}
      >
        {composer}
      </View>
    </View>
  );
}

/** One suggested question: a chat icon, the question, and an arrow; it lights on hover. */
function SuggestionRow({
  label,
  desktop,
  busy,
  onPress,
}: {
  label: string;
  desktop: boolean;
  busy: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  const [hover, setHover] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={onPress}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: desktop ? 12 : phone(12),
        minHeight: 44,
        paddingHorizontal: desktop ? 12 : phone(12),
        paddingVertical: desktop ? 10 : phone(10),
        borderRadius: desktop ? 12 : phone(12),
        backgroundColor: pressed || hover ? t.wash : "transparent",
        opacity: busy ? 0.5 : 1,
      })}
    >
      <SymbolView
        name={{ ios: "message", android: "chat_bubble", web: "chat_bubble" }}
        size={desktop ? 14 : 15}
        tintColor={t.secondary}
      />
      <View style={{ flex: 1 }}>
        <Copy size={desktop ? 14 : 17}>{label}</Copy>
      </View>
      <SymbolView
        name={{
          ios: "arrow.up.right",
          android: "north_east",
          web: "north_east",
        }}
        size={desktop ? 12 : 14}
        tintColor={t.secondary}
      />
    </Pressable>
  );
}

/** The Web's reference link chip under the composer. */
function ReferenceChip({ item }: { item: (typeof REFERENCES)[number] }) {
  const t = useTheme();
  const [hover, setHover] = useState(false);
  const tone = hover ? t.text : t.secondary;
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.navigate(item.href)}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: hover ? t.rim : t.border,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <SymbolView name={item.icon} size={13} tintColor={tone} />
      <Copy size={13} color={tone}>
        {item.label}
      </Copy>
    </Pressable>
  );
}
