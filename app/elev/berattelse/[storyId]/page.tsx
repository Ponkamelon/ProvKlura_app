import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getStudentStories } from "@/lib/story/data";
import { StoryMeter } from "@/components/story/StoryMeter";
import { StoryTimeline } from "@/components/story/StoryTimeline";
import { Icon } from "@/components/Icon";

/** Berättelsens startsida: mätaren, tidslinjen 1933 → 1945 och en knapp för att fortsätta. */
export default async function StoryPage({ params }: { params: { storyId: string } }) {
  const profile = await requireProfile("student");
  const supabase = createClient();
  const [story] = await getStudentStories(supabase, profile.id, params.storyId);

  if (!story) {
    return (
      <div>
        <Link href="/elev" className="link-back">
          <Icon name="tillbaka" size={16} />
          Hem
        </Link>
        <p className="mt-4 text-navy/70">Hittade inte berättelsen. Be din förälder eller lärare dela den med dig.</p>
      </div>
    );
  }

  // Fortsätt: ett kapitel som eleven lämnat mitt i, annars nästa som inte är klart.
  const inProgress = story.chapters.find((c) => c.unlocked && c.inProgressStep > 0);
  const nextOpen = story.chapters.find((c) => c.unlocked && !c.completed);
  const target = inProgress ?? nextOpen;
  const hrefFor = (c: (typeof story.chapters)[number]) =>
    c.kind === "boss" ? `/elev/berattelse/${story.id}/boss` : `/elev/berattelse/${story.id}/kapitel/${c.nr}`;
  const allDone = story.chapters.every((c) => c.completed);

  return (
    <div>
      <Link href="/elev" className="link-back">
        <Icon name="tillbaka" size={16} />
        Hem
      </Link>
      <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-navy/60">Berättelse · Andra världskriget</p>
      <h1 className="font-display text-2xl font-semibold text-navy">{story.title}</h1>

      <div className="notebook-card mt-4 p-4">
        <StoryMeter stars={story.totalStars} />
      </div>

      {target && (
        <Link href={hrefFor(target)} className="btn-primary mt-6 w-full py-4 text-lg">
          {inProgress
            ? `Fortsätt kapitel ${target.nr}`
            : target.kind === "boss"
              ? "Möt slutbossen"
              : target.nr === 1 && story.totalStars === 0
                ? "Börja berättelsen"
                : `Nästa: kapitel ${target.nr}`}
          <Icon name="nasta" />
        </Link>
      )}
      {allDone && (
        <p className="mt-6 rounded-xl bg-seafoam p-3 text-center text-ocean-dark">
          Du har klarat hela berättelsen! Gör om ett kapitel om du vill samla fler stjärnor.
        </p>
      )}

      <h2 className="mt-8 text-xs font-semibold uppercase tracking-wide text-navy/60">Tidslinjen 1933 → 1945</h2>
      <div className="mt-3">
        <StoryTimeline chapters={story.chapters} storyId={story.id} />
      </div>
    </div>
  );
}
