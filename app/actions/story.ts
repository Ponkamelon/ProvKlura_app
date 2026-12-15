"use server";

import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { logEvent } from "@/lib/events/log";
import { EMPTY_PROGRESS, starsFor, type ProgressFlags } from "@/lib/story/levels";
import { getStudentStories } from "@/lib/story/data";

/**
 * Bilplugg ("Den blå knappen"): framsteg per kapitel. Allt som ger
 * stjärnor räknas på servern utifrån sparade svar, och stjärnor kan aldrig
 * minska — bästa resultatet räknas.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Supabase = ReturnType<typeof createClient>;

type ChapterRow = {
  id: string;
  study_set_id: string;
  sort_order: number;
  kind: "chapter" | "boss";
  rhyme_question_id: string | null;
  extra: unknown;
};

async function loadChapter(supabase: Supabase, chapterId: string): Promise<ChapterRow> {
  if (!UUID_RE.test(chapterId)) throw new Error("Okänt kapitel");
  // RLS: eleven ser bara kapitel i berättelser som är tilldelade.
  const { data } = await supabase
    .from("story_chapters")
    .select("id, study_set_id, sort_order, kind, rhyme_question_id, extra")
    .eq("id", chapterId)
    .maybeSingle();
  if (!data) throw new Error("Okänt kapitel");
  return data as ChapterRow;
}

async function loadProgress(supabase: Supabase, studentId: string, chapterId: string) {
  const { data } = await supabase
    .from("story_progress")
    .select("listened_done, rhyme_ok, best_quiz_correct, order_ok, chain_ok, completed_at, attempt_id")
    .eq("student_id", studentId)
    .eq("chapter_id", chapterId)
    .maybeSingle();
  return data as (ProgressFlags & { completed_at: string | null; attempt_id: string | null }) | null;
}

async function totalStars(supabase: Supabase, studentId: string, storyId: string): Promise<number> {
  const [story] = await getStudentStories(supabase, studentId, storyId);
  return story?.totalStars ?? 0;
}

/** Var eleven är i kapitlet (steg 1–5 och plats i berättelsen), så att det går att fortsätta senare. */
export async function saveStoryStepAction(params: { chapterId: string; step: number; position: number }) {
  const profile = await requireProfile("student");
  const supabase = createClient();
  await loadChapter(supabase, params.chapterId);
  const step = Math.max(0, Math.min(5, Math.round(params.step)));
  const position = Math.max(0, Math.min(10000, Math.round(params.position)));
  await supabase.from("story_progress").upsert(
    {
      student_id: profile.id,
      chapter_id: params.chapterId,
      step,
      position,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "student_id,chapter_id" },
  );
}

/** Börja om kapitlet från steg 1. Stjärnorna finns kvar. */
export async function restartChapterAction(chapterId: string) {
  const profile = await requireProfile("student");
  const supabase = createClient();
  const chapter = await loadChapter(supabase, chapterId);
  await supabase.from("story_progress").upsert(
    { student_id: profile.id, chapter_id: chapterId, step: 1, position: 0, attempt_id: null, updated_at: new Date().toISOString() },
    { onConflict: "student_id,chapter_id" },
  );
  revalidatePath(`/elev/berattelse/${chapter.study_set_id}`);
}

/** Lyssnat klart på berättelsen, eller läst texten och tryckt Nästa. */
export async function markListenedAction(chapterId: string) {
  const profile = await requireProfile("student");
  const supabase = createClient();
  await loadChapter(supabase, chapterId);
  await supabase.from("story_progress").upsert(
    { student_id: profile.id, chapter_id: chapterId, listened_done: true, updated_at: new Date().toISOString() },
    { onConflict: "student_id,chapter_id" },
  );
}

/**
 * Startar snabbfrågorna som ett eget pass (läge "story"), så att svaren
 * sparas och rättas precis som i vanliga test. Finns ett påbörjat pass
 * för kapitlet fortsätter det i stället.
 */
