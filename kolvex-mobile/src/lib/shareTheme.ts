// The Web's lib/shareTheme.ts, only the part the App needs. A share link can carry the
// sharer's theme (`id~dark-green`) so the preview and poster images match what they saw.

export type ShareTheme = { mode: "light" | "dark"; palette: string };

export function themedShareId(
  id: string,
  { mode, palette }: ShareTheme,
): string {
  return `${id}~${mode}-${palette}`;
}
