import Link from "next/link";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getStudentStories, isCalmProfile } from "@/lib/story/data";
import { getSpeechPrefs } from "@/lib/speech/prefs";
import { shuffle } from "@/lib/quiz/selection";
import { BossRunner, type BossItem, type RevealRow } from "@/components/story/BossRunner";
import { Icon } from "@/components/Icon";

type BossExtra = {
  timeline: RevealRow[];
  chain: { starter: string; event: string }[];
  opinion_starter?: string;
};

/** Blandar tills ordningen inte redan råkar vara rätt. */
function shuffledWrong<T>(list: T[]): T[] {
  for (let i = 0; i < 10; i++) {
    const s = shuffle(list);
    if (s.some((x, j) => x !== list[j])) return s;
  }
  return [...list].reverse();
}

export default async function StoryBossPage({ params }: { params: { storyId: string } }) {
  const profile = await requireProfile("student");
  const supabase = createClient();
  const [story] = await getStudentStories(supabase, profile.id, params.storyId);
  const summary = story?.chapters.find((c) => c.kind === "boss");

  if (!story || !summary) {
    return (
      <div>
        <Link href="/elev" className="link-back">
          <Icon name="tillbaka" size={16} />
          Hem
        </Link>
        <p className="mt-4 text-navy/70">Hittade inte slutbossen.</p>
      </div>
    );
  }
  // Slutbossen öppnar när alla sex kapitel är klara.
  if (!summary.unlocked) redirect(`/elev/berattelse/${story.id}`);

  const [{ data: boss }, { data: progress }, speech, calm] = await Promise.all([
    supabase.from("story_chapters").select("id, extra").eq("id", summary.id).single(),
    supabase
      .from("story_progress")
      .select("order_ok, chain_ok")
      .eq("student_id", profile.id)
      .eq("chapter_id", summary.id)
      .maybeSingle(),
    getSpeechPrefs(supabase, profile.id),
    isCalmProfile(supabase, profile.id),
  ]);
  const extra = (boss?.extra ?? { timeline: [], chain: [] }) as BossExtra;
  const orderOk = !!progress?.order_ok;
  const chainOk = !!progress?.chain_ok;

  // Föremålen utan årtal, blandade. Id:t är kapitlets, så servern kan rätta.
  const items: BossItem[] = story.chapters
    .filter((c) => c.kind === "chapter")
    .map((c) => ({ id: c.id, label: c.hookObject ?? c.title, icon: c.hookIcon }));
  const chainEvents = extra.chain.map((c) => c.event);

  return (
    <BossRunner
      storyId={story.id}
      bossId={summary.id}
      items={orderOk ? items : shuffledWrong(items)}
      starters={extra.chain.map((c) => c.starter)}
      events={chainOk ? chainEvents : shuffledWrong(chainEvents)}
      opinionStarter={extra.opinion_starter ?? "Jag tror att det viktigaste var …"}
      orderOk={orderOk}
      chainOk={chainOk}
      reveal={orderOk ? extra.timeline : null}
      solution={chainOk ? chainEvents : null}
      totalStars={story.totalStars}
      speech={speech}
      calm={calm}
    />
  );
}
