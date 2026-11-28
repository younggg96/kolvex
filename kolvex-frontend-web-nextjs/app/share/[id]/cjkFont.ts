/** Load only the glyphs on the card without shipping a full CJK font. */
export async function cjkFont(text: string): Promise<ArrayBuffer | null> {
  const glyphs = Array.from(new Set(text)).join("");
  if (!/[^\u0000-\u00ff]/.test(glyphs)) return null;
  try {
    const css = await fetch(
      `https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@500&text=${encodeURIComponent(glyphs)}`,
      { next: { revalidate: 86400 } },
    ).then((response) => response.text());
    const url = css.match(/src: url\((.+?)\) format\('(?:opentype|truetype|woff2?)'\)/)?.[1];
    if (!url) return null;
    const font = await fetch(url);
    return font.ok ? await font.arrayBuffer() : null;
  } catch {
    return null;
  }
}
