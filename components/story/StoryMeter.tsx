"use client";

import { useEffect, useState } from "react";
import { STORY_LEVELS, STORY_MAX_STARS, levelFor, nextLevelText } from "@/lib/story/levels";

/**
 * Framstegsmätaren 0–20 stjärnor: fylld del, antal stjärnor, nivåtitel och
 * hur många stjärnor som fattas till nästa nivå. Med `from` fylls mätaren
 * upp med en animering från det gamla värdet.
 */
export function StoryMeter({
  stars,
  from,
  compact = false,
}: {
  stars: number;
  from?: number;
  compact?: boolean;
}) {
  const [shown, setShown] = useState(from ?? stars);
  useEffect(() => {
    if (from === undefined) {
      setShown(stars);
      return;
    }
    const t = setTimeout(() => setShown(stars), 300);
    return () => clearTimeout(t);
  }, [from, stars]);

  const level = levelFor(shown);
  const percent = Math.min(100, (shown / STORY_MAX_STARS) * 100);

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <p className={compact ? "text-sm font-semibold text-navy" : "font-display text-lg font-semibold text-navy"}>
          {level.title}
        </p>
        <p className="font-mono text-sm text-navy/70" aria-label={`${shown} av ${STORY_MAX_STARS} stjärnor`}>
          ★ {shown}/{STORY_MAX_STARS}
        </p>
      </div>
      <div
        className={`relative mt-2 overflow-hidden rounded-full bg-sand-deep/60 ${compact ? "h-3" : "h-4"}`}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={STORY_MAX_STARS}
        aria-valuenow={shown}
        aria-valuetext={`${shown} stjärnor, ${level.title}`}
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-ocean to-turquoise transition-[width] duration-1000 ease-out"
          style={{ width: `${percent}%` }}
        />
        {/* Nivågränserna som små streck i mätaren. */}
        {STORY_LEVELS.slice(1).map((l) => (
          <span
            key={l.title}
            aria-hidden
            className="absolute top-0 h-full w-0.5 bg-white/70"
            style={{ left: `${(l.min / STORY_MAX_STARS) * 100}%` }}
          />
        ))}
      </div>
      <p className="mt-1 text-xs text-navy/60">{nextLevelText(shown)}</p>
    </div>
  );
}