export async function startChapterQuizAction(chapterId: string): Promise<{ attemptId: string; answered: Record<string, boolean> }> {
  const profile = await requireProfile("student");
  const supabase = createClient();
  const chapter = await loadChapter(supabase, chapterId);
  const progress = await loadProgress(supabase, profile.id, chapterId);

  if (progress?.attempt_id) {
    const { data: attempt } = await supabase
      .from("attempts")
      .select("id, status")
      .eq("id", progress.attempt_id)
      .eq("student_id", profile.id)
      .maybeSingle();
    if (attempt && attempt.status !== "completed" && attempt.status !== "abandoned") {
      const { data: answers } = await supabase
        .from("answers")
        .select("question_id, correct")
        .eq("attempt_id", attempt.id);
      return {
        attemptId: attempt.id,
        answered: Object.fromEntries((answers ?? []).map((a) => [a.question_id as string, a.correct === true])),
      };
    }
  }

  const { data: questions } = await supabase
    .from("questions")
    .select("id")
    .eq("story_chapter_id", chapterId)
    .eq("status", "published")
    .order("created_at");
  const ids = (questions ?? []).map((q) => q.id as string);

  const { data: attempt, error } = await supabase
    .from("attempts")
    .insert({
      student_id: profile.id,
      study_set_id: chapter.study_set_id,
      total_questions: ids.length,
      question_ids: ids,
      mode: "story",
      source: "berattelse",
      status: "active",
    })
    .select("id")
    .single();
  if (error || !attempt) throw new Error("Kunde inte starta frågorna");

  await supabase.from("story_progress").upsert(
    { student_id: profile.id, chapter_id: chapterId, attempt_id: attempt.id, updated_at: new Date().toISOString() },
    { onConflict: "student_id,chapter_id" },
  );
  await logEvent(supabase, "session_started", {
    sessionId: attempt.id,
    source: "berattelse",
    studySetId: chapter.study_set_id,
    props: { mode: "story", question_count: ids.length },
  });
  return { attemptId: attempt.id as string, answered: {} };
}

export type StarResult = {
  /** Kapitlets stjärnor den här gången (0–3). */
  runStars: number;
  /** Kapitlets bästa stjärnor efter rundan. */
  chapterStars: number;
  totalBefore: number;
  totalAfter: number;
};

/**
 * Snabbfrågorna är klara: räknar rätt svar från passet på servern och
 * sparar bästa resultatet. Kapitlet räknas som klart.
 */
export async function finishChapterAction(params: { chapterId: string; attemptId: string }): Promise<StarResult> {
  const profile = await requireProfile("student");
  const supabase = createClient();
  const chapter = await loadChapter(supabase, params.chapterId);
  if (chapter.kind !== "chapter" || !UUID_RE.test(params.attemptId)) throw new Error("Okänt kapitel");

  const { data: attempt } = await supabase
    .from("attempts")
    .select("id, study_set_id, mode, status, started_at, total_questions")
    .eq("id", params.attemptId)
    .eq("student_id", profile.id)
    .maybeSingle();
  if (!attempt || attempt.mode !== "story" || attempt.study_set_id !== chapter.study_set_id) {
    throw new Error("Hittade inte frågorna");
  }

  const totalBefore = await totalStars(supabase, profile.id, chapter.study_set_id);
  const before = (await loadProgress(supabase, profile.id, params.chapterId)) ?? { ...EMPTY_PROGRESS, completed_at: null, attempt_id: null };

  const { data: chapterQuestions } = await supabase.from("questions").select("id").eq("story_chapter_id", params.chapterId);
  const chapterIds = new Set((chapterQuestions ?? []).map((q) => q.id as string));
  const { data: answers } = await supabase.from("answers").select("question_id, correct").eq("attempt_id", attempt.id);
  let quizCorrect = 0;
  let rhymeCorrect = false;
  for (const a of answers ?? []) {
    if (!chapterIds.has(a.question_id as string) || a.correct !== true) continue;
    if (a.question_id === chapter.rhyme_question_id) rhymeCorrect = true;
    else quizCorrect += 1;
  }

  const now = new Date().toISOString();
  const next = {
    listened_done: before.listened_done,
    rhyme_ok: before.rhyme_ok || rhymeCorrect,
    best_quiz_correct: Math.max(before.best_quiz_correct, quizCorrect),
    order_ok: false,
    chain_ok: false,
  };
  await supabase.from("story_progress").upsert(
    {
      student_id: profile.id,
      chapter_id: params.chapterId,
      rhyme_ok: next.rhyme_ok,
      best_quiz_correct: next.best_quiz_correct,
      completed_at: before.completed_at ?? now,
      step: 0,
      position: 0,
      attempt_id: null,
      updated_at: now,
    },
    { onConflict: "student_id,chapter_id" },
  );

  if (attempt.status !== "completed") {
    await supabase
      .from("attempts")
      .update({ score: quizCorrect + Number(rhymeCorrect), completed_at: now, status: "completed", last_activity_at: now })
      .eq("id", attempt.id);
    await logEvent(supabase, "session_completed", {
      sessionId: attempt.id,
      source: "berattelse",
      studySetId: chapter.study_set_id,
      props: {
        mode: "story",
        question_count: attempt.total_questions ?? 0,
        answered_count: (answers ?? []).length,
        duration_s: Math.max(0, Math.round((Date.now() - Date.parse(attempt.started_at)) / 1000)),
      },
    });
  }

  const totalAfter = await totalStars(supabase, profile.id, chapter.study_set_id);
  revalidatePath(`/elev/berattelse/${chapter.study_set_id}`);
  revalidatePath("/elev");
  return {
    runStars: Number(before.listened_done) + Number(rhymeCorrect) + Number(quizCorrect >= 2),
    chapterStars: starsFor("chapter", next),
    totalBefore,
    totalAfter,
  };
}

