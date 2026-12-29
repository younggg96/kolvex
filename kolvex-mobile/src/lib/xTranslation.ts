// The condition in the Web's XTranslatedText (components/x/XTranslatedText.tsx) for using the
// Chinese the backend prepared: only in the Chinese interface, only with a translated body, and
// only when it has one translation per quoted post. Returns [body, ...quotes] or null.
import type { XPost } from "./contentTypes";

export function preparedChinese(
  prepared: XPost["translation_zh"],
  locale: string,
  quoteCount: number,
): string[] | null {
  return locale === "zh" &&
    prepared?.text &&
    prepared.quoted_texts.length === quoteCount
    ? [prepared.text, ...prepared.quoted_texts]
    : null;
}
