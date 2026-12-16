// A compact glass composer that grows with the message. The footer holds skills,
// the model picker, and the send or stop button.
import { useEffect, useRef, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { BlurView } from "expo-blur";
import { GlassView } from "expo-glass-effect";
import { SymbolView } from "expo-symbols";
import { router } from "expo-router";
import { MODEL_CONFIGS } from "../lib/aiModels";
import {
  CHAT_SKILLS,
  SKILL_ICONS,
  SKILL_LABELS,
  type ChatSkill,
} from "../lib/chatSkills";
import { modelAccess } from "../lib/freeAllowance";
import { useText } from "../lib/i18n";
import { useTheme } from "../lib/theme";
import NativeField from "./native/NativeField";
import { ModelSheet, useModelProviders } from "./ModelSheet";
import { Copy, phone, useLiquidGlass, useReduceTransparency } from "./UI";
import { useContentDimensions } from "../lib/layout";

type Anchor = { x: number; bottom: number };

/** The skills menu opens over the leading edge of the composer. */
function Popover({
  anchor,
  width,
  onClose,
  children,
}: {
  anchor: Anchor | null;
  width: number;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const t = useTheme();
  const glass = useLiquidGlass();
  const screen = useContentDimensions();
  // Until the composer is measured, open from the bottom-left above the dock.
  const at = anchor ?? { x: 16, bottom: screen.height - 100 };
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="关闭"
        onPress={onClose}
        style={{ flex: 1 }}
      />
      <GlassView
        glassEffectStyle={glass ? "regular" : "none"}
        colorScheme={t.dark ? "dark" : "light"}
        style={{
          position: "absolute",
          left: at.x,
          bottom: Math.max(12, screen.height - at.bottom),
          width: Math.min(width, screen.width - 32),
          maxHeight: Math.max(96, at.bottom - 72),
          borderRadius: 32,
          padding: 12,
          backgroundColor: glass ? undefined : t.card,
          borderWidth: glass ? 0 : 1,
          borderColor: t.rim,
        }}
      >
        <ScrollView bounces={false}>{children}</ScrollView>
      </GlassView>
    </Modal>
  );
}

function SkillsMenu({
  skills,
  onChange,
}: {
  skills: ChatSkill[];
  onChange: (next: ChatSkill[]) => void;
}) {
  const t = useTheme();
  return (
    <>
      {CHAT_SKILLS.map((skill) => {
        const on = skills.includes(skill);
        const [ios, android] = SKILL_ICONS[skill];
        return (
          <Pressable
            key={skill}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            onPress={() =>
              onChange(
                on
                  ? skills.filter((item) => item !== skill)
                  : CHAT_SKILLS.filter(
                      (item) => item === skill || skills.includes(item),
                    ),
              )
            }
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              minHeight: 52,
              paddingHorizontal: 8,
              borderRadius: 22,
              backgroundColor: pressed ? t.wash : "transparent",
            })}
          >
            <View
              style={{
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: t.wash,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <SymbolView
                name={{ ios, android, web: android } as never}
                size={17}
                tintColor={t.text}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Copy size={17}>{SKILL_LABELS[skill]}</Copy>
            </View>
            {on && (
              <SymbolView
                name={{ ios: "checkmark", android: "check", web: "check" }}
                size={14}
                weight="semibold"
                tintColor={t.accent}
              />
            )}
          </Pressable>
        );
      })}
    </>
  );
}