type BossExtra = {
  timeline: { chapter: number; label: string; year: string; meaning: string }[];
  chain: { starter: string; event: string }[];
};

async function saveBoss(
  supabase: Supabase,
  studentId: string,
  chapter: ChapterRow,
  patch: Partial<{ order_ok: boolean; chain_ok: boolean }>,
): Promise<{ totalBefore: number; totalAfter: number }> {
  const totalBefore = await totalStars(supabase, studentId, chapter.study_set_id);
  const before = await loadProgress(supabase, studentId, chapter.id);
  const order_ok = (before?.order_ok ?? false) || !!patch.order_ok;
  const chain_ok = (before?.chain_ok ?? false) || !!patch.chain_ok;
  const now = new Date().toISOString();
  await supabase.from("story_progress").upsert(
    {
      student_id: studentId,
      chapter_id: chapter.id,
      order_ok,
      chain_ok,
      completed_at: before?.completed_at ?? (order_ok && chain_ok ? now : null),
      updated_at: now,
    },
    { onConflict: "student_id,chapter_id" },
  );
  const totalAfter = await totalStars(supabase, studentId, chapter.study_set_id);
  revalidatePath(`/elev/berattelse/${chapter.study_set_id}`);
  revalidatePath("/elev");
  return { totalBefore, totalAfter };
}

/**
 * Slutbossen, utmaning 1: de sex föremålen i ordning. Eleven skickar
 * kapitlens id i den ordning hen lagt dem; svaret visar vilka platser som
 * är rätt, så att eleven kan flytta de andra och försöka igen.
 */
export async function checkBossOrderAction(params: { bossId: string; order: string[] }) {
  const profile = await requireProfile("student");
  const supabase = createClient();
  const boss = await loadChapter(supabase, params.bossId);
  if (boss.kind !== "boss") throw new Error("Okänt kapitel");

  const { data: chapters } = await supabase
    .from("story_chapters")
    .select("id, sort_order")
    .eq("study_set_id", boss.study_set_id)
    .eq("kind", "chapter")
    .order("sort_order");
  const correctOrder = (chapters ?? []).map((c) => c.id as string);
  const placed = params.order.slice(0, correctOrder.length);
  const correctAt = correctOrder.map((id, i) => placed[i] === id);
  const allCorrect = placed.length === correctOrder.length && correctAt.every(Boolean);

  const totals = allCorrect ? await saveBoss(supabase, profile.id, boss, { order_ok: true }) : null;
  // Årtal och betydelse visas först när ordningen är rätt.
  const reveal = allCorrect ? ((boss.extra as BossExtra | null)?.timeline ?? []) : null;
  return { correctAt, allCorrect, totals, reveal };
}

/** Slutbossen, utmaning 2: händelserna i orsakskedjan på rätt plats. */
export async function checkBossChainAction(params: { bossId: string; events: string[] }) {
  const profile = await requireProfile("student");
  const supabase = createClient();
  const boss = await loadChapter(supabase, params.bossId);
  if (boss.kind !== "boss") throw new Error("Okänt kapitel");

  const chain = ((boss.extra as BossExtra | null)?.chain ?? []).map((c) => c.event);
  const correctAt = chain.map((event, i) => params.events[i] === event);
  const allCorrect = chain.length > 0 && correctAt.every(Boolean);

  const totals = allCorrect ? await saveBoss(supabase, profile.id, boss, { chain_ok: true }) : null;
  return { correctAt, allCorrect, totals };
}
