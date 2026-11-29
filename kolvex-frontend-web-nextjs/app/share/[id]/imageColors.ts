import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ShareTheme } from "@/lib/shareTheme";

let css: Promise<string> | undefined;

/** ImageResponse cannot resolve CSS variables. Read the same palette rules as the page. */
export async function shareImageColors({ mode, palette }: ShareTheme) {
  const stylesheet = await (css ??= readFile(join(process.cwd(), "app", "globals.css"), "utf8"));
  const baseSelector = mode === "dark" ? ".dark" : ":root";
  const paletteSelector =
    mode === "dark" ? ".dark[data-dark-palette" : ":root:not(.dark)[data-light-palette";
  const tokens = new Map<string, string>();
  for (const selector of [":root", baseSelector, `${paletteSelector}="${palette}"]`]) {
    const start = stylesheet.indexOf(`\n${selector} {`);
    if (start === -1) continue;
    const end = stylesheet.indexOf("}", start);
    for (const [, name, value] of stylesheet
      .slice(start, end)
      .matchAll(/(--[\w-]+):\s*([^;]+);/g)) {
      tokens.set(name, value.trim());
    }
  }

  function color(name: string): string {
    const value = tokens.get(name);
    const reference = value?.match(/^var\((--[\w-]+)\)$/);
    if (reference) return color(reference[1]);
    if (value && /^\d+ \d+ \d+$/.test(value)) return `rgb(${value.split(" ").join(", ")})`;
    throw new Error(`Missing share image color ${name}`);
  }

  return {
    background: color("--background"),
    foreground: color("--foreground"),
    muted: color("--muted-foreground"),
    border: color("--border"),
    accent: color(mode === "dark" ? "--primary" : "--primary-hover"),
  };
}
