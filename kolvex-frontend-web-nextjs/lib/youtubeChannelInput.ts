/**
 * Split pasted text (newlines, spaces, commas) into unique channel references.
 * The backend decides whether each one is a valid channel.
 */
export function splitChannels(text: string): string[] {
  const channels = new Map<string, string>();
  for (const part of text.split(/[\s,，、;；]+/)) {
    if (!part) continue;
    // Handles ignore case; channel IDs (also inside /channel/ links) do not.
    const key = /(^|\/)UC[\w-]{22}/.test(part) ? part : part.toLowerCase();
    if (!channels.has(key)) channels.set(key, part);
  }
  return Array.from(channels.values());
}
