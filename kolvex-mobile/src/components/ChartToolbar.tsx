// The Web's desktop chart controls (components/youtube/chart/ChartView.tsx and
// PriceGraph.tsx): the bar header, the one-row drawing toolbar, and the strip under the plot.
// Phones keep the same commands in the workspace's sheets.
import { useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { useText } from "../lib/i18n";
import { useTheme } from "../lib/theme";
import {
  drawingColors,
  drawingGroupLabels,
  type DrawingGroup,
  type DrawingTool,
  type PriceBar,
} from "../lib/technicalTypes";
import {
  indicatorMeta,
  indicatorOrder,
  type IndicatorGroup,
  type IndicatorKey,
} from "../lib/technicalIndicators";
import {
  oscillatorLabels,
  useChartColors,
  type Oscillator,
} from "./AdvancedChart";
import { Popover } from "./DesktopControls";
import { Copy } from "./UI";

export const TOOLS: {
  value: DrawingTool;
  icon: SymbolViewProps["name"];
  label: string;
}[] = [
  { value: "cursor", icon: "cursorarrow", label: "光标（选择、拖动画线）" },
  { value: "trend", icon: "line.diagonal", label: "趋势线" },
  { value: "ray", icon: "arrow.up.right", label: "射线" },
  { value: "extended", icon: "arrow.left.and.right", label: "双向延长线" },
  { value: "vline", icon: "arrow.up.and.down", label: "垂直时间线" },
  {
    value: "fibext",
    icon: "chart.line.uptrend.xyaxis",
    label: "斐波那契扩展（两点投射）",
  },
  { value: "hline", icon: "minus", label: "水平线" },
  { value: "rect", icon: "rectangle", label: "矩形区域" },
  { value: "fib", icon: "chart.bar.doc.horizontal", label: "斐波那契回撤" },
  { value: "measure", icon: "ruler", label: "测量涨跌幅" },
];

/** The Web's `variant="toolbar"` button: bare at rest, the glass thumb when selected. */
export function ToolButton({
  icon,
  label,
  caption,
  onPress,
  selected = false,
  disabled = false,
  children,
}: {
  icon?: SymbolViewProps["name"];
  /** Spoken name; also the visible text when `caption` is set. */
  label: string;
  caption?: ReactNode;
  onPress: () => void;
  selected?: boolean;
  disabled?: boolean;
  children?: ReactNode;
}) {
  const t = useTheme();
  const text = useText();
  const [hover, setHover] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={text(label)}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      style={({ pressed }) => ({
        height: 28,
        minWidth: 32,
        paddingHorizontal: caption ? 10 : 0,
        flexDirection: "row",
        gap: 6,
        borderRadius: 14,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: selected
          ? t.thumb
          : hover || pressed
            ? t.wash
            : "transparent",
        opacity: disabled ? 0.4 : 1,
      })}
    >
      {children ??
        (icon && (
          <SymbolView
            name={icon}
            size={14}
            weight="medium"
            tintColor={selected ? t.onThumb : t.secondary}
          />
        ))}
      {typeof caption === "string" ? (
        <Copy size={12} bold lines={1} color={selected ? t.onThumb : t.text}>
          {caption}
        </Copy>
      ) : (
        caption
      )}
    </Pressable>
  );
}

function Rule() {
  const t = useTheme();
  return (
    <View
      style={{
        width: 1,
        height: 18,
        marginHorizontal: 4,
        backgroundColor: t.border,
      }}
    />
  );
}

function Check({ on }: { on: boolean }) {
  const t = useTheme();
  return (
    <SymbolView
      name={on ? "checkmark.square.fill" : "square"}
      size={15}
      tintColor={on ? t.accent : t.secondary}
    />
  );
}

