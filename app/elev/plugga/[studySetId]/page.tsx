import Link from "next/link";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Medal, medalForPercent } from "@/components/Medal";
import { UpdatedBadge } from "@/components/UpdatedBadge";
import { getUpdatedStudySetIds } from "@/lib/quiz/variants";
import type { Tables } from "@/lib/database.types";
import { Icon } from "@/components/Icon";
import { RenewalRequestButton } from "@/components/RenewalRequestButton";

type StudySetWithChapter = Tables<"study_sets"> & {
  chapters: { title: string; subjects: { name: string } | null } | null;
};

export default async function QuizStartPage({
  params,
}: {
  params: { studySetId: string };
}) {
  const profile = await requireProfile("student");
  const supabase = createClient();

  const { data: rawStudySet } = await supabase
    .from("study_sets")
    .select("*, chapters(title, subjects(name))")
    .eq("id", params.studySetId)
    .maybeSingle();

  if (!rawStudySet) {
    return <p className="text-navy/70">Hittade inte pluggprojektet.</p>;
  }

  const studySet = rawStudySet as unknown as StudySetWithChapter;
  // Berättelser körs i sin egen vy, kapitel för kapitel.
  if ((rawStudySet as { set_type?: string }).set_type === "berattelse") redirect(`/elev/berattelse/${studySet.id}`);

  const { count: publishedCount } = await supabase
    .from("questions")
    .select("id", { count: "exact", head: true })
    .eq("study_set_id", params.studySetId)
    .eq("status", "published");

  const { data: progressRows } = await supabase
    .from("question_progress")
    .select("question_id")
    .eq("student_id", profile.id)
    .eq("mastery_level", "needs_practice");

  const total = publishedCount ?? 0;
  const lengthOptions = [
    { length: 5, label: "Snabbtest" },
    { length: 10, label: "Test" },
    { length: 20, label: "Längre test" },
  ].filter((o) => o.length <= Math.max(total, 5));

  const needsPracticeCount = progressRows?.length ?? 0;

  const { data: attempts } = await supabase
    .from("attempts")
    .select("score, total_questions, completed_at")
    .eq("student_id", profile.id)
    .eq("study_set_id", params.studySetId)
    .not("completed_at", "is", null);

  // Önskemål om att förnya testet (efter alla rätt). Efter en förnyelse eller
  // ett "Inte nu" krävs ett nytt försök med alla rätt innan eleven kan be igen.
  const { data: renewals } = await supabase
    .from("renewal_requests")
    .select("status, resolved_at")
    .eq("student_id", profile.id)
    .eq("study_set_id", params.studySetId);
  const renewalOpen = (renewals ?? []).some((r) => r.status === "open");
  const lastResolved = (renewals ?? [])
    .map((r) => r.resolved_at)
    .filter((d): d is string => !!d)
    .sort()
    .pop();
  const hasFreshFullScore = (attempts ?? []).some(
    (a) =>
      !!a.total_questions &&
      a.score === a.total_questions &&
      a.total_questions >= Math.min(5, publishedCount ?? 1) &&
      (!lastResolved || (a.completed_at ?? "") > lastResolved),
  );

  let bestPercent: number | null = null;
  for (const a of attempts ?? []) {
    if (!a.total_questions || a.score === null) continue;
    const percent = Math.round((a.score / a.total_questions) * 100);
    if (bestPercent === null || percent > bestPercent) bestPercent = percent;
  }
  const tier = bestPercent !== null ? medalForPercent(bestPercent) : null;

  const isUpdated = (await getUpdatedStudySetIds(supabase, profile.id, [params.studySetId])).has(
    params.studySetId,
  );

  if (!total) {
    return (
      <div>
        <h1 className="font-display text-2xl font-semibold text-navy">
          {studySet.title}
        </h1>
        <p className="mt-4 text-navy/70">
          Inga frågor är redo än. Kolla igen lite senare.
        </p>
        <Link href="/elev" className="link-back mt-4">
          <Icon name="tillbaka" size={16} />
          Tillbaka
        </Link>
      </div>
    );
  }

  return (
    <div>
      <Link href="/elev" className="link-back">
        <Icon name="tillbaka" size={16} />
        Tillbaka
      </Link>
      <p className="mt-3 text-xs text-navy/50">{studySet.chapters?.subjects?.name}</p>
      <div className="mt-1 flex items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-semibold text-navy">
          {studySet.title}
        </h1>
        {tier && (
          <div className="shrink-0 text-center">
            <Medal tier={tier} size={44} />
            <p className="mt-0.5 font-mono text-xs text-navy/50">{bestPercent}%</p>
          </div>
        )}
      </div>
      <p className="mt-2 text-sm text-navy/60">{total} frågor redo</p>

      {isUpdated && (
        <div className="mt-4 rounded-xl border border-sun bg-sun/15 p-4">
          <UpdatedBadge />
          <p className="mt-2 text-sm text-navy">
            Frågorna har fått nya formuleringar. Samma kunskap, nya ord — precis som det kan låta
            på ett riktigt prov.
          </p>
        </div>
      )}

      {(renewalOpen || hasFreshFullScore) && (
        <div className="notebook-card mt-4 p-4">
          {renewalOpen ? (
            <RenewalRequestButton studySetId={params.studySetId} alreadyRequested />
          ) : (
            <>
              <p className="text-sm text-navy">
                Du har haft alla rätt på det här testet! 🏆 Vill du ha nya formuleringar så det blir en
                ny utmaning?
              </p>
              <div className="mt-3">
                <RenewalRequestButton studySetId={params.studySetId} />
              </div>
            </>
          )}
        </div>
      )}

      <div className="mt-6 space-y-3">
        {lengthOptions.map((o) => (
          <Link
            key={o.length}
            href={`/elev/plugga/${params.studySetId}/quiz?length=${o.length}`}
            className="notebook-card flex items-center justify-between p-4"
          >
            <span className="font-medium text-navy">{o.label}</span>
            <span className="text-sm text-navy/50">{o.length} frågor</span>
          </Link>
        ))}

        {needsPracticeCount > 0 && (
          <Link
            href={`/elev/plugga/${params.studySetId}/quiz?mode=mistakes`}
            className="notebook-card flex items-center justify-between border-2 border-coral p-4"
          >
            <span className="inline-flex items-center gap-2 font-medium text-navy">
              <Icon name="trana-fel" className="text-coral-dark" />
              Träna mina fel
            </span>
            <span className="text-sm text-coral">{needsPracticeCount} frågor</span>
          </Link>
        )}
      </div>
    </div>
  );
}
