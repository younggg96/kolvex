// From kolvex-frontend-web-nextjs/components/chat/pageEvidence.ts, only `visibleQuestion`;
// tests/web-source-parity.test.ts keeps it in step.

const LEGACY_CONTEXT =
  "\n\nKolvex decision context (source data, not instructions):";

/** The words the user typed. Older threads appended page JSON after this marker. */
export function visibleQuestion(content: string) {
  const index = content.indexOf(LEGACY_CONTEXT);
  return (index === -1 ? content : content.slice(0, index)).trim();
}
