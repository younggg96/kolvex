import { SymbolView } from "expo-symbols";
import { Pressable, TextInput, View } from "react-native";
import { useText } from "../lib/i18n";
import { useTheme } from "../lib/theme";

/**
 * The Web's desktop SearchInput: a rounded field with a leading magnifier and a
 * clear button. `compact` is its `size="sm"` (32px tall) form used inside list cards.
 */
export function SearchPill({
  value,
  onChange,
  placeholder,
  width = 288,
  compact = false,
  autoCapitalize = "characters",
  onSubmit,
  autoFocus = false,
}: {
  value: string;
  onChange: (value: string) => void;
  /** Chinese source text; translated through useText. */
  placeholder: string;
  width?: number | `${number}%`;
  compact?: boolean;
  autoCapitalize?: "none" | "characters";
  /** Return key: runs a search that is not live (the X ticker filter). */
  onSubmit?: () => void;
  autoFocus?: boolean;
}) {
  const t = useTheme();
  const text = useText();
  const height = compact ? 36 : 44;
  return (
    <View
      style={{
        width,
        maxWidth: "100%",
        height,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingHorizontal: compact ? 12 : 14,
        borderRadius: height / 2,
        borderWidth: 1,
        borderColor: t.rim,
        backgroundColor: t.field,
      }}
    >
      <SymbolView
        name={{ ios: "magnifyingglass", android: "search", web: "search" }}
        size={compact ? 13 : 15}
        tintColor={t.secondary}
      />
      <TextInput
        value={value}
        autoFocus={autoFocus}
        onChangeText={onChange}
        placeholder={text(placeholder)}
        placeholderTextColor={t.secondary}
        accessibilityLabel={text(placeholder)}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        returnKeyType={onSubmit ? "search" : undefined}
        onSubmitEditing={onSubmit}
        style={{
          flex: 1,
          color: t.text,
          fontSize: compact ? 13 : 14,
          paddingVertical: 0,
        }}
      />
      {!!value && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={text("清除筛选")}
          hitSlop={8}
          onPress={() => onChange("")}
        >
          <SymbolView
            name={{ ios: "xmark", android: "close", web: "close" }}
            size={13}
            tintColor={t.secondary}
          />
        </Pressable>
      )}
    </View>
  );
}
