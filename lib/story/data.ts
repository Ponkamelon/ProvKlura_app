import { EMPTY_PROGRESS, starsFor, CHAPTER_MAX_STARS, BOSS_MAX_STARS, type ProgressFlags } from "@/lib/story/levels";

type Client = ReturnType<typeof import("@/lib/supabase/server").createClient>;

export type StoryChapterSummary = {
  id: string;
  nr: number;
  kind: "chapter" | "boss";
  title: string;
  years: string | null;
  hookIcon: string | null;
  hookObject: string | null;
  stars: number;
  maxStars: number;
  unlocked: boolean;
  completed: boolean;
  /** Steg 1–5 som eleven har lämnat mitt i, annars 0. */
  inProgressStep: number;
};

export type StoryOverview = {
  id: string;
  title: string;
  chapters: StoryChapterSummary[];
  totalStars: number;
};

type ChapterRow = {
  id: string;
  study_set_id: string;
  sort_order: number;
  kind: "chapter" | "boss";
  title: string;
  years: string | null;
  hook_icon: string | null;
  hook_object: string | null;
};

type ProgressRow = ProgressFlags & {
  chapter_id: string;
  step: number;
  completed_at: string | null;
};

/** Bygger översikten: stjärnor per kapitel och vilka kapitel som är upplåsta. */
function buildOverview(set: { id: string; title: string }, chapters: ChapterRow[], progress: ProgressRow[]): StoryOverview {
  const byChapter = new Map(progress.map((p) => [p.chapter_id, p]));
  const sorted = chapters.filter((c) => c.study_set_id === set.id).sort((a, b) => a.sort_order - b.sort_order);
  const result: StoryChapterSummary[] = [];
  let previousDone = true;
  for (const c of sorted) {
    const p = byChapter.get(c.id);
    const completed = !!p?.completed_at;
    // Kapitlen låses upp i ordning; slutbossen när alla sex kapitel är klara.
    const unlocked = c.kind === "boss" ? result.every((r) => r.completed) : previousDone;
    result.push({
      id: c.id,
      nr: c.sort_order,
      kind: c.kind,
      title: c.title,
      years: c.years,
      hookIcon: c.kind === "boss" ? "boss" : c.hook_icon,
      hookObject: c.hook_object,
      stars: starsFor(c.kind, p ?? EMPTY_PROGRESS),
      maxStars: c.kind === "boss" ? BOSS_MAX_STARS : CHAPTER_MAX_STARS,
      unlocked,
      completed,
      inProgressStep: p && p.step >= 1 && p.step <= 4 ? p.step : 0,
    });
    if (c.kind === "chapter") previousDone = completed;
  }
  return { id: set.id, title: set.title, chapters: result, totalStars: result.reduce((n, r) => n + r.stars, 0) };
}

/**
 * Berättelser för en elev, med framsteg. Fungerar både för eleven själv och
 * för föräldern (RLS: is_my_student / is_assigned_to_study_set).
 */
export async function getStudentStories(supabase: Client, studentId: string, onlySetId?: string): Promise<StoryOverview[]> {
  let query = supabase
    .from("assignments")
    .select("study_set_id, study_sets!inner(id, title, set_type, status)")
    .eq("student_id", studentId)
    .eq("study_sets.set_type", "berattelse");
  if (onlySetId) query = query.eq("study_set_id", onlySetId);
  const { data: rows } = await query;
  const sets = ((rows ?? []) as unknown as { study_sets: { id: string; title: string; status: string } | null }[])
    .map((r) => r.study_sets)
    .filter((s): s is { id: string; title: string; status: string } => !!s && s.status === "published");
  if (!sets.length) return [];

  const setIds = sets.map((s) => s.id);
  const { data: chapters } = await supabase
    .from("story_chapters")
    .select("id, study_set_id, sort_order, kind, title, years, hook_icon, hook_object")
    .in("study_set_id", setIds);
  const chapterIds = ((chapters ?? []) as ChapterRow[]).map((c) => c.id);
  const { data: progress } = chapterIds.length
    ? await supabase
        .from("story_progress")
        .select("chapter_id, step, completed_at, listened_done, rhyme_ok, best_quiz_correct, order_ok, chain_ok")
        .eq("student_id", studentId)
        .in("chapter_id", chapterIds)
    : { data: [] };

  return sets.map((s) => buildOverview(s, (chapters ?? []) as ChapterRow[], (progress ?? []) as ProgressRow[]));
}

/** Lugn profil: ingen konfetti, bara en lugn markering vid ny nivå. */
export async function isCalmProfile(supabase: Client, studentId: string): Promise<boolean> {
  const { data } = await supabase
    .from("student_preferences")
    .select("animation_level")
    .eq("student_id", studentId)
    .maybeSingle();
  return !!data && data.animation_level !== "normal";
}
