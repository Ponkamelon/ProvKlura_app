"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { StoryMeter } from "@/components/story/StoryMeter";
import { StarRow } from "@/components/story/StoryTimeline";
import { Confetti } from "@/components/story/Confetti";
import { useSpeech } from "@/lib/speech/useSpeech";
import { useWakeLock } from "@/lib/speech/useWakeLock";
import { RATE_VALUE, optionLetter, questionSpeechParts, splitSentences, toSpeechText, type SpeechRate } from "@/lib/speech/text";
import { hookIcon, levelUp } from "@/lib/story/levels";
import { submitAnswerAction } from "@/app/actions/quiz";
import {
  finishChapterAction,
  markListenedAction,
  restartChapterAction,
  saveStoryStepAction,
  startChapterQuizAction,
  type StarResult,
} from "@/app/actions/story";

export type StoryChapterData = {
  id: string;
  nr: number;
  title: string;
  years: string | null;
  mission: string;
  body: string;
  hookObject: string | null;
  hookIcon: string | null;
  hookYear: string | null;
  hookRhyme: string | null;
};

export type StoryQuestion = {
  id: string;
  question: string;
  options: string[];
  isRhyme: boolean;
};

type Feedback = { selected: string; correct: boolean; correctAnswer: string; explanation: string | null };

const STEP_NAMES = ["Uppdraget", "Berättelsen", "Hållhaken", "Snabbfrågor", "Stjärnor"];

/**
 * Ett kapitel i Bilplugg, fem steg med en sak per skärm:
 * 1 Uppdraget, 2 Berättelsen, 3 Hållhaken, 4 Snabbfrågor, 5 Stjärnor.
 * Steg och plats sparas löpande, så att eleven kan fortsätta senare.
 */
