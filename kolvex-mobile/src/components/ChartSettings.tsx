// The Web's ⚙ chart settings dialog (components/youtube/chart/ChartSettingsDialog.tsx):
// zoom anchor, crosshair snapping, extended hours and candle colours.
import { useState } from "react";
import { Modal, Pressable, ScrollView, Switch, View } from "react-native";
import { SymbolView } from "expo-symbols";
import {
  CANDLE_PARTS,
  CHART_COLOR_TOKENS,
  DEFAULT_CHART_SETTINGS,
  tokenColor,
  type CandlePart,
  type ChartColorToken,
  type ChartSettings,
} from "../lib/chart/settings";
import { useText } from "../lib/i18n";
import { useTheme } from "../lib/theme";
import { useChartColors } from "./AdvancedChart";
import { Button, Copy, GlassIconButton } from "./UI";

const PARTS: Record<CandlePart, string> = {
  body: "实体",
  border: "边框",
  wick: "影线",
};
const SCHEMES: readonly [string, ChartColorToken, ChartColorToken][] = [
  ["绿涨红跌", "chart-up", "chart-down"],
  ["红涨绿跌", "chart-down", "chart-up"],
];

export function ChartSettingsDialog({
  visible,
  onClose,
  settings,
  onChange,
  intraday,
}: {
  visible: boolean;
  onClose: () => void;
  settings: ChartSettings;
  onChange: (next: ChartSettings) => void;
  /** Extended hours only exist on minute and hour bars. */
  intraday: boolean;
}) {
  const t = useTheme();
  const text = useText();
  const { resolve } = useChartColors();
  const [picking, setPicking] = useState<string | null>(null);
  const setPart = (
    part: CandlePart,
    patch: Partial<ChartSettings["candles"][CandlePart]>,
  ) =>
    onChange({
      ...settings,
      candles: {
        ...settings.candles,
        [part]: { ...settings.candles[part], ...patch },
      },
    });
  const square = (token: ChartColorToken, size: number) => (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: 3,
        backgroundColor: resolve(tokenColor(token)),
      }}
    />
  );
  return (
    <Modal
      transparent
      visible={visible}
      animationType="fade"
      onRequestClose={onClose}
    >
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
        }}
      >
        <Pressable
          accessibilityLabel={text("关闭")}
          onPress={onClose}
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: "rgba(0,0,0,0.5)",
          }}
        />
        <View
          accessibilityViewIsModal
          style={{
            width: 448,
            maxWidth: "100%",
            maxHeight: "100%",
            borderRadius: 20,
            borderWidth: 1,
            borderColor: t.rim,
            backgroundColor: t.surface,
            overflow: "hidden",
          }}
        >
          <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <View style={{ flex: 1 }}>
                <Copy size={17} bold>
                  图表设置
                </Copy>
              </View>
              <GlassIconButton
                bare
                icon="xmark"
                label="关闭"
                tint={t.secondary}
                onPress={onClose}
              />
            </View>

            <Section title="缩放">
              <Radios
                value={settings.zoomAnchor}
                onChange={(zoomAnchor) => onChange({ ...settings, zoomAnchor })}
                options={[
                  ["cursor", "以光标为中心"],
                  ["right", "以右侧为中心"],
                ]}
              />
            </Section>

            <Section title="十字线吸附">
              <Radios
                value={settings.crosshairSnap}
                onChange={(crosshairSnap) =>
                  onChange({ ...settings, crosshairSnap })
                }
                options={[
                  ["off", "不吸附"],
                  ["close", "收盘价"],
                  ["ohlc", "最近的开高低收"],
                ]}
              />
            </Section>

            <Section title="数据">
              <Toggle
                label="显示盘前、盘后和夜盘"
                hint="仅对分钟和小时 K 线生效，按标的显示可用的盘前、盘后和夜盘数据。"
                muted={!intraday}
                value={settings.extendedHours}
                onChange={(extendedHours) =>
                  onChange({ ...settings, extendedHours })
                }
              />
              <Toggle
                label="高亮盘前盘后时段"
                disabled={!settings.extendedHours}
                value={settings.highlightSession}
                onChange={(highlightSession) =>
                  onChange({ ...settings, highlightSession })
                }
              />
            </Section>

            <Section title="K 线颜色">
              <View style={{ flexDirection: "row", gap: 6, marginBottom: 6 }}>
                {SCHEMES.map(([name, up, down]) => {
                  const on = CANDLE_PARTS.every(
                    (part) =>
                      settings.candles[part].up === up &&
                      settings.candles[part].down === down,
                  );
                  return (
                    <Pressable
                      key={name}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      onPress={() =>
                        onChange({
                          ...settings,
                          candles: {
                            body: { ...settings.candles.body, up, down },
                            border: { ...settings.candles.border, up, down },
                            wick: { ...settings.candles.wick, up, down },
                          },
                        })
                      }
                      style={({ pressed }) => ({
                        height: 34,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                        paddingHorizontal: 12,
                        borderRadius: 17,
                        borderWidth: 1,
                        borderColor: on ? t.secondary : t.border,
                        backgroundColor: on || pressed ? t.wash : "transparent",
                      })}
                    >
                      {square(up, 10)}
                      {square(down, 10)}
                      <Copy size={13} bold muted={!on}>
                        {name}
                      </Copy>
                    </Pressable>
                  );
                })}
              </View>
              {CANDLE_PARTS.map((part) => {
                const paint = settings.candles[part];
                return (
                  <View key={part}>
                    <View
                      style={{
                        minHeight: 42,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 10,
                      }}
                    >
                      <Pressable
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: paint.enabled }}
                        onPress={() =>
                          setPart(part, { enabled: !paint.enabled })
                        }
                        style={{
                          flex: 1,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 10,
                        }}
                      >
                        <SymbolView
                          name={
                            paint.enabled ? "checkmark.square.fill" : "square"
                          }
                          size={17}
                          tintColor={paint.enabled ? t.accent : t.secondary}
                        />
                        <Copy size={14}>{PARTS[part]}</Copy>
                      </Pressable>
                      {(["up", "down"] as const).map((side) => {
                        const key = `${part}-${side}`;
                        return (
                          <Pressable
                            key={side}
                            accessibilityRole="button"
                            accessibilityLabel={`${text(PARTS[part])} · ${text(side === "up" ? "上涨颜色" : "下跌颜色")}`}
                            accessibilityState={{
                              expanded: picking === key,
                              disabled: !paint.enabled,
                            }}
                            disabled={!paint.enabled}
                            onPress={() =>
                              setPicking(picking === key ? null : key)
                            }
                            style={{
                              width: 34,
                              height: 34,
                              borderRadius: 8,
                              borderWidth: 1,
                              borderColor:
                                picking === key ? t.secondary : t.border,
                              backgroundColor: t.wash,
                              alignItems: "center",
                              justifyContent: "center",
                              opacity: paint.enabled ? 1 : 0.4,
                            }}
                          >
                            {square(paint[side], 14)}
                          </Pressable>
                        );
                      })}
                    </View>
                    {/* The swatches open in the row: a second menu over this dialog would cover it. */}
                    {(["up", "down"] as const).map(
                      (side) =>
                        picking === `${part}-${side}` &&
                        paint.enabled && (
                          <View
                            key={side}
                            accessibilityRole="radiogroup"
                            style={{
                              flexDirection: "row",
                              flexWrap: "wrap",
                              justifyContent: "flex-end",
                              gap: 4,
                              paddingBottom: 8,
                            }}
                          >
                            {CHART_COLOR_TOKENS.map((token, index) => (
                              <Pressable
                                key={token}
                                accessibilityRole="radio"
                                accessibilityState={{
                                  checked: paint[side] === token,
                                }}
                                accessibilityLabel={`${text("颜色")} ${index + 1}`}
                                onPress={() => {
                                  setPart(part, { [side]: token });
                                  setPicking(null);
                                }}
                                style={{
                                  width: 32,
                                  height: 32,
                                  borderRadius: 8,
                                  alignItems: "center",
                                  justifyContent: "center",
                                  borderWidth: paint[side] === token ? 2 : 0,
                                  borderColor: t.secondary,
                                }}
                              >
                                {square(token, 16)}
                              </Pressable>
                            ))}
                          </View>
                        ),
                    )}
                  </View>
                );
              })}
            </Section>
            <View style={{ alignItems: "flex-start" }}>
              <Button
                size="sm"
                onPress={() => onChange(DEFAULT_CHART_SETTINGS)}
              >
                恢复默认
              </Button>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Section({
  title,
  children,
}: React.PropsWithChildren<{ title: string }>) {
  const t = useTheme();
  return (
    <View
      style={{
        gap: 6,
        borderTopWidth: 1,
        borderColor: t.border,
        paddingTop: 12,
      }}
    >
      <Copy size={14} bold>
        {title}
      </Copy>
      {children}
    </View>
  );
}

