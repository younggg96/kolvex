import {
  useCallback,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { AppState, View } from "react-native";
import { useFocusEffect } from "expo-router";
import {
  advanceReplay,
  REPLAY_SPEEDS,
  seekReplay,
  type ReplaySession,
} from "../lib/chart/replay";
import { useText } from "../lib/i18n";
import { useTheme } from "../lib/theme";
import { Button, Copy } from "./UI";

type Update = Dispatch<SetStateAction<ReplaySession | null>>;
export function ReplayControls({
  session,
  update,
  hideExit = false,
}: {
  session: ReplaySession;
  update: Update;
  /** The desktop header already carries the exit button. */
  hideExit?: boolean;
}) {
  const { position, playing, speed, choosing, bars } = session;
  const last = bars.length - 1;
  const text = useText();
  const t = useTheme();
  const [width, setWidth] = useState(0);
  useFocusEffect(
    useCallback(() => {
      if (!playing) return;
      const timer = setInterval(() => {
        if (AppState.currentState === "active") update(advanceReplay);
      }, 1000 / speed);
      return () => clearInterval(timer);
    }, [playing, speed, update]),
  );
  const seek = (index: number) => update((s) => s && seekReplay(s, index));
  const move = (x: number) => {
    if (width > 0) seek(Math.round((x / width) * last));
  };
  const date = bars[position].date.replace("T", " ").slice(0, 16);
  return (
    <View style={{ gap: 2, paddingVertical: 4 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Copy size={12} bold localize={false}>
          {date}
        </Copy>
        <View style={{ flex: 1 }}>
          <Copy size={12} muted localize={false}>
            {position + 1} / {bars.length}
          </Copy>
        </View>
        {!hideExit && (
          <Button size="sm" onPress={() => update(null)}>
            退出回放
          </Button>
        )}
      </View>
      <View
        accessibilityRole="adjustable"
        accessibilityLabel={text("回放进度")}
        accessibilityValue={{
          min: 1,
          max: bars.length,
          now: position + 1,
          text: date,
        }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) =>
          seek(position + (e.nativeEvent.actionName === "increment" ? 1 : -1))
        }
        style={{ height: 26, justifyContent: "center", marginHorizontal: 7 }}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onResponderGrant={(e) => move(e.nativeEvent.locationX)}
        onResponderMove={(e) => move(e.nativeEvent.locationX)}
      >
        <View
          pointerEvents="none"
          style={{ height: 4, borderRadius: 4, backgroundColor: t.washStrong }}
        >
          <View
            style={{
              backgroundColor: t.accent,
              width: (width * position) / last,
              height: 4,
              borderRadius: 4,
            }}
          />
          <View
            style={{
              backgroundColor: t.text,
              position: "absolute",
              left: (width * position) / last - 6,
              top: -4,
              width: 12,
              height: 12,
              borderRadius: 6,
            }}
          />
        </View>
      </View>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 5,
          flexWrap: "wrap",
        }}
      >
        {choosing ? (
          <>
            <View style={{ flex: 1 }}>
              <Copy size={13} muted>
                点击 K 线或时间轴选择起点
              </Copy>
            </View>
            <Button size="sm" onPress={() => seek(position)}>
              从此处开始
            </Button>
          </>
        ) : (
          <>
            <Button
              size="sm"
              label="上一根 K 线"
              disabled={position === 0}
              onPress={() => seek(position - 1)}
            >
              ‹
            </Button>
            <Button
              size="sm"
              disabled={position === last}
              onPress={() => update((s) => s && { ...s, playing: !s.playing })}
            >
              {playing ? "暂停" : "播放"}
            </Button>
            <Button
              size="sm"
              label="下一根 K 线"
              disabled={position === last}
              onPress={() => seek(position + 1)}
            >
              ›
            </Button>
            <View style={{ flex: 1 }} />
            {REPLAY_SPEEDS.map((rate) => (
              <Button
                key={rate}
                size="sm"
                selected={speed === rate}
                onPress={() => update((s) => s && { ...s, speed: rate })}
              >
                {rate}×
              </Button>
            ))}
          </>
        )}
      </View>
    </View>
  );
}
