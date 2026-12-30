"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { revealStep } from "./reveal";

/**
 * A figure whose changed digits roll to their new value, up for a rise and down for a fall.
 * It never counts through values in between, so a number that was not reported is never shown.
 */
export function RollingNumber({
  text,
  value,
  still = false,
  className,
}: {
  /** The formatted figure. */
  text: string;
  /** Sets the direction; without it digits roll up. */
  value?: number | null;
  /** Swap at once, while the reader scrubs a chart. */
  still?: boolean;
  className?: string;
}) {
  const [shown, setShown] = useState({ value, falling: false });
  if (value !== shown.value)
    setShown({ value, falling: value != null && shown.value != null && value < shown.value });
  const characters = Array.from(text);
  return (
    <span className={cn("whitespace-nowrap", className)}>
      <span className="sr-only select-none">{text}</span>
      <span aria-hidden>
        {characters.map((character, i) => (
          // Counted from the right, so the decimals keep their place when a digit is added.
          <Digit
            key={characters.length - i}
            character={character}
            step={i}
            falling={shown.falling}
            still={still}
          />
        ))}
      </span>
    </span>
  );
}

function Digit({
  character,
  step,
  falling,
  still,
}: {
  character: string;
  step: number;
  falling: boolean;
  still: boolean;
}) {
  const [turn, setTurn] = useState({ character, previous: "", count: 0, motion: "digit-enter" });
  if (character !== turn.character)
    setTurn({
      character,
      previous: still ? "" : turn.character,
      count: turn.count + 1,
      motion: still ? "" : falling ? "digit-fall" : "digit-climb",
    });
  return (
    <span className="relative inline-block whitespace-pre">
      <span
        key={turn.count}
        className={cn("inline-block", turn.motion)}
        style={turn.count ? undefined : revealStep(step)}
      >
        {turn.character}
      </span>
      {turn.previous && (
        <span
          key={`previous-${turn.count}`}
          className={cn("digit-previous absolute inset-0 select-none", `${turn.motion}-out`)}
        >
          {turn.previous}
        </span>
      )}
    </span>
  );
}
