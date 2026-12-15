/**
 * Hjälp för uppläsning: gör om frågetext till något talmotorn läser
 * naturligt och delar upp texten i meningar (Chrome på Android kan
 * tystna mitt i långa uppläsningar).
 */

export type SpeechRate = "calm" | "normal" | "fast";

/** Lugn, Normal, Snabb (kravspec 3.3). */
export const RATE_VALUE: Record<SpeechRate, number> = { calm: 0.85, normal: 1, fast: 1.15 };

export function toSpeechRate(value: unknown): SpeechRate {
  return value === "calm" || value === "fast" ? value : "normal";
}

/** En del i en uppläsning: en mening eller en kort paus i millisekunder. */
export type SpeechPart = string | { pause: number };

const SUBSCRIPT = /[₀₁₂₃₄₅₆₇₈₉]/g;

export function toSpeechText(text: string): string {
  return text
    .replace(/●+/g, " ")
    .replace(/_{2,}/g, " lucka ")
    .replace(/□|\[\s*\]/g, " ruta ")
    .replace(/×/g, " gånger ")
    .replace(/ · /g, " gånger ")
    .replace(/÷/g, " delat med ")
    .replace(/ – /g, ", ")
    .replace(/−/g, " minus ")
    .replace(/→/g, ", ")
    .replace(/≈/g, " ungefär ")
    .replace(/=/g, " är lika med ")
    .replace(/\+/g, " plus ")
    .replace(/°C/g, " grader Celsius")
    .replace(SUBSCRIPT, (d) => String(d.charCodeAt(0) - 0x2080))
    .replace(/\s+/g, " ")
    .replace(/\s+([.,!?:])/g, "$1")
    .replace(/:\./g, ".")
    .trim();
}

export function splitSentences(text: string): string[] {
  const clean = toSpeechText(text);
  // Utan lookbehind, så att äldre Safari klarar det.
  const parts = clean.match(/[^.!?]+[.!?]*/g) ?? [clean];
  return parts.map((p) => p.trim()).filter(Boolean);
}

const LETTERS = "ABCDEFGH";

export function optionLetter(i: number): string {
  return LETTERS[i] ?? String(i + 1);
}

/** Frågan, en kort paus och sedan svarsalternativen: "A: …, B: …". */
export function questionSpeechParts(question: string, options: string[] | null): SpeechPart[] {
  const parts: SpeechPart[] = splitSentences(question);
  if (options?.length) {
    parts.push({ pause: 500 });
    options.forEach((opt, i) => parts.push(`${optionLetter(i)}: ${toSpeechText(opt)}.`));
  }
  return parts;
}
