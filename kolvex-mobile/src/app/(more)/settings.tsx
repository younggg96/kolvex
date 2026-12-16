import { AssistantPreferences } from "../../components/AssistantPreferences";
// The Web's settings page (app/dashboard/settings) at phone size: a pill tab bar for
// 账户 / API 密钥 / 偏好设置, each a bold section title over divided label/value rows.
import { useState, type ReactNode } from "react";
import { Image, Linking, Pressable, TextInput, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { AuthGate, Filters } from "../../components/Content";
import { ShareLinksSettings } from "../../components/ShareLinksSettings";
import { FormSkeleton } from "../../components/Skeletons";
import {
  Button,
  Copy,
  Failure,
  Glass,
  Page,
  Skeleton,
  phone,
} from "../../components/UI";
import { profile } from "../../lib/contentApi";
import { apiRequest } from "../../lib/http";
import { useText } from "../../lib/i18n";
import { safeExternal } from "../../lib/links";
import { useTheme } from "../../lib/theme";
import { useResource } from "../../lib/useResource";
import { useAuth } from "../../state/Auth";
import { useDesktop } from "../../lib/layout";
import { usePreferences, type Appearance } from "../../state/Preferences";
import {
  choosePalette,
  setFollowMarket,
  usePaletteSettings,
} from "../../state/ThemePalette";
import { paletteSwatches } from "../../lib/palette";
import { THEME_PALETTES, type ThemePalette } from "../../lib/themePalettes";
import { CommunityCommentsSettings } from "../../components/CommunityCommentsSettings";
import { SelectMenu } from "../../components/DesktopControls";
import {
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  SettingsSegments,
  SettingsSwitch,
} from "../../components/SettingsRows";

const TABS = [
  ["account", "账户"],
  ["api-keys", "API 密钥"],
  ["preferences", "偏好设置"],
] as const;

/** The Web's PROVIDER_INFO (lib/api/userApiKeysApi.ts). */
const PROVIDERS: Record<
  string,
  { name: string; description: string; placeholder: string; docsUrl: string }
> = {
  openai: {
    name: "OpenAI",
    description: "GPT-6 Astra, GPT-6.1 Sol, GPT-6 Luna",
    placeholder: "sk-...",
    docsUrl: "https://platform.openai.com/api-keys",
  },
  anthropic: {
    name: "Anthropic",
    description:
      "Claude Fable 5.1, Claude Opus 5.5, Claude Sonnet 5.5, Claude Haiku 5.5",
    placeholder: "sk-ant-...",
    docsUrl: "https://console.anthropic.com/settings/keys",
  },
  deepseek: {
    name: "DeepSeek",
    description: "DeepSeek V4.1 Flash, DeepSeek V4 Pro",
    placeholder: "sk-...",
    docsUrl: "https://platform.deepseek.com/api_keys",
  },
  qwen: {
    name: "Qwen (Alibaba)",
    description: "Qwen 3.8 Max, Qwen 3.7 Plus, Qwen 3.8 Flash",
    placeholder: "sk-...",
    docsUrl: "https://dashscope.console.aliyun.com/apiKey",
  },
  gemini: {
    name: "Google Gemini",
    description: "Gemini 3.8 Flash, Gemini 3.1 Pro (Preview)",
    placeholder: "AI...",
    docsUrl: "https://aistudio.google.com/apikey",
  },
  kimi: {
    name: "Kimi (Moonshot)",
    description: "Kimi K3",
    placeholder: "sk-...",
    docsUrl: "https://platform.moonshot.cn/console/api-keys",
  },
  grok: {
    name: "Grok (xAI)",
    description: "Grok 4.7",
    placeholder: "xai-...",
    docsUrl: "https://console.x.ai/",
  },
};

/** The Web's SettingsSection: a bold title, then its grouped cards. */
function SettingsSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <View style={{ paddingTop: 8, gap: 20 }}>
      <Copy size={22} bold>
        {title}
      </Copy>
      {children}
    </View>
  );
}

