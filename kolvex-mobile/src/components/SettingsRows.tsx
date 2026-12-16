// The Web's settings building blocks (components/ui/settings-group.tsx, switch.tsx and
// segmented-control.tsx): a small muted label above a rounded card of rows, each with its
// name on the left and one control on the right.
import { useState, type ComponentProps, type ReactNode } from "react";
import { Pressable, ScrollView, Switch, View } from "react-native";
import { SymbolView } from "expo-symbols";
import { useText } from "../lib/i18n";
import { isMac, useDesktop } from "../lib/layout";
import { useTheme } from "../lib/theme";
import { Copy } from "./UI";

type SymbolName = ComponentProps<typeof SymbolView>["name"];
/** An SF Symbol with its Material name. */
export type RowIcon = { ios: string; android: string };
const symbol = (icon: RowIcon) =>
  ({ ...icon, web: icon.android }) as SymbolName;

/** The ⓘ beside a name; its note opens underneath (the Web's InfoTip). */
function InfoButton({
  name,
  open,
  onToggle,
}: {
  name: string;
  open: boolean;
  onToggle: () => void;
}) {
  const t = useTheme();
  const text = useText();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${text("说明")} · ${text(name)}`}
      accessibilityState={{ expanded: open }}
      hitSlop={12}
      onPress={onToggle}
      style={{ padding: 2 }}
    >
      <SymbolView
        name={{ ios: "info.circle", android: "info", web: "info" }}
        size={14}
        tintColor={open ? t.text : t.secondary}
      />
    </Pressable>
  );
}

export function SettingsGroup({
  label,
  note,
  action,
  children,
}: {
  label?: string;
  note?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      {!!(label || action) && (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            paddingHorizontal: 4,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Copy size={13} bold muted>
              {label ?? ""}
            </Copy>
            {!!note && !!label && (
              <InfoButton
                name={label}
                open={open}
                onToggle={() => setOpen((value) => !value)}
              />
            )}
          </View>
          {action}
        </View>
      )}
      {open && !!note && (
        <View style={{ paddingHorizontal: 4 }}>
          <Copy size={12} muted>
            {note}
          </Copy>
        </View>
      )}
      <View
        style={{
          borderRadius: 16,
          borderWidth: 1,
          borderColor: t.border,
          backgroundColor: t.surface,
          overflow: "hidden",
        }}
      >
        {/* Every row draws a line above itself; the card's edge hides the first one. */}
        <View style={{ marginTop: -1 }}>{children}</View>
      </View>
    </View>
  );
}

export function SettingsRow({
  icon,
  label,
  note,
  warning,
  stacked = false,
  localize = true,
  children,
}: {
  icon?: RowIcon;
  label: string;
  note?: string;
  /** An amber line under the name. */
  warning?: string;
  /** The control under the name, for wide ones. */
  stacked?: boolean;
  localize?: boolean;
  children?: ReactNode;
}) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const name = (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        flexShrink: 1,
      }}
    >
      {icon && (
        <SymbolView name={symbol(icon)} size={16} tintColor={t.secondary} />
      )}
      <View style={{ flexShrink: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Copy size={15} bold localize={localize}>
            {label}
          </Copy>
          {!!note && (
            <InfoButton
              name={label}
              open={open}
              onToggle={() => setOpen((value) => !value)}
            />
          )}
        </View>
        {!!warning && (
          <Copy size={12} color={t.warning}>
            {warning}
          </Copy>
        )}
      </View>
    </View>
  );
  return (
    <View
      style={{
        borderTopWidth: 1,
        borderColor: t.border,
        paddingHorizontal: 16,
        paddingVertical: stacked ? 12 : 10,
        minHeight: 52,
        justifyContent: "center",
        gap: 8,
      }}
    >
      {stacked ? (
        <>
          {name}
          {children}
        </>
      ) : (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
          }}
        >
          {name}
          <View style={{ flexGrow: 1, flexShrink: 1, alignItems: "flex-end" }}>
            {children}
          </View>
        </View>
      )}
      {open && !!note && (
        <Copy size={12} muted>
          {note}
        </Copy>
      )}
    </View>
  );
}

/** Text filling a row of a group, such as an explanation or an empty state. */
export function SettingsNote({ children }: { children: ReactNode }) {
  const t = useTheme();
  return (
    <View
      style={{
        borderTopWidth: 1,
        borderColor: t.border,
        paddingHorizontal: 16,
        paddingVertical: 12,
      }}
    >
      {children}
    </View>
  );
}

/** The system switch on phones; on the Mac the Web's small one, drawn at its size. */
export function SettingsSwitch({
  label,
  value,
  disabled = false,
  onChange,
}: {
  label: string;
  value: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  const t = useTheme();
  const text = useText();
  if (!isMac)
    return (
      <Switch
        accessibilityLabel={text(label)}
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ true: t.brand }}
        thumbColor={value ? t.knob : undefined}
      />
    );
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={text(label)}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      hitSlop={14}
      onPress={() => onChange(!value)}
      style={{
        width: 28,
        height: 16,
        borderRadius: 8,
        padding: 2,
        alignItems: value ? "flex-end" : "flex-start",
        backgroundColor: value ? t.brand : t.washStrong,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <View
        style={{
          width: 12,
          height: 12,
          borderRadius: 6,
          // Off, the knob is white in both themes, as the Web's.
          backgroundColor: value ? t.knob : t.thumb,
        }}
      />
    </Pressable>
  );
}

/** One of several, in a pill track. Scrolls sideways when the row is too narrow. */
export function SettingsSegments<T extends string>({
  label,
  value,
  options,
  disabled = false,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly {
    value: T;
    label: string;
    icon?: RowIcon;
    /** A dot of this colour before the name. */
    swatch?: string;
  }[];
  disabled?: boolean;
  onChange: (value: T) => void;
}) {
  const t = useTheme();
  const text = useText();
  const desktop = useDesktop();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="radiogroup"
      accessibilityLabel={text(label)}
      style={{
        flexGrow: 0,
        maxWidth: "100%",
        borderRadius: 999,
        borderWidth: 1,
        borderColor: t.rim,
        backgroundColor: t.field,
        opacity: disabled ? 0.5 : 1,
      }}
      contentContainerStyle={{ padding: 3, gap: 4 }}
    >
      {options.map((option) => {
        const selected = option.value === value;
        const color = selected ? t.onThumb : t.text;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected, disabled }}
            disabled={disabled}
            hitSlop={{ top: 8, bottom: 8 }}
            onPress={() => {
              if (!selected) onChange(option.value);
            }}
            style={({ pressed }) => ({
              minHeight: 34,
              paddingHorizontal: desktop ? 16 : 12,
              borderRadius: 999,
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              backgroundColor: selected
                ? t.thumb
                : pressed
                  ? t.wash
                  : "transparent",
            })}
          >
            {/* The Web hides these icons on phones. */}
            {option.icon && desktop && (
              <SymbolView
                name={symbol(option.icon)}
                size={14}
                tintColor={color}
              />
            )}
            {!!option.swatch && (
              <View
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: t.rim,
                  backgroundColor: option.swatch,
                }}
              />
            )}
            <Copy size={13} bold color={color}>
              {option.label}
            </Copy>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
