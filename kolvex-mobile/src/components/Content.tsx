import GlassTabs, { glassTabsAvailable } from "./native/GlassTabs";
import { usePreferences } from "../state/Preferences";
import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type PropsWithChildren,
} from "react";
import {
  Image,
  Linking,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { router } from "expo-router";
import { apiURL } from "../lib/config";
import { useAuth } from "../state/Auth";
import { GlassView } from "expo-glass-effect";
import { useText } from "../lib/i18n";
import { useTheme } from "../lib/theme";
import {
  Button,
  Chip,
  Copy,
  Empty,
  Failure,
  Page,
  LoadingStatus,
  phone,
  useLiquidGlass,
} from "./UI";
import { visualText } from "../lib/answerVisual";
import { textBlocks } from "../lib/markdownBlocks";
import { parseChartSpec } from "../lib/markdownChart";
import { AnswerVisual } from "./AnswerVisual";
import { MarkdownChart } from "./MarkdownChart";
import { MarkdownTable } from "./MarkdownTable";
import {
  isBareTicker,
  isSymbolShape,
  normalizeSymbol,
  splitStockMentions,
} from "../lib/stockMentions";
import { safeExternal } from "../lib/links";

export function AuthGate({
  title,
  children,
  inline = false,
  skeleton,
}: PropsWithChildren<{
  title: string;
  inline?: boolean;
  skeleton: React.ReactNode;
}>) {
  const auth = useAuth();
  let boundary: React.ReactNode;
  if (!auth.ready) boundary = <LoadingStatus>{skeleton}</LoadingStatus>;
  else if (!auth.session)
    boundary = (
      <>
        <Empty
          title="登录后继续"
          message="使用现有 Kolvex 账户，读取与你网页端相同的内容。"
        />
        <Button onPress={() => router.push("/account")}>登录账户</Button>
      </>
    );
  else if (!apiURL)
    boundary = (
      <Empty
        title="尚未连接后端"
        message="请配置 API 地址后重新启动应用。此页面不会使用演示数据替代你的账户内容。"
      />
    );
  else
    return (
      <View
        key={auth.session.user.id}
        style={inline ? { gap: 16 } : { flex: 1 }}
      >
        {children}
      </View>
    );
  return inline ? (
    <View style={{ gap: 16 }}>{boundary}</View>
  ) : (
    <Page title={title}>{boundary}</Page>
  );
}
export function Field({
  label,
  hideLabel = false,
  error,
  trailing,
  size = "md",
  ...props
}: ComponentProps<typeof TextInput> & {
  /** `lg` is the Web's sign-in field (Input variant="auth": h-12, px-4). */
  size?: "md" | "lg";
  label: string;
  hideLabel?: boolean;
  error?: string;
  /** A control inside the pill after the text, such as a show-password eye. */
  trailing?: React.ReactNode;
}) {
  const t = useTheme();
  const glass = useLiquidGlass();
  const text = useText();
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  useEffect(() => {
    if (error) input.current?.focus();
  }, [error]);
  return (
    <View style={{ gap: 8 }}>
      {!hideLabel && (
        <Copy size={14} bold>
          {label}
        </Copy>
      )}
      <GlassView
        glassEffectStyle={glass ? "regular" : "none"}
        colorScheme={t.dark ? "dark" : "light"}
        style={{
          flexDirection: "row",
          alignItems: "center",
          // The Web's h-10 px-3.5 field; text stays 16px so iOS never zooms, as on the Web.
          paddingLeft: phone(size === "lg" ? 16 : 14),
          paddingRight: trailing ? 4 : phone(size === "lg" ? 16 : 14),
          borderRadius: props.multiline ? 24 : 999,
          borderWidth: glass && !error ? 0 : 1,
          borderColor: error ? t.negative : t.rim,
          backgroundColor: glass ? undefined : t.field,
        }}
      >
        <TextInput
          ref={input}
          accessibilityLabel={text(label)}
          accessibilityHint={error ? text(error) : undefined}
          placeholderTextColor={t.secondary}
          {...props}
          style={[
            {
              flex: 1,
              minHeight: phone(size === "lg" ? 48 : 40),
              color: t.text,
              fontSize: phone(16),
              paddingVertical: phone(8),
            },
            props.style,
          ]}
        />
        {trailing}
      </GlassView>
      {!!error && <Failure message={error} />}
    </View>
  );
}
export function SourceLink({
  url,
  children,
}: PropsWithChildren<{ url: string }>) {
  const [error, setError] = useState<string>();
  const safe = safeExternal(url);
  if (!safe)
    return (
      <Copy size={12} muted>
        来源链接不可用
      </Copy>
    );
  return (
    <View style={{ gap: 8 }}>
      <Button
        onPress={() => {
          void Linking.openURL(safe).catch(() =>
            setError("无法打开链接，请稍后重试。"),
          );
        }}
      >
        {children ?? "查看来源 ↗"}
      </Button>
      {!!error && <Failure message={error} />}
    </View>
  );
}
export function Filters({
  values,
  value,
  onChange,
  disabled = false,
  stretch = false,
  size = "md",
  maxWidth,
}: {
  size?: "sm" | "md";
  /** The widest the track may grow before it scrolls (iOS glass tabs). */
  maxWidth?: number;
  values: readonly (readonly [string, string])[];
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  /** Fill the row and share it equally, like the Web's full-width segmented control. */
  stretch?: boolean;
}) {
  const t = useTheme();
  const glass = useLiquidGlass();
  // iOS draws the track and its moving pill natively in Liquid Glass.
  if (glass && glassTabsAvailable)
    return (
      <GlassTabs
        values={values}
        value={value}
        onChange={onChange}
        size={size}
        stretch={stretch}
        disabled={disabled}
        maxWidth={maxWidth}
      />
    );
  const chips = values.map(([key, name]) => (
    <View key={key} style={stretch ? { flex: 1 } : undefined}>
      <Chip
        bare
        size={size}
        disabled={disabled}
        selected={key === value}
        onPress={() => onChange(key)}
      >
        {name}
      </Chip>
    </View>
  ));
  if (stretch)
    return (
      <GlassView
        glassEffectStyle={glass ? "regular" : "none"}
        colorScheme={t.dark ? "dark" : "light"}
        style={{
          flexDirection: "row",
          gap: 3,
          padding: 3,
          borderRadius: 999,
          borderWidth: glass ? 0 : 1,
          borderColor: t.rim,
          backgroundColor: glass ? undefined : t.field,
        }}
      >
        {chips}
      </GlassView>
    );
  return (
    <GlassView
      glassEffectStyle={glass ? "regular" : "none"}
      colorScheme={t.dark ? "dark" : "light"}
      style={{
        alignSelf: "flex-start",
        maxWidth: "100%",
        borderRadius: 999,
        borderWidth: glass ? 0 : 1,
        borderColor: t.rim,
        backgroundColor: glass ? undefined : t.field,
        overflow: "hidden",
      }}
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ gap: 3, padding: 3 }}
      >
        {chips}
      </ScrollView>
    </GlassView>
  );
}
export function Pager({
  page,
  hasMore,
  loading,
  onChange,
}: {
  page: number;
  hasMore: boolean;
  loading: boolean;
  onChange: (v: number) => void;
}) {
  const { locale } = usePreferences();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 8,
      }}
    >
      <Button
        disabled={page === 1 || loading}
        onPress={() => onChange(page - 1)}
      >
        上一页
      </Button>
      <Copy size={12} muted>
        {locale === "en" ? `Page ${page}` : <>第 {page} 页</>}
      </Copy>
      <Button disabled={!hasMore || loading} onPress={() => onChange(page + 1)}>
        下一页
      </Button>
    </View>
  );
}
export function ResourceState({
  resource,
  empty = false,
  message = "",
  skeleton,
}: {
  resource: {
    loading: boolean;
    data?: unknown;
    error?: string;
    refresh: () => void;
  };
  empty?: boolean;
  message?: string;
  /** Placeholder in the shape of the content this state stands in for. */
  skeleton: React.ReactNode;
}) {
  return (
    <>
      {!!resource.error && (
        <Failure message={resource.error} retry={resource.refresh} />
      )}
      {resource.error?.includes("登录") && (
        <Button onPress={() => router.push("/account")}>管理登录</Button>
      )}
      {resource.loading && !resource.data ? (
        <LoadingStatus>{skeleton}</LoadingStatus>
      ) : !resource.error && empty ? (
        <Empty title="暂无内容" message={message} />
      ) : null}
    </>
  );
}
/** A fenced block: `chart` draws its chart, anything else keeps its text as written. */
function CodeBlock({ language, text }: { language: string; text: string }) {
  const t = useTheme();
  const spec = language === "chart" ? parseChartSpec(text) : null;
  if (spec) return <MarkdownChart spec={spec} />;
  return (
    <View style={{ padding: 12, borderRadius: 16, backgroundColor: t.wash }}>
      <Copy size={13} selectable>
        {text}
      </Copy>
    </View>
  );
}
// Render native text, never execute report HTML or inject it into a WebView.
/**
 * The small Markdown subset AI answers use. Stock mentions follow the Web's rules
 * (lib/stockMentions.ts): `$TICKER`, `` `TICKER` `` and tickers the reader already
 * named become links to that stock; ordinary capitals such as AI or EPS stay text.
 */
