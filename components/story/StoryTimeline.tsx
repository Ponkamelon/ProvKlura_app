import Link from "next/link";
import { hookIcon } from "@/lib/story/levels";
import type { StoryChapterSummary } from "@/lib/story/data";

/** Små stjärnor: fyllda för vunna, tomma för resten. */
export function StarRow({ stars, max, size = "text-base" }: { stars: number; max: number; size?: string }) {
  return (
    <span className={`${size} leading-none tracking-tight`} aria-label={`${stars} av ${max} stjärnor`}>
      {Array.from({ length: max }, (_, i) => (
        <span key={i} aria-hidden className={i < stars ? "text-sun" : "text-navy/20"}>
          ★
        </span>
      ))}
    </span>
  );
}

/**
 * Tidslinjen 1933 → 1945: sex kapitelrutor och slutbossen. Låsta rutor är
 * grå. Utan `storyId` visas rutorna utan länkar (förälderns vy).
 */
export function StoryTimeline({ chapters, storyId }: { chapters: StoryChapterSummary[]; storyId?: string }) {
  return (
    <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {chapters.map((c) => {
        const label = c.kind === "boss" ? "Slutbossen" : `Kapitel ${c.nr}`;
        const inner = (
          <>
            <span className="text-3xl" aria-hidden>
              {c.unlocked ? hookIcon(c.hookIcon) : "🔒"}
            </span>
            <span className="mt-1 text-xs text-navy/50">
              {label}
              {c.years ? ` · ${c.years}` : ""}
            </span>
            <span className="mt-0.5 text-sm font-medium leading-tight text-navy">{c.title}</span>
            <span className="mt-2">
              <StarRow stars={c.stars} max={c.maxStars} />
            </span>
            {c.inProgressStep > 0 && <span className="mt-1 text-xs font-medium text-coral">Pågår · steg {c.inProgressStep} av 5</span>}
          </>
        );
        const base = "flex h-full flex-col items-center rounded-2xl border-2 p-3 text-center";
        return (
          <li key={c.id} className={c.kind === "boss" ? "col-span-2 sm:col-span-3" : ""}>
            {!c.unlocked ? (
              <div className={`${base} border-sand-deep bg-navy/5 opacity-60 grayscale`} aria-label={`${label}, låst`}>
                {inner}
              </div>
            ) : storyId ? (
              <Link
                href={c.kind === "boss" ? `/elev/berattelse/${storyId}/boss` : `/elev/berattelse/${storyId}/kapitel/${c.nr}`}
                className={`${base} border-sand-deep bg-white transition-transform hover:-translate-y-0.5 hover:border-ocean`}
              >
                {inner}
              </Link>
            ) : (
              <div className={`${base} border-sand-deep bg-white`}>{inner}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