export function ChapterRunner({
  storyId,
  chapter,
  questions,
  initialStep,
  initialPosition,
  listenedBefore,
  totalStars,
  nextHref,
  nextLabel,
  speech,
  calm,
}: {
  storyId: string;
  chapter: StoryChapterData;
  questions: StoryQuestion[];
  initialStep: number;
  initialPosition: number;
  listenedBefore: boolean;
  totalStars: number;
  nextHref: string | null;
  nextLabel: string | null;
  speech: { autoRead: boolean; rate: SpeechRate };
  calm: boolean;
}) {
  const [step, setStep] = useState(Math.min(4, Math.max(1, initialStep)));
  const { isSupported: canSpeak, isSpeaking, speak, stop } = useSpeech(RATE_VALUE[speech.rate]);
  useWakeLock(isSpeaking);

  // Berättelsen som meningar för uppläsningen, och vilket stycke varje mening hör till.
  const paragraphs = useMemo(() => chapter.body.split("\n").map((p) => p.trim()).filter(Boolean), [chapter.body]);
  const { sentences, paragraphOf } = useMemo(() => {
    const s: string[] = [];
    const p: number[] = [];
    paragraphs.forEach((para, i) => {
      for (const sentence of splitSentences(para)) {
        s.push(sentence);
        p.push(i);
      }
    });
    return { sentences: s, paragraphOf: p };
  }, [paragraphs]);

  // Steg 2: plats i berättelsen.
  const [position, setPosition] = useState(initialStep === 2 ? Math.min(initialPosition, Math.max(0, sentences.length - 1)) : 0);
  const [playing, setPlaying] = useState(false);
  const [showText, setShowText] = useState(false);
  const [textSeen, setTextSeen] = useState(false);
  const [listened, setListened] = useState(false);
  const positionRef = useRef(position);
  positionRef.current = position;

  // Steg 4: snabbfrågorna.
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [qIndex, setQIndex] = useState(0);
  const [results, setResults] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shownAt = useRef(Date.now());

  // Steg 5.
  const [result, setResult] = useState<StarResult | null>(null);

  const save = (s: number, pos: number) => {
    saveStoryStepAction({ chapterId: chapter.id, step: s, position: pos }).catch(() => undefined);
  };

  const goTo = (s: number, pos = 0) => {
    stop();
    setPlaying(false);
    setStep(s);
    if (s <= 4) save(s, pos);
    window.scrollTo({ top: 0 });
  };

  // Spara att kapitlet har påbörjats.
  useEffect(() => {
    save(step, step === 2 ? position : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ───── Steg 1: Uppdraget ─────
  const missionParts = useMemo(
    () => [`Kapitel ${chapter.nr}. ${toSpeechText(chapter.title)}.`, { pause: 400 }, ...splitSentences(chapter.mission)],
    [chapter.nr, chapter.title, chapter.mission],
  );
  useEffect(() => {
    if (step === 1 && speech.autoRead && canSpeak) speak(missionParts);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, canSpeak]);

  // ───── Steg 2: Berättelsen ─────
  const playFrom = (from: number) => {
    const start = from >= sentences.length ? 0 : from;
    setPlaying(true);
    speak(sentences.slice(start), {
      onPart: (i) => {
        const pos = start + i;
        setPosition(pos);
        if (pos % 3 === 0) save(2, pos);
      },
      onDone: () => {
        setPlaying(false);
        setPosition(sentences.length);
        setListened(true);
        markListenedAction(chapter.id).catch(() => undefined);
        save(2, 0);
      },
    });
  };

  const togglePlay = () => {
    if (playing) {
      stop();
      setPlaying(false);
      save(2, positionRef.current);
    } else {
      playFrom(positionRef.current);
    }
  };

  // Spara platsen om eleven lämnar sidan mitt i.
  useEffect(() => {
    if (step !== 2) return;
    const onHide = () => {
      if (document.visibilityState === "hidden") save(2, positionRef.current);
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const rhymeParts = useMemo(
    () => [
      ...(chapter.hookObject ? [`${toSpeechText(chapter.hookObject)}.`] : []),
      ...(chapter.hookYear ? [`${toSpeechText(chapter.hookYear)}.`] : []),
      { pause: 400 },
      ...(chapter.hookRhyme ? splitSentences(chapter.hookRhyme) : []),
      { pause: 400 },
      "Säg ramsan tre gånger!",
    ],
    [chapter.hookObject, chapter.hookYear, chapter.hookRhyme],
  );

  const finishStory = () => {
    // Stjärna 1: lyssnat klart, eller läst texten med Visa texten.
    if (listened || textSeen || !canSpeak) {
      markListenedAction(chapter.id).catch(() => undefined);
      setListened(true);
    }
    goTo(3);
    // Hållhaken läses upp direkt (i samma tryck, så att iPhone tillåter ljudet).
    if (canSpeak) speak(rhymeParts);
  };

  // ───── Steg 4: Snabbfrågor ─────
  useEffect(() => {
    if (step !== 4 || attemptId) return;
    let cancelled = false;
    startChapterQuizAction(chapter.id)
      .then(({ attemptId: id, answered }) => {
        if (cancelled) return;
        setAttemptId(id);
        setResults(answered);
        const firstOpen = questions.findIndex((q) => !(q.id in answered));
        setQIndex(firstOpen === -1 ? questions.length : firstOpen);
        shownAt.current = Date.now();
      })
      .catch(() => setError("Det gick inte att starta frågorna. Försök igen."));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, attemptId]);

  const current = step === 4 && attemptId ? questions[qIndex] : undefined;

  // Läs upp frågan och alternativen, aldrig svaret, innan eleven har svarat.
  useEffect(() => {
    if (!current || feedback || !speech.autoRead || !canSpeak) return;
    speak(questionSpeechParts(current.question, current.options));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, feedback, canSpeak]);

  const answer = async (opt: string) => {
    if (!current || !attemptId || feedback || busy) return;
    stop();
    setBusy(true);
    setError(null);
    try {
      const r = await submitAnswerAction({
        attemptId,
        questionId: current.id,
        selectedAnswer: opt,
        responseTimeMs: Date.now() - shownAt.current,
      });
      setFeedback({ selected: opt, correct: r.correct, correctAnswer: r.correctAnswer, explanation: r.explanation });
      setResults((prev) => ({ ...prev, [current.id]: r.correct }));
      if (speech.autoRead && canSpeak) {
        speak(r.correct ? ["Rätt!"] : [`Inte riktigt. Rätt svar: ${toSpeechText(r.correctAnswer)}.`]);
      }
    } catch {
      setError("Svaret kunde inte sparas. Försök igen.");
    } finally {
      setBusy(false);
    }
  };

  const nextQuestion = async () => {
    stop();
    setFeedback(null);
    const next = qIndex + 1;
    if (next < questions.length) {
      setQIndex(next);
      save(4, next);
      shownAt.current = Date.now();
      return;
    }
    await finish();
  };

  const finish = async () => {
    if (!attemptId) return;
    setBusy(true);
    try {
      const r = await finishChapterAction({ chapterId: chapter.id, attemptId });
      setResult(r);
      setStep(5);
      window.scrollTo({ top: 0 });
    } catch {
      setError("Det gick inte att spara stjärnorna. Försök igen.");
    } finally {
      setBusy(false);
    }
  };

  // Alla frågor redan besvarade (eleven kom tillbaka efter sista svaret).
  useEffect(() => {
    if (step === 4 && attemptId && qIndex >= questions.length && !busy && !result) finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, attemptId, qIndex]);

  // ───── Steg 5: Stjärnor och ny nivå ─────
  const newLevel = result ? levelUp(result.totalBefore, result.totalAfter) : null;
  useEffect(() => {
    if (step !== 5 || !newLevel || !canSpeak) return;
    // Konfettin först (högst två sekunder), sedan läses nivåtexten upp.
    const t = setTimeout(() => speak([newLevel.levelUp]), calm ? 600 : 2000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, newLevel?.title]);

  const quizQuestions = questions.filter((q) => !q.isRhyme);
  const quizCorrect = quizQuestions.filter((q) => results[q.id]).length;
  const rhymeQuestion = questions.find((q) => q.isRhyme);
  const rhymeCorrect = !!rhymeQuestion && results[rhymeQuestion.id] === true;

  const startOver = async () => {
    stop();
    await restartChapterAction(chapter.id);
    window.location.reload();
  };

  const speakerButton = (parts: Parameters<typeof speak>[0], label: string) =>
    canSpeak && (
      <button
        type="button"
        onClick={() => (isSpeaking ? stop() : speak(parts))}
        aria-pressed={isSpeaking}
        aria-label={isSpeaking ? "Stoppa uppläsningen" : label}
        title={isSpeaking ? "Stoppa uppläsningen" : label}
        className={
          "flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 transition-colors " +
          (isSpeaking ? "border-ocean bg-ocean text-white" : "border-sand-deep bg-white text-ocean hover:border-ocean")
        }
      >
        <Icon name={isSpeaking ? "stoppa" : "lyssna"} />
      </button>
    );

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <Link href={`/elev/berattelse/${storyId}`} className="link-back" onClick={() => stop()}>
          <Icon name="tillbaka" size={16} />
          Tidslinjen
        </Link>
        {step < 5 && step > 1 && (
          <button type="button" onClick={startOver} className="text-sm text-navy/50 hover:underline">
            Börja om kapitlet
          </button>
        )}
      </div>

      {/* Stegen som prickar: en sak per skärm. */}
      <ol className="mt-4 flex items-center gap-1.5" aria-label={`Steg ${step} av 5: ${STEP_NAMES[step - 1]}`}>
        {STEP_NAMES.map((name, i) => (
          <li
            key={name}
            aria-hidden
            className={`h-2 flex-1 rounded-full ${i + 1 < step ? "bg-turquoise" : i + 1 === step ? "bg-ocean" : "bg-sand-deep/70"}`}
          />
        ))}
      </ol>
      <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-navy/60">
        Steg {step} av 5 · {STEP_NAMES[step - 1]}
      </p>

      <div className="notebook-card mt-4 p-5 sm:p-6">
        {step === 1 && (
          <div className="text-center">
            <p className="text-sm text-navy/60">
              Kapitel {chapter.nr}
              {chapter.years ? ` · ${chapter.years}` : ""}
            </p>
            <h1 className="mt-1 font-display text-2xl font-semibold text-navy">{chapter.title}</h1>
            <p className="mt-6 text-xs font-semibold uppercase tracking-wide text-coral">Ditt uppdrag</p>
            <p className="mt-2 text-2xl font-medium leading-snug text-navy">{chapter.mission}</p>
            <div className="mt-6 flex justify-center">{speakerButton(missionParts, "Läs upp uppdraget")}</div>
            <button
              type="button"
              className="btn-primary mt-8 w-full py-4 text-lg"
              onClick={() => {
                goTo(2, position);
                if (canSpeak) playFrom(position);
              }}
            >
              Starta berättelsen
              <Icon name="nasta" />
            </button>
          </div>
        )}

        {step === 2 && (
          <div>
            <p className="text-center text-sm text-navy/60">{chapter.mission}</p>
            {canSpeak ? (
              <div className="mt-6 flex flex-col items-center">
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={playing ? "Pausa berättelsen" : listened ? "Lyssna igen" : "Spela berättelsen"}
                  className={
                    "flex h-24 w-24 items-center justify-center rounded-full text-white shadow-card transition-transform active:scale-95 " +
                    (playing ? "bg-ocean" : "bg-coral")
                  }
                >
                  <span className="text-4xl leading-none" aria-hidden>
                    {playing ? "❚❚" : "▶"}
                  </span>
                </button>
                <p className="mt-3 text-sm text-navy/70">
                  {playing
                    ? "Lyssna…"
                    : listened
                      ? "Bra lyssnat! Tryck Nästa."
                      : position > 0
                        ? "Pausad. Tryck för att fortsätta."
                        : "Tryck för att lyssna"}
                </p>
                <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-sand-deep/60" aria-hidden>
                  <div
                    className="h-full rounded-full bg-turquoise transition-[width] duration-500"
                    style={{ width: `${Math.min(100, (position / Math.max(1, sentences.length)) * 100)}%` }}
                  />
                </div>
                <p className="mt-2 text-xs text-navy/50">Hörs inget? Stäng av ljudlöst läge på telefonen.</p>
              </div>
            ) : (
              <p className="mt-4 rounded-xl bg-seafoam p-3 text-sm text-ocean-dark">
                Uppläsning fungerar inte i den här webbläsaren. Läs texten i stället.
              </p>
            )}

            {canSpeak && (
              <label className="mt-6 flex cursor-pointer items-center justify-center gap-3 text-base font-medium text-navy">
                <input
                  type="checkbox"
                  className="h-6 w-6 accent-ocean"
                  checked={showText}
                  onChange={(e) => {
                    setShowText(e.target.checked);
                    if (e.target.checked) setTextSeen(true);
                  }}
                />
                Visa texten
              </label>
            )}

            {(showText || !canSpeak) && (
              <div className="mt-4 space-y-3 text-lg leading-relaxed text-navy">
                {paragraphs.map((p, i) => (
                  <p
                    key={i}
                    className={
                      playing && paragraphOf[Math.min(position, paragraphOf.length - 1)] === i
                        ? "-mx-2 rounded-lg bg-seafoam px-2"
                        : ""
                    }
                  >
                    {p}
                  </p>
                ))}
              </div>
            )}

            <button type="button" className="btn-primary mt-8 w-full py-4 text-lg" onClick={finishStory}>
              Nästa
              <Icon name="nasta" />
            </button>
          </div>
        )}

        {step === 3 && (
          <div className="text-center">
            <p className="text-xs font-semibold uppercase tracking-wide text-coral">Hållhaken</p>
            <p className="mt-4 text-7xl" aria-hidden>
              {hookIcon(chapter.hookIcon)}
            </p>
            {chapter.hookObject && <p className="mt-3 font-display text-xl font-semibold text-navy">{chapter.hookObject}</p>}
            {chapter.hookYear && <p className="mt-1 font-mono text-lg text-ocean">{chapter.hookYear}</p>}
            {chapter.hookRhyme && (
              <p className="mt-6 rounded-2xl bg-seafoam px-4 py-5 text-2xl font-medium leading-snug text-navy">
                ”{chapter.hookRhyme}”
              </p>
            )}
            <p className="mt-6 text-lg font-semibold text-navy">Säg ramsan tre gånger!</p>
            <div className="mt-4 flex justify-center">{speakerButton(rhymeParts, "Läs upp ramsan")}</div>
            <button type="button" className="btn-primary mt-8 w-full py-4 text-lg" onClick={() => goTo(4)}>
              Klart
              <Icon name="nasta" />
            </button>
          </div>
        )}

        {step === 4 && (
          <div>
            {!attemptId && !error && <p className="text-center text-navy/60">Laddar frågorna…</p>}
            {current && (
              <>
                <p className="text-sm text-navy/60">
                  Fråga {qIndex + 1} av {questions.length}
                  {current.isRhyme && <span className="ml-2 font-semibold text-coral">Ramsfråga</span>}
                </p>
                <div className="mt-2 flex items-start gap-3">
                  <p className="flex-1 text-xl font-medium leading-snug text-navy">
                    {current.question.replace(/^Ramsfråga:\s*/, "")}
                  </p>
                  {!feedback && speakerButton(questionSpeechParts(current.question, current.options), "Läs upp frågan")}
                </div>
                <div className="mt-6 space-y-3">
                  {current.options.map((opt, i) => (
                    <button
                      key={opt}
                      type="button"
                      disabled={!!feedback || busy}
                      onClick={() => answer(opt)}
                      className={
                        "w-full rounded-2xl border-2 px-4 py-4 text-left text-lg transition-colors " +
                        (feedback
                          ? opt === feedback.correctAnswer
                            ? "border-turquoise bg-seafoam"
                            : opt === feedback.selected
                              ? "border-coral bg-coral/10"
                              : "border-sand-deep opacity-60"
                          : "border-sand-deep bg-white hover:border-ocean")
                      }
                    >
                      <span className="mr-2 font-mono text-sm text-navy/40">{optionLetter(i)}</span>
                      {opt}
                    </button>
                  ))}
                </div>
                {feedback && (
                  <div className={"mt-4 rounded-xl p-3 " + (feedback.correct ? "bg-seafoam text-ocean-dark" : "bg-coral/10 text-coral-dark")}>
                    <p className="font-semibold">{feedback.correct ? "Rätt ✓" : "Inte riktigt"}</p>
                    {!feedback.correct && <p>Rätt svar: {feedback.correctAnswer}</p>}
                    {feedback.explanation && <p className="mt-1 text-navy/70">{feedback.explanation}</p>}
                  </div>
                )}
                {feedback && (
                  <button type="button" className="btn-primary mt-6 w-full py-4 text-lg" onClick={nextQuestion} disabled={busy}>
                    {qIndex + 1 < questions.length ? "Nästa fråga" : "Se dina stjärnor"}
                    <Icon name="nasta" />
                  </button>
                )}
              </>
            )}
            {error && (
              <div className="mt-4 rounded-xl bg-coral/10 p-3 text-sm text-coral-dark">
                <p>{error}</p>
                <button type="button" className="mt-2 font-semibold underline" onClick={() => window.location.reload()}>
                  Ladda om
                </button>
              </div>
            )}
          </div>
        )}

        {step === 5 && result && (
          <div className="text-center">
            {!calm && <Confetti show={!!newLevel} />}
            <p className="text-xs font-semibold uppercase tracking-wide text-coral">Kapitel {chapter.nr} klart</p>
            <h1 className="mt-1 font-display text-2xl font-semibold text-navy">{chapter.title}</h1>
            <p className={`mt-4 ${calm ? "" : "story-pop"}`}>
              <StarRow stars={result.chapterStars} max={3} size="text-5xl" />
            </p>
            <ul className="mx-auto mt-5 max-w-sm space-y-2 text-left">
              {[
                { ok: listened || listenedBefore, text: "Lyssnat på berättelsen" },
                { ok: rhymeCorrect, text: "Ramsfrågan rätt" },
                { ok: quizCorrect >= 2, text: `Snabbfrågor: ${quizCorrect} av ${quizQuestions.length} rätt (minst 2)` },
              ].map((row) => (
                <li key={row.text} className="flex items-center gap-3 rounded-xl bg-white/70 px-3 py-2">
                  <span className={`text-xl ${row.ok ? "text-sun" : "text-navy/20"}`} aria-hidden>
                    ★
                  </span>
                  <span className="text-navy">{row.text}</span>
                  <span className="sr-only">{row.ok ? "klart" : "inte klart"}</span>
                </li>
              ))}
            </ul>
            {result.chapterStars > result.runStars && (
              <p className="mt-2 text-sm text-navy/60">Ditt bästa resultat räknas, så du behåller {result.chapterStars} stjärnor.</p>
            )}

            {newLevel && (
              <div
                className={
                  "mt-6 rounded-2xl border-2 p-4 " + (calm ? "border-sand-deep bg-white" : "story-pop border-sun bg-sun/15")
                }
                role="status"
              >
                <p className="text-xs font-semibold uppercase tracking-wide text-navy/60">Ny nivå</p>
                <p className="font-display text-xl font-semibold text-navy">{newLevel.title}</p>
                <p className="text-navy/80">{newLevel.levelUp}</p>
              </div>
            )}

            <div className="mt-6 text-left">
              <StoryMeter stars={result.totalAfter} from={result.totalBefore} />
            </div>

            <div className="mt-8 space-y-3">
              {nextHref && (
                <Link href={nextHref} className="btn-primary w-full py-4 text-lg" onClick={() => stop()}>
                  {nextLabel}
                  <Icon name="nasta" />
                </Link>
              )}
              <Link href={`/elev/berattelse/${storyId}`} className="btn-secondary w-full" onClick={() => stop()}>
                Till tidslinjen
              </Link>
              <button type="button" onClick={startOver} className="w-full text-sm text-navy/60 hover:underline">
                Gör om kapitlet och samla fler stjärnor
              </button>
            </div>
          </div>
        )}
      </div>

      {step < 5 && <p className="mt-4 text-center text-xs text-navy/50">Du kan pausa när som helst. Vi sparar var du är. Totalt ★ {totalStars}/20</p>}
    </div>
  );
}
