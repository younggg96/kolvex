// Native Liquid Glass tabs exist on iOS only; other platforms keep the React Native track.
export type GlassTabsProps = {
  values: readonly (readonly [string, string])[];
  value: string;
  onChange: (value: string) => void;
  /** `lg` is the app's bottom tab bar. */
  size?: "sm" | "md" | "lg";
  stretch?: boolean;
  disabled?: boolean;
  /** The widest the track may grow before it scrolls; defaults to the page width. */
  maxWidth?: number;
  /** SF Symbol per key: the tab draws as a round icon button instead of its label. */
  icons?: Readonly<Record<string, string>>;
  /** Show no tab as chosen when `value` is none of them (instead of the first). */
  allowEmpty?: boolean;
};
export const glassTabsAvailable = false;
export default function GlassTabs(_props: GlassTabsProps) {
  return null;
}
