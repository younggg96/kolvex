import type { AnswerCheck, AnswerCheckClaim } from "./contentTypes";
import type { ResearchRun } from "./researchWorkspaceApi";

function sourceLinks(run: ResearchRun) {
  const notes = [
    run.synthesis ?? "",
    ...(run.results ?? []).map((result) => result.content),
  ];
  const urls = new Set<string>();
  for (const note of notes) {
    for (const match of note.matchAll(/https?:\/\/[^\s<>"\]\x60)]+/giu)) {
      try {
        const url = new URL(match[0].replace(/[.,;:!?\u3002\uFF0C]+$/u, ""));
        if (url.username || url.password) continue;
        urls.add(url.href);
      } catch {
        // An incomplete URL in a saved note is not a source.
      }
    }
  }
  return urls;
}

function checkedFigures(check?: AnswerCheck | null) {
  const figures = new Map<
    string,
    AnswerCheckClaim & { expected: NonNullable<AnswerCheckClaim["expected"]> }
  >();
  const conflicts = new Set<string>();
  for (const claim of check?.claims ?? []) {
    if (
      claim.status !== "matched" ||
      !claim.expected ||
      !Number.isFinite(claim.expected.value)
    )
      continue;
    const expected = claim.expected;
    const key = JSON.stringify([claim.kind, expected.label]);
    const existing = figures.get(key);
    if (existing && existing.expected.value !== expected.value)
      conflicts.add(key);
    figures.set(key, { ...claim, expected });
  }
  for (const key of conflicts) figures.delete(key);
  return figures;
}

export function compareResearchRuns(
  earlier: ResearchRun,
  current: ResearchRun,
) {
  const earlierUrls = sourceLinks(earlier);
  const earlierFigures = checkedFigures(earlier.answer_check);
  return {
    newSources: [...sourceLinks(current)].filter(
      (url) => !earlierUrls.has(url),
    ),
    changedFigures: [...checkedFigures(current.answer_check)].flatMap(
      ([key, claim]) => {
        const previous = earlierFigures.get(key);
        return previous && previous.expected.value !== claim.expected.value
          ? [
              {
                key,
                label: claim.expected.label,
                before: previous.text,
                after: claim.text,
              },
            ]
          : [];
      },
    ),
  };
}