function Radios<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  const t = useTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 20 }}
    >
      {options.map(([key, name]) => {
        const on = key === value;
        return (
          <Pressable
            key={key}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onPress={() => onChange(key)}
            style={{
              minHeight: 34,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
            }}
          >
            <SymbolView
              name={on ? "largecircle.fill.circle" : "circle"}
              size={16}
              tintColor={on ? t.accent : t.secondary}
            />
            <Copy size={14}>{name}</Copy>
          </Pressable>
        );
      })}
    </View>
  );
}

function Toggle({
  label,
  hint,
  value,
  disabled = false,
  muted = false,
  onChange,
}: {
  label: string;
  hint?: string;
  value: boolean;
  disabled?: boolean;
  /** Still editable, but has no effect on the current interval. */
  muted?: boolean;
  onChange: (next: boolean) => void;
}) {
  const t = useTheme();
  const text = useText();
  return (
    <View
      style={{
        minHeight: 42,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
      }}
    >
      <View style={{ flex: 1 }}>
        <Copy size={14} muted={disabled || muted}>
          {label}
        </Copy>
        {!!hint && (
          <Copy size={12} muted>
            {hint}
          </Copy>
        )}
      </View>
      <Switch
        accessibilityLabel={text(label)}
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ true: t.brand }}
        thumbColor={value ? t.knob : undefined}
      />
    </View>
  );
}