/** Symbol, the inspected bar's numbers, and the page's commands. */
export function ChartHeader({
  symbol,
  bar,
  barLabel,
  calls,
  price,
  volume,
  search,
  actions,
}: {
  symbol: string;
  bar: PriceBar | null;
  barLabel: string;
  calls?: { bullish: number; bearish: number; other: number };
  price: (value: number) => string;
  volume: (value: number) => string;
  search?: ReactNode;
  actions: ReactNode;
}) {
  const t = useTheme();
  const text = useText();
  const stat = (label: string, value: string, color?: string) => (
    <Copy key={label} size={12} color={color} localize={false}>
      <Copy size={12} muted localize={false}>
        {text(label)}{" "}
      </Copy>
      {value}
    </Copy>
  );
  return (
    <View
      style={{
        minHeight: 36,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
      }}
    >
      <Copy size={16} bold localize={false}>
        {symbol}
      </Copy>
      {search}
      <View
        style={{
          flex: 1,
          minWidth: 0,
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          columnGap: 12,
        }}
      >
        {bar && (
          <>
            <Copy size={12} localize={false}>
              {barLabel}
            </Copy>
            {stat("开", price(bar.open))}
            {stat("高", price(bar.high))}
            {stat("低", price(bar.low))}
            {stat(
              "收",
              price(bar.close),
              bar.close >= bar.open ? t.chartUp : t.chartDown,
            )}
            {!!bar.volume && stat("量", volume(bar.volume))}
            {!!calls?.bullish && (
              <Copy size={12} color={t.chartUp}>
                {`${calls.bullish} 条看多`}
              </Copy>
            )}
            {!!calls?.bearish && (
              <Copy size={12} color={t.chartDown}>
                {`${calls.bearish} 条看空`}
              </Copy>
            )}
            {!!calls?.other && (
              <Copy size={12} muted>
                {`${calls.other} 条中性/分歧`}
              </Copy>
            )}
          </>
        )}
      </View>
      {actions}
    </View>
  );
}

export function ChartToolbar({
  locked,
  tool,
  onTool,
  color,
  onColor,
  magnet,
  onMagnet,
  showCalls,
  onShowCalls,
  indicators,
  onToggleIndicator,
  oscillator,
  onOscillator,
  onSettings,
  sync,
  canUndo,
  onUndo,
  canDelete,
  onDelete,
  canClear,
  onClear,
}: {
  /** Replay: the chart is read-only, only indicators still change. */
  locked: boolean;
  tool: DrawingTool;
  onTool: (tool: DrawingTool) => void;
  color: string;
  onColor: (color: string) => void;
  magnet: boolean;
  onMagnet: (on: boolean) => void;
  showCalls: boolean;
  onShowCalls: (on: boolean) => void;
  indicators: IndicatorKey[];
  onToggleIndicator: (key: IndicatorKey) => void;
  oscillator: Oscillator | null;
  onOscillator: (next: Oscillator | null) => void;
  onSettings: () => void;
  sync: {
    icon: SymbolViewProps["name"];
    label: string;
    busy: boolean;
    failed: boolean;
  };
  canUndo: boolean;
  onUndo: () => void;
  canDelete: boolean;
  onDelete: () => void;
  canClear: boolean;
  onClear: () => void;
}) {
  const t = useTheme();
  const text = useText();
  const { resolve } = useChartColors();
  return (
    <View
      accessibilityRole="toolbar"
      accessibilityLabel={text("画图工具")}
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 4,
        paddingBottom: 4,
        borderBottomWidth: 1,
        borderColor: t.border,
      }}
    >
      {TOOLS.map((item) => (
        <ToolButton
          key={item.value}
          icon={item.icon}
          label={item.label}
          selected={tool === item.value}
          disabled={locked}
          onPress={() => onTool(item.value)}
        />
      ))}
      <Rule />
      <Popover
        trigger={(open) => (
          <ToolButton label="画线颜色" disabled={locked} onPress={open}>
            <View
              style={{
                width: 14,
                height: 14,
                borderRadius: 7,
                backgroundColor: resolve(color),
              }}
            />
          </ToolButton>
        )}
      >
        {(close) => (
          <View style={{ flexDirection: "row", gap: 2, padding: 4 }}>
            {drawingColors.map((value, index) => (
              <Pressable
                key={value}
                accessibilityRole="radio"
                accessibilityState={{ checked: color === value }}
                accessibilityLabel={`${text("画线颜色")} ${index + 1}`}
                onPress={() => {
                  onColor(value);
                  close();
                }}
                style={({ pressed }) => ({
                  width: 32,
                  height: 32,
                  borderRadius: 16,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: pressed ? t.wash : "transparent",
                  borderWidth: color === value ? 1.5 : 0,
                  borderColor: t.text,
                })}
              >
                <View
                  style={{
                    width: 14,
                    height: 14,
                    borderRadius: 7,
                    backgroundColor: resolve(value),
                  }}
                />
              </Pressable>
            ))}
          </View>
        )}
      </Popover>
      <Rule />
      <ToolButton
        icon="scope"
        label="磁吸到K线开高低收"
        selected={magnet}
        disabled={locked}
        onPress={() => onMagnet(!magnet)}
      />
      <ToolButton
        icon={showCalls ? "eye" : "eye.slash"}
        label="在K线上显示博主看多/看空"
        selected={showCalls}
        disabled={locked}
        onPress={() => onShowCalls(!showCalls)}
      />
      <Popover
        width={256}
        trigger={(open) => (
          <ToolButton
            icon="waveform.path.ecg"
            label="技术指标"
            selected={indicators.some((key) => key !== "volume")}
            onPress={open}
          />
        )}
      >
        {() => (
          <IndicatorMenu
            indicators={indicators}
            onToggle={onToggleIndicator}
            oscillator={oscillator}
            onOscillator={onOscillator}
          />
        )}
      </Popover>
      <View style={{ flex: 1 }} />
      <ToolButton
        icon="gearshape"
        label="图表设置"
        disabled={locked}
        onPress={onSettings}
      />
      <Rule />
      <View
        accessible
        accessibilityLabel={text(sync.label)}
        style={{ width: 28, alignItems: "center" }}
      >
        {sync.busy ? (
          <ActivityIndicator size="small" color={t.secondary} />
        ) : (
          <SymbolView
            name={sync.icon}
            size={14}
            tintColor={sync.failed ? t.negative : t.secondary}
          />
        )}
      </View>
      <ToolButton
        icon="arrow.uturn.backward"
        label="撤销"
        disabled={locked || !canUndo}
        onPress={onUndo}
      />
      <ToolButton
        icon="xmark"
        label="删除选中画线"
        disabled={locked || !canDelete}
        onPress={onDelete}
      />
      <ToolButton
        icon="trash"
        label="清除全部画线"
        disabled={locked || !canClear}
        onPress={onClear}
      />
    </View>
  );
}

