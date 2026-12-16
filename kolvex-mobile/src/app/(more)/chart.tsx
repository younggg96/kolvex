import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import {
  DEFAULT_SIDE_PANELS,
  parseSidePanelLayout,
  SIDE_PANELS_KEY,
  type SidePanelLayout,
} from "../../lib/chartSidePanels";
import { TechnicalChartWorkspace } from "../../components/TechnicalChartWorkspace";
import { Backdrop, LoadingStatus, Skeleton } from "../../components/UI";
import { setChartFullscreen, watchFullscreen } from "../../lib/chartFullscreen";
import { isSymbol } from "../../lib/models";
import { useAuth } from "../../state/Auth";

export default function ChartTerminal() {
  const router = useRouter();
  const { symbol: requested } = useLocalSearchParams<{ symbol?: string }>();
  const user = useAuth().session?.user.id;
  const storageKey = `chart-terminal-symbol:${user ?? "guest"}`;
  const fromRoute =
    typeof requested === "string" ? requested.toUpperCase() : "";
  const [lastSymbol, setLastSymbol] = useState<string | null>(null);
  const [layout, setLayout] = useState<SidePanelLayout | null>(null);
  const symbol = isSymbol(fromRoute) ? fromRoute : lastSymbol;

  // Leaving the page always gives the sidebar and the display back.
  useFocusEffect(
    useCallback(() => {
      const stop = watchFullscreen();
      return () => {
        stop();
        void setChartFullscreen(false);
      };
    }, []),
  );

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(storageKey)
      .catch(() => null)
      .then((saved) => {
        if (active) setLastSymbol(saved && isSymbol(saved) ? saved : "SPY");
      });
    return () => {
      active = false;
    };
  }, [storageKey]);

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(SIDE_PANELS_KEY)
      .then((saved) =>
        saved ? parseSidePanelLayout(JSON.parse(saved)) : DEFAULT_SIDE_PANELS,
      )
      .catch(() => DEFAULT_SIDE_PANELS)
      .then((saved) => {
        if (active) setLayout(saved);
      });
    return () => {
      active = false;
    };
  }, []);

  const changeLayout = (next: SidePanelLayout) => {
    setLayout(next);
    void AsyncStorage.setItem(SIDE_PANELS_KEY, JSON.stringify(next)).catch(
      () => {},
    );
  };
  // Stable, so the side panels skip the chart's re-renders.
  const selectSymbol = useCallback(
    (next: string) => router.setParams({ symbol: next }),
    [router],
  );

  useEffect(() => {
    if (!symbol) return;
    if (requested !== symbol) router.setParams({ symbol });
    void AsyncStorage.setItem(storageKey, symbol).catch(() => {});
  }, [requested, router, storageKey, symbol]);

  return (
    <View style={{ flex: 1 }}>
      <Backdrop />
      {symbol && layout ? (
        <TechnicalChartWorkspace
          key={symbol}
          symbol={symbol}
          panelLayout={layout}
          onPanelChange={changeLayout}
          onSelectSymbol={selectSymbol}
        />
      ) : (
        <View style={{ padding: 16 }}>
          <LoadingStatus label="正在加载图表">
            <Skeleton height={180} />
          </LoadingStatus>
        </View>
      )}
    </View>
  );
}
