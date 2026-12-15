import Link from "next/link";
import { Icon } from "@/components/Icon";
import { StoryMeter } from "@/components/story/StoryMeter";
import type { StoryOverview } from "@/lib/story/data";

/** Berättelsekortet på elevens startsida: titel och framstegsmätare. */
export function StoryCard({ story }: { story: StoryOverview }) {
  const done = story.chapters.filter((c) => c.completed).length;
  return (
    <Link
      href={`/elev/berattelse/${story.id}`}
      className="notebook-card mt-6 block border-l-4 border-ocean p-4 transition-transform hover:-translate-y-0.5"
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs text-navy/50">Berättelse · Historia</p>
          <p className="font-medium text-navy">{story.title}</p>
          <p className="text-sm text-navy/60">
            {done === 0 ? "Lyssna, minns och samla stjärnor" : `${done} av ${story.chapters.length} delar klara`}
          </p>
        </div>
        <Icon name="nasta" className="shrink-0 text-navy/40" />
      </div>
      <div className="mt-3">
        <StoryMeter stars={story.totalStars} compact />
      </div>
    </Link>
  );
}