export function TextBody({
  text,
  symbols = [],
  size = 16,
  lineHeight,
  gap = 12,
  headingGap = 0,
  visuals = false,
}: {
  text: string;
  /** Chat answers: small charts under blocks that state adjacent, labelled figures. */
  visuals?: boolean;
  /** Body size in the Web's desktop px; chat prose uses 15 (text-[0.9375rem]). */
  size?: number;
  lineHeight?: number;
  gap?: number;
  /** Extra room above a heading that follows other text. */
  headingGap?: number;
  /** Tickers already identified for this text, such as the ones the reader asked about. */
  symbols?: readonly string[];
}) {
  const theme = useTheme();
  const [linkError, setLinkError] = useState(false);
  const universe = new Set(
    symbols.map(normalizeSymbol).filter((symbol) => isSymbolShape(symbol)),
  );
  const stock = (symbol: string, key: string) => (
    <Text
      key={key}
      accessibilityRole="link"
      style={{ color: theme.accent, fontWeight: "600" }}
      onPress={() => router.push(`/stock/${encodeURIComponent(symbol)}`)}
    >
      {symbol}
    </Text>
  );
  const mentions = (value: string, key: number) =>
    value.split(/(`[^`\n]+`)/g).flatMap((piece, i) => {
      const code = /^`([^`]+)`$/.exec(piece);
      if (code) {
        const raw = code[1].trim();
        const symbol = normalizeSymbol(raw);
        // Same caps convention as prose: `AVGO` is a ticker, `code` is a word.
        return raw === raw.toUpperCase() &&
          isSymbolShape(symbol) &&
          isBareTicker(symbol)
          ? [stock(symbol, `${key}-${i}`)]
          : [code[1]];
      }
      return splitStockMentions(piece, universe).map((part, j) =>
        typeof part === "string"
          ? part
          : stock(part.symbol, `${key}-${i}-${j}`),
      );
    });
  const inline = (value: string) =>
    value
      .split(/(\*\*[^*]+\*\*|\[[^\]]+\]\(https:\/\/[^)\s]+\))/g)
      .map((part, index) => {
        if (part.startsWith("**") && part.endsWith("**"))
          return (
            <Text key={index} style={{ fontWeight: "600" }}>
              {mentions(part.slice(2, -2), index)}
            </Text>
          );
        const link = /^\[([^\]]+)\]\((https:\/\/[^)\s]+)\)$/.exec(part);
        const url = link && safeExternal(link[2]);
        if (link && url)
          return (
            <Text
              key={index}
              accessibilityRole="link"
              style={{ color: theme.accent, textDecorationLine: "underline" }}
              onPress={() => {
                void Linking.openURL(url).catch(() => setLinkError(true));
              }}
            >
              {link[1]}
            </Text>
          );
        return <Text key={index}>{mentions(part, index)}</Text>;
      });
  const visual = (markdown: string) => {
    const plain = visuals ? visualText(markdown) : undefined;
    return plain ? <AnswerVisual text={plain} /> : null;
  };
  return (
    <View style={{ gap }}>
      {textBlocks(text).map((block, i) =>
        block.kind === "rule" ? (
          <View key={i} style={{ height: 1, backgroundColor: theme.border }} />
        ) : block.kind === "code" ? (
          <CodeBlock key={i} language={block.language} text={block.text} />
        ) : block.kind === "table" ? (
          <MarkdownTable
            key={i}
            header={block.header}
            rows={block.rows}
            render={inline}
          />
        ) : block.kind === "bullet" ? (
          <View key={i} style={{ flexDirection: "row", gap: 8 }}>
            <Copy size={size} localize={false}>
              •
            </Copy>
            <View style={{ flex: 1, gap: 12 }}>
              <Copy size={size} lineHeight={lineHeight} selectable>
                {inline(block.text)}
              </Copy>
              {visual(block.text)}
            </View>
          </View>
        ) : (
          <View
            key={i}
            style={{
              gap: 12,
              paddingTop: i && block.kind === "heading" ? headingGap : 0,
            }}
          >
            <Copy
              selectable
              bold={block.kind === "heading"}
              size={block.kind === "heading" ? size + 2 : size}
              lineHeight={lineHeight}
            >
              {inline(block.text)}
            </Copy>
            {block.kind === "paragraph" ? visual(block.text) : null}
          </View>
        ),
      )}
      {linkError && <Failure message="无法打开来源链接，请稍后重试。" />}
    </View>
  );
}
export function EditorialImage({
  image,
}: {
  image: { url: string; caption: string; credit: string; source_page: string };
}) {
  const [failed, setFailed] = useState(false);
  const url = safeExternal(image.url);
  if (!url || failed)
    return (
      <Copy size={12} muted>
        {image.caption || "图片暂不可用"}
      </Copy>
    );
  return (
    <View style={{ gap: 8 }}>
      <Image
        source={{ uri: url }}
        accessibilityLabel={image.caption || "日报配图"}
        style={{ width: "100%", aspectRatio: 16 / 9, borderRadius: 16 }}
        resizeMode="cover"
        onError={() => setFailed(true)}
      />
      <Copy size={12} muted>
        {image.caption}
        {image.credit ? ` · ${image.credit}` : ""}
      </Copy>
      {image.source_page && (
        <SourceLink url={image.source_page}>图片来源 ↗</SourceLink>
      )}
    </View>
  );
}