type Icon = { ios: string; android: string };

function GroupRow({
  children,
  onPress,
}: {
  children: ReactNode;
  onPress?: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 16,
        minHeight: 52,
        paddingHorizontal: 16,
        paddingVertical: 10,
        borderTopWidth: 1,
        borderColor: t.border,
        backgroundColor: pressed ? t.wash : "transparent",
      })}
    >
      {children}
    </Pressable>
  );
}

/** Desktop account tab, after the Web's: section title with 编辑, avatar, then grouped rows. */
function DesktopAccount({
  avatar,
  email,
  rows,
  admin,
  error,
  onSignOut,
}: {
  avatar?: string | null;
  email: string;
  rows: (readonly [Icon, string, string])[];
  admin: boolean;
  error: ReactNode;
  onSignOut: () => void;
}) {
  const t = useTheme();
  const icon = (name: Icon, color: string = t.secondary) => (
    <SymbolView
      name={{ ...name, web: name.android } as never}
      size={15}
      tintColor={color}
    />
  );
  return (
    <View style={{ paddingTop: 8 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 16,
          marginBottom: 20,
        }}
      >
        <Copy size={22} bold>
          账户信息
        </Copy>
        <Button
          size="sm"
          icon={
            <SymbolView
              name={{ ios: "pencil", android: "edit", web: "edit" }}
              size={12}
              tintColor={t.text}
            />
          }
          onPress={() => router.push("/account")}
        >
          编辑
        </Button>
      </View>
      {error}
      <View style={{ paddingBottom: 20 }}>
        {avatar ? (
          <Image
            source={{ uri: avatar }}
            accessibilityIgnoresInvertColors
            style={{ width: 72, height: 72, borderRadius: 36 }}
          />
        ) : (
          <View
            style={{
              width: 72,
              height: 72,
              borderRadius: 36,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: t.brand,
            }}
          >
            <Copy size={24} bold color={t.onBrand} localize={false}>
              {(email || "US").slice(0, 2).toUpperCase()}
            </Copy>
          </View>
        )}
      </View>
      <View style={{ gap: 24 }}>
        <SettingsGroup>
          {rows.map(([name, label, value]) => (
            <GroupRow key={label}>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
              >
                {icon(name)}
                <Copy size={15} bold>
                  {label}
                </Copy>
              </View>
              <View style={{ flex: 1, alignItems: "flex-end" }}>
                <Copy size={15} lines={1} selectable localize={false}>
                  {value}
                </Copy>
              </View>
            </GroupRow>
          ))}
        </SettingsGroup>
        <SettingsGroup>
          {admin && (
            <GroupRow onPress={() => router.push("/admin")}>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
              >
                {icon({ ios: "checkmark.shield", android: "verified_user" })}
                <Copy size={15} bold>
                  管理员
                </Copy>
              </View>
              {icon({ ios: "chevron.right", android: "chevron_right" })}
            </GroupRow>
          )}
          <GroupRow onPress={onSignOut}>
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
            >
              {icon(
                {
                  ios: "rectangle.portrait.and.arrow.right",
                  android: "logout",
                },
                t.negative,
              )}
              <Copy size={15} bold color={t.negative}>
                退出登录
              </Copy>
            </View>
          </GroupRow>
        </SettingsGroup>
      </View>
    </View>
  );
}

