// The Web's lib/shareTheme.ts, only the part the App needs. A share link can carry the
// sharer's theme (`id~dark-green`) so the preview and poster images match what they saw.
// The App has no palette picker, so it always sends the Web's default palette.

export type ShareTheme = { mode: "light" | "dark"; palette: string };

/** The Web's DEFAULT_PALETTE (lib/themePalettes.ts). */
export const DEFAULT_SHARE_PALETTE = "green";

export function themedShareId(
  id: string,
  { mode, palette }: ShareTheme,
): string {
  return `${id}~${mode}-${palette}`;
}
