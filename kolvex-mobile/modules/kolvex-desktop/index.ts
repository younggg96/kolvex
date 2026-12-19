// Native pointer, keyboard and full-screen support for the chart, and artwork that reaches the
// window's edges (iOS and Mac Catalyst).
// Everything is optional: Android, the Web preview and builds made before this module exists
// get `null`, and the chart keeps working by click and drag.
import { requireNativeView, requireOptionalNativeModule } from "expo";
import type { EventSubscription } from "expo-modules-core";
import type { ComponentType } from "react";
import type { ViewProps } from "react-native";

export type ChartKey =
  | "left"
  | "right"
  | "space"
  | "escape"
  | "delete"
  | "undo"
  | "in"
  | "out"
  | "reset";

type At<T = unknown> = (event: {
  nativeEvent: { x: number; y: number } & T;
}) => void;

export type ChartPointerProps = ViewProps & {
  onPointer?: At<{ inside: boolean }>;
  /** Content movement in points, as a finger would drag it. */
  onScroll?: At<{
    dx: number;
    dy: number;
    phase: "began" | "changed" | "ended";
  }>;
  /** Scale since the last event; above 1 spreads the fingers. */
  onMagnify?: At<{ scale: number }>;
  onKey?: (event: { nativeEvent: { key: ChartKey } }) => void;
};

type DesktopModule = {
  canFullscreen: boolean;
  setFullscreen(on: boolean): Promise<boolean>;
  isFullscreen(): Promise<boolean>;
  addListener(
    event: "onFullscreenChange",
    listener: (event: { fullscreen: boolean }) => void,
  ): EventSubscription;
};

export const desktop =
  requireOptionalNativeModule<DesktopModule>("KolvexDesktop");

export const ChartPointerView: ComponentType<ChartPointerProps> | null = desktop
  ? requireNativeView<ChartPointerProps>("KolvexDesktop")
  : null;

/** Web views inside it reach the window's edges, with no system fade under the title bar. */
export const PlainEdgesView: ComponentType<ViewProps> | null = desktop
  ? requireNativeView<ViewProps>("KolvexDesktop", "PlainEdges")
  : null;
