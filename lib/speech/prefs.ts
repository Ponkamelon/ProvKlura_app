import { toSpeechRate, type SpeechRate } from "@/lib/speech/text";

type Client = ReturnType<typeof import("@/lib/supabase/server").createClient>;

export type SpeechPrefs = { autoRead: boolean; rate: SpeechRate };

/** Elevens uppläsningsinställningar: Läs upp automatiskt och takt. */
export async function getSpeechPrefs(supabase: Client, studentId: string): Promise<SpeechPrefs> {
  const { data } = await supabase
    .from("student_preferences")
    .select("reading_aloud, reading_rate")
    .eq("student_id", studentId)
    .maybeSingle();
  return { autoRead: Boolean(data?.reading_aloud), rate: toSpeechRate(data?.reading_rate) };
}
