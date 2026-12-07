// The Web's hooks/useResearchTranslation.ts: a completed report in the reader's language.
// Uses the translation stored with the report; for older reports the reader can ask for one,
// which runs on the server with their own model and is then saved for everyone.
import { useEffect, useRef, useState } from "react";
import { ApiError } from "./http";
import {
  getResearchTranslation,
  requestResearchTranslation,
} from "./contentApi";
import type { ResearchTranslation, TradingAnalysis } from "./contentTypes";
import {
  applyResearchTranslation,
  researchLanguage,
  RESEARCH_SOURCE_LANGUAGE,
  storedTranslation,
} from "./researchTranslation";

export type ResearchTranslationState =
  "original" | "translated" | "missing" | "translating" | "error";

const POLL_MS = 4000;
const POLL_LIMIT_MS = 6 * 60 * 1000;

export function useResearchTranslation(
  analysis: TradingAnalysis | null | undefined,
  locale: string,
  user: string,
) {
  const language = researchLanguage(locale);
  const id = analysis?.status === "completed" ? analysis.id : null;
  const [fetched, setFetched] = useState<{
    id: string;
    translation: ResearchTranslation;
  } | null>(null);
  const [pending, setPending] = useState<{
    id: string;
    state: "translating" | "error";
    error?: string;
  } | null>(null);
  // The report the reader switched to the original; another report opens translated again.
  // (The Web resets a boolean in an effect; keyed state needs no effect.)
  const [originalId, setOriginalId] = useState<string | null>(null);
  const showOriginal = !!id && originalId === id;
  const setShowOriginal = (next: boolean) => setOriginalId(next ? id : null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const translation =
    language === RESEARCH_SOURCE_LANGUAGE
      ? null
      : storedTranslation(analysis, language) ||
        (fetched?.id === id ? fetched.translation : null);

  // Plain functions: the React Compiler memoizes them. Polling lives inside `translate`, so
  // it can call itself without a self-referencing useCallback (which the compiler rejects).
  const translate = async () => {
    if (!id) return;
    const targetId = id;
    const startedAt = Date.now();
    const poll = () => {
      timer.current = setTimeout(async () => {
        try {
          const result = await getResearchTranslation(targetId, language, user);
          if (result.status === "completed") {
            setFetched({ id: targetId, translation: result.translation });
            setPending(null);
          } else if (
            result.status === "translating" &&
            Date.now() - startedAt < POLL_LIMIT_MS
          ) {
            poll();
          } else {
            setPending({ id: targetId, state: "error" });
          }
        } catch {
          setPending({ id: targetId, state: "error" });
        }
      }, POLL_MS);
    };
    setPending({ id: targetId, state: "translating" });
    try {
      const result = await requestResearchTranslation(targetId, language, user);
      if (result.status === "completed") {
        setFetched({ id: targetId, translation: result.translation });
        setPending(null);
      } else {
        poll();
      }
    } catch (error) {
      // The backend's code (ai_not_configured, …) rather than the display message.
      const code =
        error instanceof ApiError
          ? (error.detail ?? error.message)
          : error instanceof Error
            ? error.message
            : "";
      setPending({ id: targetId, state: "error", error: code });
    }
  };

  const localized =
    analysis && translation && !showOriginal
      ? applyResearchTranslation(analysis, translation)
      : analysis;

  let state: ResearchTranslationState = "original";
  if (id && language !== RESEARCH_SOURCE_LANGUAGE) {
    if (translation) state = "translated";
    else if (pending?.id === id) state = pending.state;
    else state = "missing";
  }

  return {
    analysis: localized ?? null,
    language,
    state,
    error: pending?.id === id ? pending.error : undefined,
    showOriginal,
    setShowOriginal,
    translate,
  };
}

export type ResearchTranslationControl = ReturnType<
  typeof useResearchTranslation
>;
