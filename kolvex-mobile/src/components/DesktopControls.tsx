// The Web's desktop filter controls (SearchInput and Select) for wide windows: a rounded
// search field, and a select whose options open in a menu under it.
import {
  useRef,
  useState,
  type ComponentProps,
  type ComponentRef,
  type ReactNode,
} from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import { SymbolView } from "expo-symbols";
import { useText } from "../lib/i18n";
import { useTheme } from "../lib/theme";
import { Button, Copy } from "./UI";

const HEIGHT = 40;

export function ToolbarSearch({
  value,
  onChange,
  placeholder,
  invalid,
  characters,
  maxLength,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  invalid?: boolean;
  /** Upper-case keyboard, for tickers. */
  characters?: boolean;
  maxLength?: number;
}) {
  const t = useTheme();
  const text = useText();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  return (
    <Pressable
      accessible={false}
      onPress={() => input.current?.focus()}
      style={{
        height: HEIGHT,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingHorizontal: 14,
        borderRadius: HEIGHT / 2,
        borderWidth: 1,
        borderColor: invalid ? t.negative : t.rim,
        backgroundColor: t.field,
      }}
    >
      <SymbolView
        name={{ ios: "magnifyingglass", android: "search", web: "search" }}
        size={14}
        tintColor={t.secondary}
      />
      <TextInput
        ref={input}
        value={value}
        onChangeText={onChange}
        accessibilityLabel={text(placeholder)}
        placeholder={text(placeholder)}
        placeholderTextColor={t.secondary}
        autoCapitalize={characters ? "characters" : "none"}
        autoCorrect={false}
        spellCheck={false}
        maxLength={maxLength}
        style={{ flex: 1, minWidth: 0, color: t.text, fontSize: 14 }}
      />
      {!!value && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={text("清除")}
          hitSlop={8}
          onPress={() => onChange("")}
        >
          <SymbolView
            name={{
              ios: "xmark.circle.fill",
              android: "cancel",
              web: "cancel",
            }}
            size={14}
            tintColor={t.secondary}
          />
        </Pressable>
      )}
    </Pressable>
  );
}

export function SelectMenu<T extends string>({
  label,
  value,
  options,
  disabled = false,
  compact = false,
  onChange,
}: {
  /** What the control chooses, for screen readers. */
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  disabled?: boolean;
  /** The chart's 28px control strip, at the foot of the page: its menu opens upwards. */
  compact?: boolean;
  onChange: (value: T) => void;
}) {
  const t = useTheme();
  const text = useText();
  const { height: windowHeight } = useWindowDimensions();
  const trigger = useRef<ComponentRef<typeof View>>(null);
  const [anchor, setAnchor] = useState<ViewStyle | null>(null);
  const current = options.find(([key]) => key === value)?.[1] ?? "";
  const open = () =>
    trigger.current?.measureInWindow((x, y, width, height) =>
      setAnchor(
        compact
          ? {
              left: x,
              bottom: windowHeight - y + 4,
              width: Math.max(width, 112),
            }
          : { left: x, top: y + height + 4, width },
      ),
    );
  return (
    <>
      <Pressable
        ref={trigger}
        accessibilityRole="button"
        accessibilityLabel={`${text(label)}: ${text(current)}`}
        accessibilityState={{ expanded: !!anchor, disabled }}
        disabled={disabled}
        onPress={open}
        style={({ pressed }) => ({
          height: compact ? 28 : HEIGHT,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: compact ? 6 : 8,
          paddingHorizontal: compact ? 10 : 14,
          borderRadius: HEIGHT / 2,
          borderWidth: 1,
          borderColor: t.rim,
          backgroundColor: pressed ? t.wash : t.field,
        })}
      >
        <Copy size={compact ? 12 : 14} bold={compact} lines={1}>
          {current}
        </Copy>
        <SymbolView
          name={{
            ios: "chevron.down",
            android: "expand_more",
            web: "expand_more",
          }}
          size={compact ? 9 : 11}
          tintColor={t.secondary}
        />
      </Pressable>
      <Menu at={anchor} onClose={() => setAnchor(null)}>
        {options.map(([key, name]) => {
          const selected = key === value;
          return (
            <Pressable
              key={key}
              accessibilityRole="menuitem"
              accessibilityState={{ selected }}
              onPress={() => {
                setAnchor(null);
                onChange(key);
              }}
              style={({ pressed }) => ({
                height: 34,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                paddingHorizontal: 10,
                borderRadius: 10,
                backgroundColor: pressed ? t.wash : "transparent",
              })}
            >
              <Copy size={14} bold={selected}>
                {name}
              </Copy>
              {selected && (
                <SymbolView
                  name={{
                    ios: "checkmark",
                    android: "check",
                    web: "check",
                  }}
                  size={12}
                  tintColor={t.text}
                />
              )}
            </Pressable>
          );
        })}
      </Menu>
    </>
  );
}