export function ChatComposer({
  value,
  onChange,
  onSend,
  onStop,
  busy = false,
  disabled = false,
  placeholder = "问一只股票、一位博主，或和持仓的关系...",
  skills,
  onSkills,
  model,
  onModel,
  user,
  note,
  providersRevision = 0,
}: {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop?: () => void;
  busy?: boolean;
  disabled?: boolean;
  placeholder?: string;
  skills?: ChatSkill[];
  onSkills?: (next: ChatSkill[]) => void;
  model?: string;
  onModel?: (next: string) => void;
  user?: string;
  /** A line above the field, such as attached quote evidence. */
  note?: React.ReactNode;
  /** Bump to re-read model availability, e.g. after a free-allowance error. */
  providersRevision?: number;
}) {
  const t = useTheme();
  const text = useText();
  const glass = useLiquidGlass();
  // The Web's composer surface: the thread blurs away beneath it in dark mode; light
  // mode, Android and Reduce Transparency get the solid muted fill.
  const blurred =
    !useReduceTransparency() && !glass && t.dark && Platform.OS === "ios";
  const host = useRef<React.ComponentRef<typeof View>>(null);
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [modelDraft, setModelDraft] = useState<string | null>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const providers = useModelProviders(
    onModel ? user : undefined,
    providersRevision,
  );
  const access = modelAccess(providers.data);
  const available = access.usable;
  const current = MODEL_CONFIGS.find((m) => m.id === model && available(m.id));
  // The Web's ChatInput: with the current model unusable, pick the first usable one
  // (a model on the user's own key, else this week's free model).
  const firstUsable = providers.data ? access.first() : null;
  useEffect(() => {
    if (onModel && !current && firstUsable) onModel(firstUsable);
  }, [onModel, current, firstUsable]);
  const canSend =
    !!value.trim() && !busy && !disabled && (!onModel || !!current);
  const anyModel = MODEL_CONFIGS.some((m) => available(m.id));
  // Chat is blocked: no key of the user's own and no free allowance left this week.
  const blocked = !!onModel && !!providers.data && !anyModel;
  const allowanceSpent = !!access.allowance?.exhausted;
  const openSkills = () => {
    setSkillsOpen(true);
    host.current?.measureInWindow((x, y, _width, height) =>
      setAnchor({ x, bottom: y + height }),
    );
  };
  return (
    <View ref={host} collapsable={false}>
      {blocked ? (
        <View
          accessibilityRole="summary"
          style={{
            flexDirection: "row",
            gap: 10,
            marginBottom: 10,
            paddingHorizontal: 16,
            paddingVertical: 12,
            borderRadius: phone(24),
            backgroundColor: t.wash,
          }}
        >
          <SymbolView
            name={{ ios: "lock", android: "lock", web: "lock" }}
            size={14}
            tintColor={t.warning}
            style={{ marginTop: 2 }}
          />
          <View style={{ flex: 1, gap: 2 }}>
            <Copy size={13} bold>
              {allowanceSpent ? "本周免费额度已用完" : "需要 API 密钥"}
            </Copy>
            <Copy size={12} muted>
              {allowanceSpent
                ? "每周一 0 点（北京时间）重置。也可以添加自己的模型 API 密钥继续使用。"
                : "请在设置中添加至少一个模型 API 密钥，以解锁模型选择并开始对话。"}
            </Copy>
            <Copy
              size={12}
              bold
              color={t.accent}
              role="link"
              onPress={() => router.push("/settings?tab=api-keys")}
            >
              设置 → API 密钥
            </Copy>
          </View>
        </View>
      ) : null}
      <GlassView
        glassEffectStyle={glass ? "regular" : "none"}
        colorScheme={t.dark ? "dark" : "light"}
        style={{
          borderRadius: phone(26),
          borderWidth: glass ? 0 : 1,
          borderColor: t.rim,
          backgroundColor: glass || blurred ? undefined : t.tint,
          overflow: blurred ? "hidden" : undefined,
          paddingTop: phone(14),
          paddingBottom: phone(8),
          paddingHorizontal: phone(10),
          gap: 4,
        }}
      >
        {blurred && (
          <BlurView
            pointerEvents="none"
            tint="dark"
            intensity={80}
            style={[StyleSheet.absoluteFill, { backgroundColor: t.card }]}
          />
        )}
        {!!note && <View style={{ paddingHorizontal: phone(8) }}>{note}</View>}
        <View style={{ paddingHorizontal: phone(8) }}>
          <NativeField
            value={value}
            onChange={onChange}
            placeholder={text(placeholder)}
            editable={!disabled}
            multiline
            maxLength={100000}
            minHeight={phone(32)}
            maxLines={6}
          />
        </View>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 2,
              flexShrink: 1,
            }}
          >
            {!!onSkills && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={text("技能")}
                onPress={openSkills}
                hitSlop={6}
                style={({ pressed }) => ({
                  width: phone(32) + 4,
                  height: phone(32) + 4,
                  borderRadius: 999,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor:
                    pressed || skillsOpen ? t.wash : "transparent",
                })}
              >
                <SymbolView
                  name={{ ios: "plus", android: "add", web: "add" }}
                  size={15}
                  tintColor={t.text}
                />
              </Pressable>
            )}
            {!!onModel && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={text("选择模型")}
                onPress={() => setModelDraft(current?.id ?? "")}
                hitSlop={6}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  height: phone(32) + 4,
                  paddingHorizontal: phone(12),
                  borderRadius: 999,
                  flexShrink: 1,
                  backgroundColor:
                    pressed || modelDraft !== null ? t.wash : "transparent",
                })}
              >
                <SymbolView
                  name={
                    anyModel || providers.loading
                      ? { ios: "cpu", android: "memory", web: "memory" }
                      : { ios: "lock", android: "lock", web: "lock" }
                  }
                  size={12}
                  tintColor={t.secondary}
                />
                <View style={{ flexShrink: 1 }}>
                  <Copy
                    size={13}
                    bold
                    lines={1}
                    color={anyModel ? t.text : t.secondary}
                    localize={!current}
                  >
                    {current
                      ? current.name
                      : providers.loading || anyModel
                        ? "选择模型"
                        : providers.data
                          ? "添加 API 密钥"
                          : "模型加载失败"}
                  </Copy>
                </View>
                <SymbolView
                  name={{
                    ios: "chevron.down",
                    android: "expand_more",
                    web: "expand_more",
                  }}
                  size={9}
                  weight="semibold"
                  tintColor={t.secondary}
                />
              </Pressable>
            )}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={text(busy ? "停止回复" : "发送")}
            disabled={busy ? !onStop : !canSend}
            onPress={busy ? onStop : onSend}
            hitSlop={6}
            style={({ pressed }) => ({
              width: phone(36) + 4,
              height: phone(36) + 4,
              borderRadius: 999,
              alignItems: "center",
              justifyContent: "center",
              borderWidth: busy ? 1 : 0,
              borderColor: t.rim,
              backgroundColor: busy
                ? "transparent"
                : canSend
                  ? t.brand
                  : t.wash,
              opacity: pressed ? 0.75 : 1,
            })}
          >
            <SymbolView
              name={
                busy
                  ? { ios: "stop.fill", android: "stop", web: "stop" }
                  : {
                      ios: "arrow.up",
                      android: "arrow_upward",
                      web: "arrow_upward",
                    }
              }
              size={busy ? 11 : 15}
              weight="bold"
              tintColor={busy ? t.text : canSend ? t.onBrand : t.secondary}
            />
          </Pressable>
        </View>
      </GlassView>
      {skillsOpen && skills && onSkills && (
        <Popover
          anchor={anchor}
          width={256}
          onClose={() => setSkillsOpen(false)}
        >
          <SkillsMenu skills={skills} onChange={onSkills} />
        </Popover>
      )}
      {onModel && (
        <ModelSheet
          draft={modelDraft}
          available={available}
          isFree={access.isFree}
          allowance={access.allowance}
          loading={providers.loading}
          error={providers.error}
          onRetry={providers.refresh}
          onChange={setModelDraft}
          onClose={() => setModelDraft(null)}
          onDone={() => {
            if (modelDraft && available(modelDraft)) onModel(modelDraft);
            setModelDraft(null);
          }}
        />
      )}
    </View>
  );
}
