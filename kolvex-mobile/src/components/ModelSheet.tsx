// The shared model picker: a native bottom sheet that sizes to its content,
// with the current model, a scrolling list of models and a Done button.
// Pair it with useModelProviders to know which models have an API key or are free this week.
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
} from "react-native";
import { BottomSheet, RNHostView } from "@expo/ui";
import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { MODEL_CONFIGS } from "../lib/aiModels";
import type { AvailableProviders, FreeAllowance } from "../lib/freeAllowance";
import { formatTokens } from "../lib/tokenUsage";
import { apiRequest } from "../lib/http";
import { useResource } from "../lib/useResource";
import { useTheme } from "../lib/theme";
import { usePreferences } from "../state/Preferences";
import { Copy, Failure, phone, useLiquidGlass } from "./UI";

/** `revision` re-reads availability, e.g. after a turn hits the weekly free allowance. */
export function useModelProviders(user?: string, revision = 0) {
  return useResource(`providers:${user ?? ""}:${revision}`, (signal) =>
    user
      ? apiRequest<AvailableProviders>("/user-api-keys/available-providers", {
          signal,
          authenticated: true,
          expectedUser: user,
        })
      : Promise.resolve<AvailableProviders>({ available_providers: [] }),
  );
}

/** The Web's menu header: this week's share used and token counts. */
function AllowanceSummary({ allowance }: { allowance: FreeAllowance }) {
  const { locale } = usePreferences();
  const intl = locale === "en" ? "en-US" : "zh-CN";
  const tokens = allowance.tokens;
  return (
    <View style={{ paddingHorizontal: 10, paddingTop: 4, paddingBottom: 6 }}>
      <Copy size={11} muted>
        {allowance.exhausted
          ? "本周免费额度已用完，每周一重置"
          : `本周免费额度已用 ${allowance.used_percent}%，每周一重置`}
      </Copy>
      {tokens ? (
        <Copy size={11} muted>
          {`输入 ${formatTokens(tokens.input_tokens, intl)}（缓存 ${formatTokens(tokens.cached_input_tokens, intl)}）· 输出 ${formatTokens(tokens.output_tokens, intl)} token`}
        </Copy>
      ) : null}
    </View>
  );
}

function ModelMenu({
  value,
  available,
  isFree,
  allowance,
  onChange,
  onOpenKeys,
}: {
  value: string;
  available: (id: string) => boolean;
  isFree: (id: string) => boolean;
  allowance: FreeAllowance | null;
  onChange: (id: string) => void;
  onOpenKeys: () => void;
}) {
  const t = useTheme();
  const any = MODEL_CONFIGS.some((m) => available(m.id));
  return (
    <>
      {allowance ? <AllowanceSummary allowance={allowance} /> : null}
      {!any && (
        <Pressable
          accessibilityRole="link"
          onPress={onOpenKeys}
          style={{ padding: 12, alignItems: "center", gap: 6 }}
        >
          <Copy size={12} muted>
            添加 API 密钥后即可选择模型。
          </Copy>
          <Copy size={12} bold color={t.accent}>
            设置 API 密钥
          </Copy>
        </Pressable>
      )}
      {MODEL_CONFIGS.map((model) => {
        const ok = available(model.id);
        const selected = ok && value === model.id;
        return (
          <Pressable
            key={model.id}
            accessibilityRole="button"
            accessibilityState={{ selected, disabled: !ok }}
            disabled={!ok}
            onPress={() => onChange(model.id)}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              minHeight: 44,
              paddingHorizontal: 10,
              borderRadius: phone(12),
              backgroundColor: selected || pressed ? t.wash : "transparent",
              opacity: ok ? 1 : 0.4,
            })}
          >
            <View style={{ width: 12 }}>
              {ok ? (
                selected && (
                  <SymbolView
                    name={{ ios: "checkmark", android: "check", web: "check" }}
                    size={11}
                    weight="bold"
                    tintColor={t.accent}
                  />
                )
              ) : (
                <SymbolView
                  name={{ ios: "lock", android: "lock", web: "lock" }}
                  size={11}
                  tintColor={t.secondary}
                />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Copy size={14} bold={selected} localize={false}>
                {model.name}
              </Copy>
            </View>
            {isFree(model.id) ? (
              <View
                style={{
                  paddingHorizontal: 6,
                  paddingVertical: 1,
                  borderRadius: 999,
                  backgroundColor: `${t.accent}1A`,
                }}
              >
                <Copy size={11} bold color={t.accent}>
                  免费
                </Copy>
              </View>
            ) : null}
            {model.isPro && ok && !isFree(model.id) && (
              <View
                style={{
                  paddingHorizontal: 6,
                  paddingVertical: 1,
                  borderRadius: 999,
                  backgroundColor: t.wash,
                }}
              >
                <Copy size={11} muted localize={false}>
                  Pro
                </Copy>
              </View>
            )}
          </Pressable>
        );
      })}
    </>
  );
}