/** The menu surface both controls open: a card under the trigger; a press outside closes it. */
function Menu({
  at,
  onClose,
  onDismiss,
  children,
}: {
  at: ViewStyle | null;
  onClose: () => void;
  onDismiss?: () => void;
  children: ReactNode;
}) {
  const t = useTheme();
  const text = useText();
  return (
    <Modal
      transparent
      visible={!!at}
      animationType="none"
      onRequestClose={onClose}
      onDismiss={onDismiss}
    >
      <Pressable
        accessibilityLabel={text("关闭")}
        style={{ flex: 1 }}
        onPress={onClose}
      />
      {/* A sibling, not a child: an accessible parent would hide the items from VoiceOver. */}
      {!!at && (
        <View
          accessibilityRole="menu"
          style={{
            position: "absolute",
            ...at,
            padding: 4,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: t.rim,
            backgroundColor: t.surface,
            shadowColor: "#000",
            shadowOpacity: 0.25,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: 8 },
          }}
        >
          {children}
        </View>
      )}
    </Modal>
  );
}

/** The Web's Popover: free content in the menu's card, opened by any control. */
export function Popover({
  trigger,
  width,
  side = "bottom",
  align = "start",
  children,
}: {
  trigger: (open: () => void, expanded: boolean) => ReactNode;
  width?: number;
  side?: "bottom" | "top" | "left";
  align?: "start" | "end";
  children: (close: () => void) => ReactNode;
}) {
  const window = useWindowDimensions();
  // State, not a ref: `trigger` runs during render and is handed `open`.
  const [box, setBox] = useState<ComponentRef<typeof View> | null>(null);
  const [at, setAt] = useState<ViewStyle | null>(null);
  const close = () => setAt(null);
  const open = () =>
    box?.measureInWindow((x, y, boxWidth, height) =>
      setAt({
        width,
        ...(side === "left"
          ? {
              right: window.width - x + 6,
              top: y,
              maxHeight: window.height - y - 16,
            }
          : {
              ...(align === "end"
                ? { right: window.width - x - boxWidth }
                : { left: x }),
              ...(side === "top"
                ? { bottom: window.height - y + 4, maxHeight: y - 20 }
                : {
                    top: y + height + 4,
                    maxHeight: window.height - y - height - 20,
                  }),
            }),
      }),
    );
  return (
    <>
      <View ref={setBox} collapsable={false}>
        {trigger(open, !!at)}
      </View>
      <Menu at={at} onClose={close}>
        {!!at && (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            style={{ flexGrow: 0 }}
            bounces={false}
          >
            {children(close)}
          </ScrollView>
        )}
      </Menu>
    </>
  );
}

type Symbol = ComponentProps<typeof SymbolView>["name"];

/** A button whose commands open in a menu under its right edge, like the Web's DropdownMenu. */
export function ActionMenu({
  label,
  icon,
  items,
}: {
  label: string;
  icon: Symbol;
  items: {
    label: string;
    icon: Symbol;
    danger?: boolean;
    onPress: () => void;
  }[];
}) {
  const t = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const trigger = useRef<ComponentRef<typeof View>>(null);
  const chosen = useRef<(() => void) | null>(null);
  const [at, setAt] = useState<ViewStyle | null>(null);
  // iOS refuses to present a sheet while this menu's modal is still leaving, so the
  // command runs once it has gone. Only iOS reports that moment.
  const run = () => {
    const command = chosen.current;
    chosen.current = null;
    command?.();
  };
  return (
    <>
      <View ref={trigger} collapsable={false}>
        <Button
          size="sm"
          icon={<SymbolView name={icon} size={14} tintColor={t.text} />}
          onPress={() =>
            trigger.current?.measureInWindow((x, y, width, height) =>
              setAt({
                right: windowWidth - x - width,
                top: y + height + 4,
                width: 224,
              }),
            )
          }
        >
          {label}
        </Button>
      </View>
      <Menu at={at} onClose={() => setAt(null)} onDismiss={run}>
        {items.map((item) => {
          const color = item.danger ? t.negative : t.text;
          return (
            <Pressable
              key={item.label}
              accessibilityRole="menuitem"
              onPress={() => {
                chosen.current = item.onPress;
                setAt(null);
                if (Platform.OS !== "ios") run();
              }}
              style={({ pressed }) => ({
                minHeight: 36,
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                paddingHorizontal: 10,
                borderRadius: 10,
                backgroundColor: pressed ? t.wash : "transparent",
              })}
            >
              <SymbolView name={item.icon} size={15} tintColor={color} />
              <Copy size={14} color={color}>
                {item.label}
              </Copy>
            </Pressable>
          );
        })}
      </Menu>
    </>
  );
}
