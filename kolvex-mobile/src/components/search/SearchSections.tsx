import { Children, createContext, useContext, useState } from "react";
import type { ReactNode } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Copy, Glass } from "../UI";
import { useDesktop } from "../../lib/layout";
import { useTheme } from "../../lib/theme";

/** Rows sit two abreast when one kind of result has a wide page to itself. */
const PairedRows = createContext(false);

/**
 * Search results on a wide window: what is said about the query on the left, money
 * flows on the right. With only one of the two, its cards take the full width instead
 * of leaving half the page empty.
 */
export function ResultColumns({
  main,
  flows,
  wide,
}: {
  main: ReactNode[];
  flows: ReactNode[];
  wide: boolean;
}) {
  if (!wide || !main.length || !flows.length)
    return (
      <PairedRows.Provider value={wide}>
        <View style={{ gap: 24 }}>
          {main}
          {flows}
        </View>
      </PairedRows.Provider>
    );
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 24 }}>
      <View style={{ flex: 1, minWidth: 0, gap: 24 }}>{main}</View>
      <View style={{ flex: 1, minWidth: 0, gap: 24 }}>{flows}</View>
    </View>
  );
}

/** A group's rows: plain on phones, inside the Web's list card on wide windows. */
export function ResultList({ children }: { children: ReactNode }) {
  const desktop = useDesktop();
  const rows = Children.toArray(children);
  const paired = useContext(PairedRows) && rows.length > 1;
  if (!desktop) return <View>{children}</View>;
  return (
    <Glass
      style={{
        padding: 8,
        flexDirection: paired ? "row" : "column",
        flexWrap: paired ? "wrap" : "nowrap",
      }}
    >
      {paired
        ? rows.map((row, index) => (
            <View key={index} style={{ width: "50%" }}>
              {row}
            </View>
          ))
        : rows}
    </Glass>
  );
}

/** A titled block of search picks; the screen decides where the block sits. */
export function SearchGroup({
  title,
  action,
  onAction,
  children,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
  children: ReactNode;
}) {
  return (
    <View style={{ gap: 12 }}>
      <View
        style={{
          minHeight: 24,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Copy bold>{title}</Copy>
        {!!action && (
          <Pressable accessibilityRole="button" onPress={onAction} hitSlop={10}>
            <Copy size={14} muted>
              {action}
            </Copy>
          </Pressable>
        )}
      </View>
      {children}
    </View>
  );
}

export function PillRow({ children }: { children: ReactNode }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={{ marginHorizontal: -16 }}
      contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}
    >
      {children}
    </ScrollView>
  );
}

export function Pill({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        height: 44,
        maxWidth: 240,
        paddingHorizontal: 16,
        justifyContent: "center",
        borderRadius: 22,
        borderWidth: 1,
        borderColor: t.border,
        backgroundColor: pressed ? t.border : t.tint,
      })}
    >
      <Copy size={14} bold localize={false} lines={1}>
        {label}
      </Copy>
    </Pressable>
  );
}

export function ResultRow({
  title,
  detail,
  leading,
  trailing,
  onPress,
}: {
  title: string;
  detail: ReactNode;
  /** A company logo or icon before the text. */
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress: () => void;
}) {
  const t = useTheme();
  const desktop = useDesktop();
  const [hover, setHover] = useState(false);
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        // Wide windows: the Web's rows have no rules, only a wash under the pointer.
        borderBottomWidth: desktop ? 0 : 1,
        borderBottomColor: t.border,
        borderRadius: desktop ? 16 : 0,
        paddingRight: desktop ? 12 : 0,
        backgroundColor: desktop && hover ? t.field : "transparent",
      }}
    >
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        onHoverIn={() => setHover(true)}
        onHoverOut={() => setHover(false)}
        style={({ pressed }) => ({
          flex: 1,
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          paddingVertical: desktop ? 10 : 14,
          paddingLeft: desktop ? 12 : 0,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        {leading}
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Copy bold={desktop} localize={false} lines={1}>
            {title}
          </Copy>
          <Copy size={14} muted localize={false} lines={1}>
            {detail}
          </Copy>
        </View>
      </Pressable>
      {trailing}
    </View>
  );
}
