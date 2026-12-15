"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  startAttemptAction,
  submitAnswerAction,
  finishAttemptAction,
  abandonAttemptAction,
  pauseAttemptAction,
  resumeAttemptAction,
  getRoundSummaryAction,
} from "@/app/actions/quiz";
import type { RoundSummary } from "@/lib/quiz/summary";
import { Medal, medalForPercent } from "@/components/Medal";
import { Icon } from "@/components/Icon";
import { RenewalRequestButton } from "@/components/RenewalRequestButton";
import { useSpeech } from "@/lib/speech/useSpeech";
import { useWakeLock } from "@/lib/speech/useWakeLock";
import { RATE_VALUE, optionLetter, questionSpeechParts, type SpeechRate } from "@/lib/speech/text";

type QuizQuestion = {
  id: string;
  question: string;
  question_type: "multiple_choice" | "true_false" | "short_answer" | "concept";
  answer_options: string[] | null;
  image_url?: string | null;
};

type Feedback = {
  correct: boolean;
  correctAnswer: string;
  explanation: string | null;
};

type AnsweredRecord = QuizQuestion & Feedback & { selectedAnswer: string };

export function QuizRunner({
  studySetId,
  questions,
  feedbackTiming = "immediate",
  canRequestRenewal = true,
  mode = "test",
  canPause = false,
  resume,
  source = "testsida",
  showSummary = false,
  speech,
}: {
  /** null för blandad repetition, som hämtar frågor från flera test. */
  studySetId: string | null;
  questions: QuizQuestion[];
  feedbackTiming?: "immediate" | "end_of_test";
  /** Falskt för "Träna mina fel" — där räknas inte alla rätt som att kunna hela testet. */
  canRequestRenewal?: boolean;
  /** Passets typ, sparas på passet och i händelseloggen. */
  mode?: "test" | "short" | "mistakes" | "mixed";
  /** Eleven kan pausa och fortsätta senare (förhandsfunktion "fortsatt"). */
  canPause?: boolean;
  /** Ett pausat pass som återupptas: passets id och svaren som redan getts. */
  resume?: { attemptId: string; answered: AnsweredRecord[] };
  /** Var passet startades (mätning): testsida, testkort eller rekommendation. */
  source?: "testsida" | "testkort" | "rekommendation";
  /** Tydligt avslut med insats, resultat och nästa steg (steg 1). */
  showSummary?: boolean;
  /** Uppläsning: läs upp varje ny fråga automatiskt, och i vilken takt. */
  speech?: { autoRead: boolean; rate: SpeechRate };
}) {
  const answeredIds = new Set(resume?.answered.map((a) => a.id) ?? []);
  const firstOpen = resume ? questions.findIndex((q) => !answeredIds.has(q.id)) : 0;
  const [attemptId, setAttemptId] = useState<string | null>(resume?.attemptId ?? null);
  const [loading, setLoading] = useState(!resume);
  const [index, setIndex] = useState(firstOpen === -1 ? questions.length - 1 : firstOpen);
  const [selected, setSelected] = useState("");
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [startedAt, setStartedAt] = useState(Date.now());
  const [finished, setFinished] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [answered, setAnswered] = useState<AnsweredRecord[]>(resume?.answered ?? []);
  const [pausing, setPausing] = useState(false);
  const [summary, setSummary] = useState<RoundSummary | null>(null);
  const [summaryFailed, setSummaryFailed] = useState(false);
  const backHref = studySetId ? `/elev/plugga/${studySetId}` : "/elev";
  const router = useRouter();

  // Ref istället för bara state för den l\u00f6pande po\u00e4ngen: i "efter test"-
  // l\u00e4get sker r\u00e4ttning och avancering i samma klick, och d\u00e5 hinner React
  // inte alltid f\u00e4rdigst\u00e4lla en state-uppdatering innan v\u00e4rdet l\u00e4ses igen.
  const correctCountRef = useRef(resume?.answered.filter((a) => a.correct).length ?? 0);

  const current = questions[index];
  const showImmediateFeedback = feedbackTiming === "immediate";
  const isLastQuestion = index + 1 >= questions.length;

  // Uppläsning (kravspec Uppläsning, steg 1). Knappen döljs helt där
  // webbläsaren saknar talstöd.
  const autoRead = speech?.autoRead ?? false;
  const { isSupported: canSpeak, isSpeaking, unlocked, speak, stop } = useSpeech(
    RATE_VALUE[speech?.rate ?? "normal"],
  );
  const spokenOptions = (q: QuizQuestion) =>
    q.question_type === "multiple_choice"
      ? q.answer_options ?? []
      : q.question_type === "true_false"
        ? ["Sant", "Falskt"]
        : null;
  const readCurrent = () => speak(questionSpeechParts(current.question, spokenOptions(current)));
  const toggleReading = () => (isSpeaking ? stop() : readCurrent());

  // Läs upp automatiskt: varje ny fråga läses när den visas. På iPhone
  // krävs ett första tryck (knappen "Starta uppläsningen" nedan).
  useEffect(() => {
    if (!autoRead || !canSpeak || loading || finished || !current) return;
    readCurrent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRead, canSpeak, loading, finished, index]);

  useEffect(() => {
    if (finished) stop();
  }, [finished, stop]);

  // Skärmen hålls vaken under ett pass med automatisk uppläsning.
  useWakeLock(autoRead && canSpeak && !loading && !finished);

  useEffect(() => {
    if (resume) {
      // Alla frågor besvarade men passet aldrig avslutat: visa resultatet direkt.
      if (firstOpen === -1) {
        void finishAttemptAction(resume.attemptId).finally(() => setFinished(true));
      } else {
        void resumeAttemptAction(resume.attemptId).catch(() => {});
      }
      return;
    }
    startAttemptAction({
      studySetId,
      questionIds: questions.map((q) => q.id),
      mode,
      source,
    })
      .then(setAttemptId)
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setStartedAt(Date.now());
  }, [index]);

  // Tydligt avslut: hämtas från de sparade svaren när passet är klart.
  useEffect(() => {
    if (!finished || !showSummary || !attemptId) return;
    getRoundSummaryAction(attemptId)
      .then((s) => (s ? setSummary(s) : setSummaryFailed(true)))
      .catch(() => setSummaryFailed(true));
  }, [finished, showSummary, attemptId]);

  async function recordAnswer(): Promise<Feedback | null> {
    if (!attemptId || !selected) return null;

    const result = await submitAnswerAction({
      attemptId,
      questionId: current.id,
      selectedAnswer: selected,
      responseTimeMs: Date.now() - startedAt,
    });

    if (result.correct) correctCountRef.current += 1;
    setAnswered((a) => [...a, { ...current, ...result, selectedAnswer: selected }]);
    return result;
  }

  async function advance() {
    if (isLastQuestion) {
      if (attemptId) await finishAttemptAction(attemptId, correctCountRef.current);
      setFinished(true);
      return;
    }
    setIndex((i) => i + 1);
    setSelected("");
    setFeedback(null);
  }

  async function handlePrimaryAction() {
    if (!selected || submitting) return;
    stop();
    setSubmitting(true);
    try {
      if (showImmediateFeedback) {
        if (!feedback) {
          const result = await recordAnswer();
          setFeedback(result);
        } else {
          await advance();
        }
      } else {
        await recordAnswer();
        await advance();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePause() {
    if (pausing) return;
    setPausing(true);
    try {
      if (attemptId) await pauseAttemptAction(attemptId);
    } catch {
      // Svaren är redan sparade — passet går att hitta ändå.
    }
    router.push("/elev");
  }

  function handleCancel() {
    const hasProgress = answered.length > 0 || selected;
    if (
      hasProgress &&
      !window.confirm("Vill du avbryta? Det du redan svarat sparas inte.")
    ) {
      return;
    }
    // Passet markeras som avbrutet (för mätningen) — svaren som redan getts finns kvar.
    if (attemptId) void abandonAttemptAction(attemptId).catch(() => {});
    router.push(backHref);
  }

  if (loading) {
    return <p className="text-center text-navy/50">Laddar...</p>;
  }

  if (finished) {
    const percent = Math.round((correctCountRef.current / questions.length) * 100);
    const tier = medalForPercent(percent);
    return (
      <div>
        <div className="text-center">
          {tier && <Medal tier={tier} />}
          <p className="mt-2 font-display text-5xl font-semibold text-navy">
            {correctCountRef.current} / {questions.length}
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-ocean">
            {percent}%
          </p>
          {!showSummary && (
            <p className="mt-4 text-navy/70">
              {percent >= 70
                ? "Bra koll! Repetera det du missade när du vill. 🎉"
                : "Bra jobbat — fortsätt träna det svåra."}
            </p>
          )}
        </div>

        {showSummary && (
          <section className="notebook-card mt-6 p-5" aria-live="polite">
            <h2 className="sr-only">Sammanfattning</h2>
            {summary ? (
              <ul className="space-y-3 text-navy">
                <li className="flex gap-3">
                  <span aria-hidden="true">💪</span>
                  <span>{summary.effort}</span>
                </li>
                <li className="flex gap-3">
                  <span aria-hidden="true">✅</span>
                  <span>{summary.result}</span>
                </li>
                <li className="flex gap-3">
                  <span aria-hidden="true">➡️</span>
                  <span>{summary.next}</span>
                </li>
              </ul>
            ) : summaryFailed ? (
              <p className="text-sm text-navy/70">Dina svar är sparade.</p>
            ) : (
              <p className="text-sm text-navy/50">Sammanfattar…</p>
            )}
          </section>
        )}

        {percent === 100 && canRequestRenewal && studySetId && (
          <div className="notebook-card mt-6 p-5 text-center">
            <p className="font-display text-lg font-semibold text-navy">Alla rätt! 🏆</p>
            <p className="mt-1 text-sm text-navy/70">
              Kan du testet utantill nu? Be om ett nytt test, så får frågorna och svaren nya
              formuleringar och en ny ordning.
            </p>
            <div className="mt-4 flex justify-center">
              <RenewalRequestButton studySetId={studySetId} />
            </div>
          </div>
        )}

        {!showImmediateFeedback && answered.length > 0 && (
          <div className="mt-8 space-y-3">
            <h2 className="font-display text-lg font-semibold text-navy">
              Genomgång
            </h2>
            {answered.map((a, i) => (
              <div
                key={i}
                className={
                  "notebook-card p-4" + (a.correct ? "" : " border-2 border-coral")
                }
              >
                <p className="text-sm font-medium text-navy">{a.question}</p>
                <p
                  className={
                    "mt-1 text-sm " +
                    (a.correct ? "text-ocean-dark" : "text-coral-dark")
                  }
                >
                  {a.correct ? "Rätt ✓" : `Fel — rätt svar: ${a.correctAnswer}`}
                </p>
                {a.explanation && (
                  <p className="mt-1 text-xs text-navy/50">{a.explanation}</p>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="mt-6 flex flex-col items-center gap-3">
          {showSummary ? (
            <>
              <Link href="/elev" className="btn-primary inline-flex">
                Klar för idag
              </Link>
              {studySetId && (
                <Link href={backHref} className="text-sm text-ocean underline">
                  Tillbaka till testet
                </Link>
              )}
            </>
          ) : (
            <Link href={backHref} className="btn-primary inline-flex">
              Klar
            </Link>
          )}
        </div>
      </div>
    );
  }

  const buttonLabel = showImmediateFeedback
    ? feedback
      ? isLastQuestion
        ? "Se resultat"
        : "Nästa fråga"
      : "Svara"
    : isLastQuestion
      ? "Se resultat"
      : "Nästa fråga";

  return (
    <div>
      <div className="flex items-center justify-between">
        {canPause ? (
          <button
            type="button"
            onClick={handlePause}
            disabled={pausing}
            className="link-back text-navy/60 disabled:opacity-50"
          >
            <Icon name="pausa" size={16} />
            {pausing ? "Pausar…" : "Pausa"}
          </button>
        ) : (
          <button
            type="button"
            onClick={handleCancel}
            className="link-back text-navy/60"
          >
            <Icon name="avbryt" size={16} />
            Avbryt
          </button>
        )}
        <p className="font-mono text-sm text-navy/50">
          {showSummary ? `Fråga ${index + 1} av ${questions.length}` : `${index + 1} / ${questions.length}`}
        </p>
        <span className="w-12" />
      </div>

      <div className="notebook-card mt-4 p-6">
        {current.image_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={current.image_url}
            alt=""
            className="mx-auto mb-4 max-h-64 w-auto rounded-xl border border-sand-deep bg-white object-contain"
          />
        )}
        {autoRead && canSpeak && !unlocked && (
          <button
            type="button"
            onClick={readCurrent}
            className="mb-4 flex w-full items-center justify-center gap-2 rounded-xl bg-ocean/10 px-4 py-3 text-sm font-medium text-ocean-dark"
          >
            <Icon name="lyssna" />
            Starta uppläsningen
          </button>
        )}
        <div className="flex items-start gap-3">
          <p className="flex-1 text-lg font-medium text-navy">{current.question}</p>
          {canSpeak && (
            <button
              type="button"
              onClick={toggleReading}
              aria-pressed={isSpeaking}
              aria-label={isSpeaking ? "Stoppa uppläsningen" : "Läs upp frågan"}
              title={isSpeaking ? "Stoppa uppläsningen" : "Läs upp frågan"}
              className={
                "flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 transition-colors " +
                (isSpeaking
                  ? "border-ocean bg-ocean text-white"
                  : "border-sand-deep bg-white text-ocean hover:border-ocean")
              }
            >
              <Icon name={isSpeaking ? "stoppa" : "lyssna"} />
            </button>
          )}
        </div>
        {autoRead && canSpeak && !unlocked && (
          <p className="mt-1 text-xs text-navy/50">Hörs inget? Stäng av ljudlöst läge på telefonen.</p>
        )}

        <div className="mt-6 space-y-2">
          {current.question_type === "multiple_choice" &&
            current.answer_options?.map((opt, i) => (
              <button
                key={opt}
                type="button"
                disabled={!!feedback}
                onClick={() => {
                  stop();
                  setSelected(opt);
                }}
                className={
                  "w-full rounded-xl border-2 px-4 py-3 text-left transition-colors " +
                  (feedback
                    ? opt === feedback.correctAnswer
                      ? "border-turquoise bg-seafoam"
                      : opt === selected
                        ? "border-coral bg-coral/10"
                        : "border-sand-deep opacity-60"
                    : opt === selected
                      ? "border-ocean bg-ocean/5"
                      : "border-sand-deep hover:border-ocean")
                }
              >
                <span className="mr-2 font-mono text-sm text-navy/40">{optionLetter(i)}</span>
                {opt}
              </button>
            ))}

          {current.question_type === "true_false" &&
            ["Sant", "Falskt"].map((opt, i) => (
              <button
                key={opt}
                type="button"
                disabled={!!feedback}
                onClick={() => {
                  stop();
                  setSelected(opt);
                }}
                className={
                  "w-full rounded-xl border-2 px-4 py-3 text-left transition-colors " +
                  (feedback
                    ? opt === feedback.correctAnswer
                      ? "border-turquoise bg-seafoam"
                      : opt === selected
                        ? "border-coral bg-coral/10"
                        : "border-sand-deep opacity-60"
                    : opt === selected
                      ? "border-ocean bg-ocean/5"
                      : "border-sand-deep hover:border-ocean")
                }
              >
                <span className="mr-2 font-mono text-sm text-navy/40">{optionLetter(i)}</span>
                {opt}
              </button>
            ))}

          {(current.question_type === "short_answer" ||
            current.question_type === "concept") && (
            <input
              type="text"
              value={selected}
              disabled={!!feedback}
              onChange={(e) => setSelected(e.target.value)}
              className="field-input"
              placeholder="Skriv ditt svar"
            />
          )}
        </div>

        {feedback && showImmediateFeedback && (
          <div
            className={
              "mt-4 rounded-xl p-3 text-sm " +
              (feedback.correct
                ? "bg-seafoam text-ocean-dark"
                : "bg-coral/10 text-coral-dark")
            }
          >
            <p className="font-semibold">
              {feedback.correct ? "Rätt ✓" : "Inte riktigt"}
            </p>
            {!feedback.correct && <p>Rätt svar: {feedback.correctAnswer}</p>}
            {feedback.explanation && (
              <p className="mt-1 text-navy/70">{feedback.explanation}</p>
            )}
          </div>
        )}

        <div className="mt-6">
          <button
            type="button"
            onClick={handlePrimaryAction}
            disabled={!selected || submitting}
            className="btn-primary w-full disabled:opacity-40"
          >
            {submitting ? "..." : buttonLabel}
            {!submitting && buttonLabel === "Nästa fråga" && <Icon name="nasta" />}
          </button>
        </div>
      </div>
    </div>
  );
}