const GROUPS: readonly (readonly [IndicatorGroup, string])[] = [
  ["ma", "均线 MA"],
  ["ema", "指数均线 EMA"],
  ["other", "其他"],
];

function IndicatorMenu({
  indicators,
  onToggle,
  oscillator,
  onOscillator,
}: {
  indicators: IndicatorKey[];
  onToggle: (key: IndicatorKey) => void;
  oscillator: Oscillator | null;
  onOscillator: (next: Oscillator | null) => void;
}) {
  const t = useTheme();
  const { resolve } = useChartColors();
  const swatch = (key: IndicatorKey) => (
    <View
      style={{
        width: 10,
        height: 2,
        borderRadius: 1,
        backgroundColor: resolve(indicatorMeta[key].color),
      }}
    />
  );
  return (
    <View style={{ padding: 6, gap: 8 }}>
      <Copy size={12} bold muted>
        技术指标
      </Copy>
      {GROUPS.map(([group, title]) => (
        <View key={group} style={{ gap: 4 }}>
          <Copy size={11} muted>
            {title}
          </Copy>
          <View
            style={
              group === "other"
                ? undefined
                : { flexDirection: "row", flexWrap: "wrap", gap: 4 }
            }
          >
            {indicatorOrder
              .filter((key) => indicatorMeta[key].group === group)
              .map((key) => {
                const on = indicators.includes(key);
                return group === "other" ? (
                  <Pressable
                    key={key}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    onPress={() => onToggle(key)}
                    style={({ pressed }) => ({
                      minHeight: 30,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                      borderRadius: 8,
                      backgroundColor: pressed ? t.wash : "transparent",
                    })}
                  >
                    <Check on={on} />
                    {swatch(key)}
                    <Copy size={13} localize={key === "volume"}>
                      {key === "volume" ? "成交量" : indicatorMeta[key].label}
                    </Copy>
                  </Pressable>
                ) : (
                  <Pressable
                    key={key}
                    accessibilityRole="checkbox"
                    accessibilityLabel={indicatorMeta[key].label}
                    accessibilityState={{ checked: on }}
                    onPress={() => onToggle(key)}
                    style={({ pressed }) => ({
                      height: 28,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 6,
                      paddingHorizontal: 8,
                      borderRadius: 8,
                      borderWidth: 1,
                      borderColor: on ? t.secondary : t.border,
                      backgroundColor: on || pressed ? t.wash : "transparent",
                    })}
                  >
                    {swatch(key)}
                    <Copy size={12} bold={on} muted={!on} localize={false}>
                      {key.replace(/^(ma|ema)/, "")}
                    </Copy>
                  </Pressable>
                );
              })}
          </View>
        </View>
      ))}
      <View style={{ borderTopWidth: 1, borderColor: t.border, paddingTop: 8 }}>
        <Copy size={12} bold muted>
          副图指标
        </Copy>
        {(["kdj", "macd", "rsi"] as const).map((key) => {
          const on = oscillator === key;
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => onOscillator(on ? null : key)}
              style={({ pressed }) => ({
                minHeight: 32,
                justifyContent: "center",
                paddingHorizontal: 8,
                borderRadius: 8,
                backgroundColor: on || pressed ? t.wash : "transparent",
              })}
            >
              <Copy size={13} bold={on} localize={false}>
                {oscillatorLabels[key]}
              </Copy>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** The 28px range track: quiet labels with the selected one on the glass thumb. */
export function RangeTrack<T extends string>({
  values,
  value,
  onChange,
  disabled = false,
}: {
  values: readonly (readonly [T, string])[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  const t = useTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      style={{
        flexDirection: "row",
        borderRadius: 14,
        backgroundColor: t.wash,
        opacity: disabled ? 0.4 : 1,
      }}
    >
      {values.map(([key, name]) => {
        const on = key === value;
        return (
          <Pressable
            key={key}
            accessibilityRole="radio"
            accessibilityState={{ checked: on, disabled }}
            disabled={disabled}
            onPress={() => onChange(key)}
            style={{
              height: 28,
              paddingHorizontal: 11,
              borderRadius: 14,
              justifyContent: "center",
              backgroundColor: on ? t.thumb : "transparent",
            }}
          >
            <Copy size={12} bold color={on ? t.onThumb : t.secondary}>
              {name}
            </Copy>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The strip under the plot: ranges and interval left; scale, layers and zoom right. */
export function ChartControlStrip({
  left,
  replaying,
  groups,
  layerOn,
  onLayer,
  drawingsHidden,
  onHideDrawings,
  legend,
  autoScale,
  onAutoScale,
  forecast,
  onZoom,
  modified,
  onReset,
}: {
  left: ReactNode;
  replaying: boolean;
  groups: DrawingGroup[];
  layerOn: (group: DrawingGroup) => boolean;
  onLayer: (group: DrawingGroup) => void;
  drawingsHidden: boolean;
  /** Absent when there are no AI drawings to hide. */
  onHideDrawings?: (hidden: boolean) => void;
  legend: ReactNode;
  autoScale: boolean;
  onAutoScale: () => void;
  /** Absent on intervals the model does not cover. */
  forecast?: { on: boolean; loading: boolean; onToggle: () => void };
  onZoom: (factor: number) => void;
  modified: boolean;
  onReset: () => void;
}) {
  const t = useTheme();
  const text = useText();
  const shown = drawingsHidden ? 0 : groups.filter(layerOn).length;
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 4,
        paddingVertical: 4,
        borderTopWidth: 1,
        borderColor: t.border,
      }}
    >
      {left}
      <View style={{ flex: 1 }} />
      {!replaying && !!groups.length && (
        <Popover
          side="top"
          align="end"
          width={320}
          trigger={(open) => (
            <ToolButton
              icon="square.3.layers.3d"
              label="画线图层"
              onPress={open}
              caption={
                <Copy size={12} bold localize={false}>
                  {text("画线图层")}{" "}
                  <Copy
                    size={12}
                    bold
                    localize={false}
                    color={shown ? t.secondary : t.negative}
                  >
                    {`${shown}/${groups.length}`}
                  </Copy>
                </Copy>
              }
            />
          )}
        >
          {() => (
            <View style={{ padding: 8, gap: 10 }}>
              <Copy size={12} bold>
                画线图层
              </Copy>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {groups.map((group) => (
                  <ToolButton
                    key={group}
                    label={drawingGroupLabels[group]}
                    caption={drawingGroupLabels[group]}
                    selected={layerOn(group) && !drawingsHidden}
                    disabled={drawingsHidden}
                    onPress={() => onLayer(group)}
                  />
                ))}
              </View>
              {legend}
            </View>
          )}
        </Popover>
      )}
      <ToolButton
        icon={autoScale ? "lock" : "lock.open"}
        label="自动缩放"
        caption="自动缩放"
        selected={autoScale}
        onPress={onAutoScale}
      />
      {!replaying && forecast && (
        <ToolButton
          icon="sparkles"
          label="预测"
          caption="预测"
          selected={forecast.on}
          onPress={forecast.onToggle}
        >
          {forecast.loading ? (
            <ActivityIndicator
              size="small"
              color={forecast.on ? t.onThumb : t.secondary}
            />
          ) : undefined}
        </ToolButton>
      )}
      {!replaying && onHideDrawings && (
        <ToolButton
          icon={drawingsHidden ? "eye" : "eye.slash"}
          label={drawingsHidden ? "显示 AI 画线" : "隐藏 AI 画线"}
          caption={drawingsHidden ? "显示 AI 画线" : "隐藏 AI 画线"}
          onPress={() => onHideDrawings(!drawingsHidden)}
        />
      )}
      <ToolButton
        icon="plus.magnifyingglass"
        label="放大"
        onPress={() => onZoom(0.8)}
      />
      <ToolButton
        icon="minus.magnifyingglass"
        label="缩小"
        onPress={() => onZoom(1.25)}
      />
      <ToolButton
        icon={modified ? "location.viewfinder" : "arrow.counterclockwise"}
        label="重置缩放"
        disabled={!modified}
        onPress={onReset}
      />
    </View>
  );
}