export function ModelSheet({
  draft,
  available,
  isFree,
  allowance,
  loading,
  error,
  onRetry,
  onChange,
  onDone,
  onClose,
}: {
  draft: string | null;
  available: (id: string) => boolean;
  isFree: (id: string) => boolean;
  allowance: FreeAllowance | null;
  loading: boolean;
  error?: string;
  onRetry: () => void;
  onChange: (id: string) => void;
  onDone: () => void;
  onClose: () => void;
}) {
  const t = useTheme();
  const glass = useLiquidGlass();
  const { height } = useWindowDimensions();
  const selected = MODEL_CONFIGS.find((model) => model.id === draft);
  const canApply = !!draft && available(draft);
  return (
    <BottomSheet
      isPresented={draft !== null}
      onDismiss={onClose}
      containerColor={Platform.OS === "ios" && glass ? undefined : t.surface}
      contentPadding={{ top: 22, bottom: 16, left: 22, right: 22 }}
    >
      <RNHostView matchContents={{ vertical: true }}>
        <View style={{ gap: 16 }}>
          <View style={{ alignItems: "center" }} accessibilityRole="header">
            <Copy size={18} bold>
              模型配置
            </Copy>
          </View>
          <View
            style={{
              borderRadius: 22,
              backgroundColor: t.wash,
              paddingHorizontal: 12,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                minHeight: 44,
                gap: 12,
              }}
            >
              <Copy size={15}>模型</Copy>
              <View style={{ flex: 1, alignItems: "flex-end" }}>
                {selected ? (
                  <Copy size={15} muted lines={1} localize={false}>
                    {selected.name}
                  </Copy>
                ) : (
                  <Copy size={15} muted lines={1}>
                    选择模型
                  </Copy>
                )}
              </View>
            </View>
            <ScrollView
              style={{
                maxHeight: Math.min(320, Math.max(132, height * 0.45)),
                borderTopWidth: 1,
                borderColor: t.border,
              }}
              contentContainerStyle={{ paddingVertical: 6 }}
            >
              {loading ? (
                <ActivityIndicator
                  color={t.secondary}
                  style={{ padding: 12 }}
                />
              ) : error ? (
                <Failure message={error} retry={onRetry} />
              ) : (
                <ModelMenu
                  value={draft ?? ""}
                  available={available}
                  isFree={isFree}
                  allowance={allowance}
                  onChange={onChange}
                  onOpenKeys={() => {
                    onClose();
                    router.push("/settings?tab=api-keys");
                  }}
                />
              )}
            </ScrollView>
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={!canApply}
            onPress={onDone}
            style={({ pressed }) => ({
              minHeight: 44,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 22,
              backgroundColor: t.text,
              opacity: !canApply ? 0.4 : pressed ? 0.8 : 1,
            })}
          >
            <Copy size={16} bold color={t.background}>
              完成
            </Copy>
          </Pressable>
        </View>
      </RNHostView>
    </BottomSheet>
  );
}
