import Link from "next/link";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getStudentStories, isCalmProfile } from "@/lib/story/data";
import { getSpeechPrefs } from "@/lib/speech/prefs";
import { shuffleOptions } from "@/lib/quiz/selection";
import { ChapterRunner, type StoryQuestion } from "@/components/story/ChapterRunner";
import { Icon } from "@/components/Icon";

export default async function StoryChapterPage({ params }: { params: { storyId: string; nr: string } }) {
  const profile = await requireProfile("student");
  const supabase = createClient();
  const nr = Number(params.nr);
  const [story] = await getStudentStories(supabase, profile.id, params.storyId);
  const summary = story?.chapters.find((c) => c.kind === "chapter" && c.nr === nr);

  if (!story || !summary) {
    return (
      <div>
        <Link href="/elev" className="link-back">
          <Icon name="tillbaka" size={16} />
          Hem
        </Link>
        <p className="mt-4 text-navy/70">Hittade inte kapitlet.</p>
      </div>
    );
  }
  // Kapitlen låses upp i ordning.
  if (!summary.unlocked) redirect(`/elev/berattelse/${story.id}`);

  const [{ data: chapter }, { data: progress }, { data: rawQuestions }, speech, calm] = await Promise.all([
    supabase
      .from("story_chapters")
      .select("id, sort_order, title, years, mission, body, hook_object, hook_icon, hook_year, hook_rhyme, rhyme_question_id")
      .eq("id", summary.id)
      .single(),
    supabase
      .from("story_progress")
      .select("step, position, listened_done")
      .eq("student_id", profile.id)
      .eq("chapter_id", summary.id)
      .maybeSingle(),
    supabase
      .from("questions")
      .select("id, question, answer_options")
      .eq("story_chapter_id", summary.id)
      .eq("status", "published")
      .order("created_at"),
    getSpeechPrefs(supabase, profile.id),
    isCalmProfile(supabase, profile.id),
  ]);
  if (!chapter) redirect(`/elev/berattelse/${story.id}`);

  // Tre snabbfrågor först, ramsfrågan sist. Facit skickas aldrig till webbläsaren.
  const questions: StoryQuestion[] = (rawQuestions ?? [])
    .map((q) => ({
      id: q.id as string,
      question: q.question as string,
      options: shuffleOptions(Array.isArray(q.answer_options) ? (q.answer_options as string[]) : []),
      isRhyme: q.id === chapter.rhyme_question_id,
    }))
    .sort((a, b) => Number(a.isRhyme) - Number(b.isRhyme));

  const next = story.chapters.find((c) => c.nr === nr + 1);
  const nextHref = next
    ? next.kind === "boss"
      ? `/elev/berattelse/${story.id}/boss`
      : `/elev/berattelse/${story.id}/kapitel/${next.nr}`
    : null;
  const step = progress?.step ?? 0;

  return (
    <ChapterRunner
      key={summary.id}
      storyId={story.id}
      chapter={{
        id: chapter.id,
        nr,
        title: chapter.title,
        years: chapter.years,
        mission: chapter.mission ?? "",
        body: chapter.body ?? "",
        hookObject: chapter.hook_object,
        hookIcon: chapter.hook_icon,
        hookYear: chapter.hook_year,
        hookRhyme: chapter.hook_rhyme,
      }}
      questions={questions}
      initialStep={step >= 1 && step <= 4 ? step : 1}
      initialPosition={progress?.position ?? 0}
      listenedBefore={!!progress?.listened_done}
      totalStars={story.totalStars}
      nextHref={nextHref}
      nextLabel={next ? (next.kind === "boss" ? "Möt slutbossen" : `Nästa: kapitel ${next.nr}`) : null}
      speech={speech}
      calm={calm}
    />
  );
}
