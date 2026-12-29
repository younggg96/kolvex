import { FEAR_GREED_BANDS, bandFor } from "@/lib/fearGreed";

import { markColor, moodTone } from "./palette";

/** CNN's five bands with the current one filled and a marker at the score, in the mood's colour. */
export function MoodBar({ score }: { score: number }) {
  const band = bandFor(score);
  const tone = moodTone(band.rating);
  const position = Math.min(100, Math.max(0, score));
  return (
    <div className="relative" aria-hidden>
      <div className="flex h-2 gap-px overflow-hidden rounded-full">
        {FEAR_GREED_BANDS.map((item) => (
          <span
            key={item.rating}
            className="bg-foreground/15"
            style={{
              width: `${item.to - item.from}%`,
              ...(item === band && { background: markColor(tone, 0.55) }),
            }}
          />
        ))}
      </div>
      <span
        className="absolute top-1/2 h-4 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full outline outline-2 outline-card transition-[left] duration-500 ease-out motion-reduce:transition-none"
        style={{ background: markColor(tone), left: `${position}%` }}
      />
    </div>
  );
}