function Account() {
  const t = useTheme();
  const desktop = useDesktop();
  const auth = useAuth();
  const user = auth.session!.user;
  const r = useResource(`settings-profile:${user.id}`, (signal) =>
    profile(user.id, signal),
  );
  const data = r.data;
  const email = data?.email ?? user.email ?? "";
  const name = data?.full_name || email.split("@")[0] || "—";
  if (r.loading && !data)
    return (
      <View style={{ gap: 16 }}>
        <Glass clear style={{ padding: 24, alignItems: "center", gap: 12 }}>
          <Skeleton width={phone(80)} height={phone(80)} radius={phone(40)} />
          <Skeleton width="50%" />
          <Skeleton width="65%" />
        </Glass>
        <Glass clear style={{ padding: 16, gap: 16 }}>
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </Glass>
      </View>
    );
  if (desktop)
    return (
      <DesktopAccount
        avatar={data?.avatar_url}
        email={email}
        rows={[
          [{ ios: "envelope", android: "mail" }, "邮箱地址", email || "—"],
          [
            { ios: "person.crop.circle", android: "account_circle" },
            "姓名",
            data?.full_name || "—",
          ],
          [
            { ios: "phone", android: "phone" },
            "手机号码",
            data?.phone_e164 || "—",
          ],
        ]}
        admin={!!data?.is_admin}
        error={r.error ? <Failure message={r.error} retry={r.refresh} /> : null}
        onSignOut={() => void auth.signOut()}
      />
    );
  return (
    <View style={{ gap: 16 }}>
      {!!r.error && <Failure message={r.error} retry={r.refresh} />}
      {/* Profile: who is signed in, with the one action that changes it. */}
      <Glass clear style={{ padding: 24, alignItems: "center", gap: 6 }}>
        {data?.avatar_url ? (
          <Image
            source={{ uri: data.avatar_url }}
            accessibilityIgnoresInvertColors
            style={{
              width: phone(80),
              height: phone(80),
              borderRadius: phone(40),
            }}
          />
        ) : (
          <View
            style={{
              width: phone(80),
              height: phone(80),
              borderRadius: phone(40),
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: t.brand,
            }}
          >
            <Copy size={26} bold color={t.onBrand} localize={false}>
              {(email || "US").slice(0, 2).toUpperCase()}
            </Copy>
          </View>
        )}
        <View style={{ alignItems: "center", gap: 2, marginTop: 8 }}>
          <Copy size={20} bold lines={1} localize={false}>
            {name}
          </Copy>
          <Copy size={14} muted lines={1} localize={false}>
            {email || "—"}
          </Copy>
        </View>
        <View style={{ marginTop: 10 }}>
          <Button
            size="sm"
            icon={
              <SymbolView
                name={{ ios: "pencil", android: "edit", web: "edit" }}
                size={12}
                tintColor={t.text}
              />
            }
            onPress={() => router.push("/account")}
          >
            编辑资料
          </Button>
        </View>
      </Glass>
      {/* Details: label on the left, value on the right, like iOS Settings. */}
      <Glass clear style={{ paddingHorizontal: 16 }}>
        {(
          [
            [{ ios: "envelope", android: "mail" }, "邮箱地址", email || "—"],
            [
              { ios: "person", android: "person" },
              "姓名",
              data?.full_name || "—",
            ],
            [
              { ios: "phone", android: "phone" },
              "手机号码",
              data?.phone_e164 || "—",
            ],
          ] as const
        ).map(([icon, label, value], index) => (
          <View
            key={label}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              minHeight: 52,
              borderTopWidth: index ? 1 : 0,
              borderColor: t.border,
            }}
          >
            <SymbolView
              name={{ ...icon, web: icon.android } as never}
              size={15}
              tintColor={t.secondary}
            />
            <Copy size={15} muted>
              {label}
            </Copy>
            <View style={{ flex: 1, alignItems: "flex-end" }}>
              <Copy size={15} lines={1} selectable localize={false}>
                {value}
              </Copy>
            </View>
          </View>
        ))}
      </Glass>
      <Glass clear style={{ overflow: "hidden" }}>
        <Pressable
          accessibilityRole="button"
          onPress={() => void auth.signOut()}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            minHeight: 52,
            backgroundColor: pressed ? t.wash : "transparent",
          })}
        >
          <SymbolView
            name={{
              ios: "rectangle.portrait.and.arrow.right",
              android: "logout",
              web: "logout",
            }}
            size={16}
            tintColor={t.negative}
          />
          <Copy size={15} bold color={t.negative}>
            退出登录
          </Copy>
        </Pressable>
      </Glass>
    </View>
  );
}

function ProviderRow({
  provider,
  masked,
  user,
  onChanged,
}: {
  provider: string;
  masked?: string;
  user: string;
  onChanged: () => void;
}) {
  const t = useTheme();
  const text = useText();
  const info = PROVIDERS[provider] ?? {
    name: provider,
    description: "",
    placeholder: "",
    docsUrl: "",
  };
  const [value, setValue] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState<"save" | "delete" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string>();
  async function run(kind: "save" | "delete") {
    setBusy(kind);
    setError(undefined);
    const controller = new AbortController();
    try {
      await apiRequest(
        kind === "save"
          ? "/user-api-keys"
          : `/user-api-keys/${encodeURIComponent(provider)}`,
        {
          method: kind === "save" ? "PUT" : "DELETE",
          ...(kind === "save"
            ? { body: { provider, api_key: value.trim() } }
            : {}),
          signal: controller.signal,
          authenticated: true,
          expectedUser: user,
        },
      );
      setValue("");
      setConfirming(false);
      onChanged();
    } catch {
      setError(kind === "save" ? "保存 API 密钥失败" : "删除 API 密钥失败");
    } finally {
      setBusy(null);
    }
  }
  const docs = safeExternal(info.docsUrl);
  return (
    <View
      style={{
        gap: 10,
        paddingHorizontal: 16,
        paddingVertical: 20,
        borderTopWidth: 1,
        borderColor: t.border,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Copy size={15} bold localize={false}>
              {info.name}
            </Copy>
            {!!masked && (
              <View
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 1,
                  borderRadius: 999,
                  backgroundColor: "rgba(34,197,94,0.12)",
                }}
              >
                <Copy size={11} bold color={t.accent}>
                  已配置
                </Copy>
              </View>
            )}
          </View>
          {!!info.description && (
            <Copy size={13} muted localize={false}>
              {info.description}
            </Copy>
          )}
        </View>
        {!!docs && (
          <Pressable
            accessibilityRole="link"
            hitSlop={10}
            onPress={() => void Linking.openURL(docs).catch(() => undefined)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              minHeight: 28,
            }}
          >
            <Copy size={13} bold muted>
              获取密钥
            </Copy>
            <SymbolView
              name={{
                ios: "arrow.up.right.square",
                android: "open_in_new",
                web: "open_in_new",
              }}
              size={11}
              tintColor={t.secondary}
            />
          </Pressable>
        )}
      </View>
      {!!masked && (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Copy size={13} muted localize={false}>
            {`•••• ${masked.slice(-4)}`}
          </Copy>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              confirming ? "再点一次删除" : `删除 ${info.name}`
            }
            disabled={busy !== null}
            onPress={() =>
              confirming ? void run("delete") : setConfirming(true)
            }
            style={{
              width: 38,
              height: 38,
              borderRadius: 19,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: confirming
                ? "rgba(239,68,68,0.15)"
                : "transparent",
              opacity: busy === "delete" ? 0.4 : 1,
            }}
          >
            <SymbolView
              name={{ ios: "trash", android: "delete", web: "delete" }}
              size={13}
              tintColor={confirming ? t.negative : t.secondary}
            />
          </Pressable>
        </View>
      )}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View
          style={{
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            minHeight: phone(44),
            borderRadius: phone(12),
            borderWidth: 1,
            borderColor: t.rim,
            backgroundColor: t.field,
            paddingLeft: 12,
          }}
        >
          <TextInput
            value={value}
            onChangeText={setValue}
            placeholder={masked ? text("替换为新密钥...") : info.placeholder}
            placeholderTextColor={t.secondary}
            accessibilityLabel={`${info.name} API key`}
            secureTextEntry={!visible}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={500}
            editable={busy === null}
            onSubmitEditing={() => value.trim() && void run("save")}
            style={{
              flex: 1,
              fontSize: phone(16),
              color: t.text,
              paddingVertical: 8,
            }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={visible ? "隐藏密钥" : "显示密钥"}
            onPress={() => setVisible((v) => !v)}
            style={{
              width: 40,
              height: 40,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <SymbolView
              name={{
                ios: visible ? "eye.slash" : "eye",
                android: "visibility",
                web: "visibility",
              }}
              size={14}
              tintColor={t.secondary}
            />
          </Pressable>
        </View>
        <Button
          selected={!!value.trim()}
          disabled={!value.trim() || busy !== null}
          onPress={() => void run("save")}
        >
          {busy === "save" ? "保存中…" : "保存"}
        </Button>
      </View>
      {!!error && (
        <Copy size={12} color={t.negative}>
          {error}
        </Copy>
      )}
    </View>
  );
}

function ApiKeys() {
  const user = useAuth().session!.user.id;
  const r = useResource(`settings-keys:${user}`, (signal) =>
    apiRequest<{
      keys: { provider: string; api_key_masked: string }[];
      supported_providers: string[];
    }>("/user-api-keys", { signal, authenticated: true, expectedUser: user }),
  );
  const providers = r.data?.supported_providers.length
    ? r.data.supported_providers
    : Object.keys(PROVIDERS);
  return (
    <SettingsSection title="API 密钥">
      {r.loading && !r.data ? (
        <View style={{ gap: 16 }}>
          <FormSkeleton fields={3} />
        </View>
      ) : (
        <>
          {!!r.error && <Failure message={r.error} retry={r.refresh} />}
          <Glass
            style={{
              paddingHorizontal: 14,
              paddingVertical: 12,
            }}
          >
            <Copy size={13} muted>
              您的 API
              密钥已安全存储并加密保存。仅在您发送消息时使用——如果设置了某个提供商的密钥，将使用它替代默认服务器密钥。
            </Copy>
          </Glass>
          <SettingsGroup>
            {providers.map((provider) => (
              <ProviderRow
                key={provider}
                provider={provider}
                user={user}
                masked={
                  r.data?.keys.find((k) => k.provider === provider)
                    ?.api_key_masked
                }
                onChanged={r.refresh}
              />
            ))}
          </SettingsGroup>
        </>
      )}
    </SettingsSection>
  );
}

function Preferences() {
  const p = usePreferences();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function save(next: Parameters<typeof p.save>[0]) {
    setBusy(true);
    setError(undefined);
    try {
      await p.save(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "更新失败，请重试。");
    } finally {
      setBusy(false);
    }
  }
  const { followMarket, chosen } = usePaletteSettings();
  // Only the palettes of the theme in effect; "跟随系统" follows the system's.
  const mode = useTheme().dark ? "dark" : "light";
  const paletteLabel = mode === "dark" ? "深色配色" : "浅色配色";
  return (
    <SettingsGroup>
      <SettingsRow icon={{ ios: "globe", android: "language" }} label="语言">
        <SelectMenu
          label="语言"
          value={p.locale}
          disabled={busy}
          options={[
            ["en", "English (English)"],
            ["zh", "中文 (Chinese)"],
          ]}
          onChange={(locale) => {
            if (locale !== p.locale) void save({ locale });
          }}
        />
      </SettingsRow>
      <SettingsRow
        icon={{ ios: "sun.max", android: "brightness_6" }}
        label="主题"
      >
        <SettingsSegments<Appearance>
          label="主题"
          value={p.theme}
          disabled={busy}
          onChange={(theme) => void save({ theme })}
          options={[
            {
              value: "LIGHT",
              label: "浅色",
              icon: { ios: "sun.max", android: "light_mode" },
            },
            {
              value: "DARK",
              label: "深色",
              icon: { ios: "moon", android: "dark_mode" },
            },
            {
              value: "SYSTEM",
              label: "跟随系统",
              icon: { ios: "display", android: "desktop_windows" },
            },
          ]}
        />
      </SettingsRow>
      <SettingsRow
        icon={{ ios: "chart.line.uptrend.xyaxis", android: "trending_up" }}
        label="跟随大盘"
        note="美股常规交易时段内按标普 500 当日涨跌换色：上涨或持平用翠绿，下跌用赤红；非交易时间用黑白。关闭后恢复你选的配色。"
      >
        <SettingsSwitch
          label="跟随大盘"
          value={followMarket}
          onChange={setFollowMarket}
        />
      </SettingsRow>
      {/* Hidden while the market picks the colour. */}
      {!followMarket && (
        <SettingsRow
          icon={{ ios: "paintpalette", android: "palette" }}
          label={paletteLabel}
        >
          <SettingsSegments
            key={mode}
            label={paletteLabel}
            value={chosen[mode]}
            onChange={(id) => choosePalette(mode, id)}
            options={THEME_PALETTES[mode].map((id) => ({
              value: id,
              label: PALETTE_LABELS[id],
              swatch: paletteSwatches[mode][id],
            }))}
          />
        </SettingsRow>
      )}
      {!!(error || p.error) && (
        <SettingsNote>
          <Failure message={error || p.error!} />
        </SettingsNote>
      )}
    </SettingsGroup>
  );
}

const PALETTE_LABELS: Record<ThemePalette, string> = {
  green: "翠绿",
  mono: "黑白",
  sunrise: "日出",
  red: "赤红",
  deepsea: "深海",
  slate: "雾岩",
};

const PREFERENCE_LABELS: Record<string, string> = {
  "answer_length.short": "回答简短",
  "answer_length.detailed": "回答详细",
  "horizon.long_term": "长线投资",
  "horizon.short_term": "短线交易",
};

/** The Web's ChatMemorySettings: what AI chat remembers across conversations, and clearing it. */
function ChatMemory({ user }: { user: string }) {
  const t = useTheme();
  const r = useResource(`settings-chat-memory:${user}`, (signal) =>
    apiRequest<{
      language: "zh" | "en" | null;
      tickers: string[];
      preferences?: Record<string, string>;
    }>("/chat/memory", { signal, authenticated: true, expectedUser: user }),
  );
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function clear() {
    setBusy(true);
    setError(undefined);
    try {
      await apiRequest("/chat/memory", {
        method: "DELETE",
        authenticated: true,
        expectedUser: user,
      });
      setConfirming(false);
      r.refresh();
    } catch {
      setError("无法清除 AI 聊天记忆");
    } finally {
      setBusy(false);
    }
  }
  const data = r.data;
  // Only values this screen can name; anything else from the server is left out.
  const preferences = Object.entries(data?.preferences ?? {}).flatMap(
    ([key, value]) => {
      const label = PREFERENCE_LABELS[`${key}.${value}`];
      return label ? [label] : [];
    },
  );
  const empty =
    !!data &&
    !data.language &&
    data.tickers.length === 0 &&
    preferences.length === 0;
  const value = (words: string) => (
    <Copy size={14} muted>
      {words}
    </Copy>
  );
  return (
    <SettingsGroup
      label="AI 聊天记忆"
      action={
        data && !empty ? (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            hitSlop={10}
            onPress={() => (confirming ? void clear() : setConfirming(true))}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              opacity: busy || pressed ? 0.6 : 1,
            })}
          >
            <SymbolView
              name={{ ios: "trash", android: "delete", web: "delete" }}
              size={14}
              tintColor={t.negative}
            />
            <Copy size={13} bold color={t.negative}>
              {confirming ? "再点一次清除" : "清除记忆"}
            </Copy>
          </Pressable>
        ) : undefined
      }
    >
      <SettingsNote>
        <Copy size={13} muted>
          AI
          聊天会跨对话记住你常用的语言、它帮你查过的股票，以及你在聊天里明确说过的偏好（比如「回答短一点」「我做长线」），这样简短的问题也能看懂。它不会记住价格或其他数字，这些每次都会重新查。
        </Copy>
      </SettingsNote>
      {confirming && (
        <SettingsNote>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <View style={{ flexShrink: 1 }}>
              <Copy size={13}>你的对话不会被删除。此操作无法撤销。</Copy>
            </View>
            <Button
              size="sm"
              disabled={busy}
              onPress={() => setConfirming(false)}
            >
              取消
            </Button>
          </View>
        </SettingsNote>
      )}
      {!!error && (
        <SettingsNote>
          <Failure message={error} />
        </SettingsNote>
      )}
      {!data ? (
        <SettingsNote>
          {r.error ? (
            <Failure message="无法加载 AI 聊天记忆" retry={r.refresh} />
          ) : (
            <View style={{ gap: 12 }}>
              <Skeleton width="40%" />
              <Skeleton width="70%" />
            </View>
          )}
        </SettingsNote>
      ) : (
        <>
          <SettingsRow
            icon={{ ios: "character.bubble", android: "translate" }}
            label="常用语言"
          >
            {value(
              data.language === "zh"
                ? "中文"
                : data.language === "en"
                  ? "英文"
                  : "暂无",
            )}
          </SettingsRow>
          <SettingsRow
            icon={{ ios: "slider.horizontal.3", android: "tune" }}
            label="回答偏好"
          >
            {value(preferences.length ? preferences.join(" · ") : "暂无")}
          </SettingsRow>
          <SettingsRow
            icon={{ ios: "brain", android: "psychology" }}
            label="查得最多的股票"
            stacked={data.tickers.length > 0}
          >
            {data.tickers.length ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {data.tickers.map((ticker) => (
                  <View
                    key={ticker}
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 3,
                      borderRadius: 6,
                      borderWidth: 1,
                      borderColor: t.border,
                      backgroundColor: t.tint,
                    }}
                  >
                    <Copy size={13} localize={false}>
                      {ticker}
                    </Copy>
                  </View>
                ))}
              </View>
            ) : (
              value("暂无")
            )}
          </SettingsRow>
        </>
      )}
    </SettingsGroup>
  );
}

export default function Settings() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const initial = TABS.some(([key]) => key === params.tab)
    ? params.tab!
    : "account";
  // A new ?tab= link remounts the page on that tab.
  return <SettingsTabs key={initial} initial={initial} />;
}

function SettingsTabs({ initial }: { initial: string }) {
  const [tab, setTab] = useState(initial);
  const signedInUser = useAuth().session?.user.id;
  const desktop = useDesktop();
  const body =
    tab === "preferences" ? (
      <SettingsSection title="显示偏好">
        <View style={{ gap: 24 }}>
          <Preferences />
          <AssistantPreferences />
          {!!signedInUser && (
            <>
              <ChatMemory user={signedInUser} />
              <SettingsGroup label="我的分享">
                <ShareLinksSettings user={signedInUser} />
              </SettingsGroup>
              <CommunityCommentsSettings user={signedInUser} />
            </>
          )}
        </View>
      </SettingsSection>
    ) : (
      <AuthGate inline title="设置" skeleton={<FormSkeleton fields={3} />}>
        {tab === "account" ? <Account /> : <ApiKeys />}
      </AuthGate>
    );
  return (
    <Page
      title="设置"
      hideTitle
      floatingHeader={
        desktop ? undefined : (
          <Filters values={TABS} value={tab} onChange={setTab} />
        )
      }
    >
      {desktop ? (
        // The Web's settings column: max-w-[47.5rem], tabs then the section, 32 apart.
        <View
          style={{ width: "100%", maxWidth: 760, alignSelf: "center", gap: 32 }}
        >
          <View style={{ alignSelf: "flex-start" }}>
            <Filters values={TABS} value={tab} onChange={setTab} />
          </View>
          <View>{body}</View>
        </View>
      ) : (
        body
      )}
    </Page>
  );
}
