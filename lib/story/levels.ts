/**
 * Bilplugg: stjärnor och nivåer. Rena funktioner utan databas, så att de
 * kan användas både på servern och i webbläsaren.
 */

/** Sex kapitel × 3 stjärnor + slutbossen × 2 stjärnor. */
export const STORY_MAX_STARS = 20;
export const CHAPTER_MAX_STARS = 3;
export const BOSS_MAX_STARS = 2;

export type StoryLevel = { min: number; max: number; title: string; levelUp: string };

export const STORY_LEVELS: StoryLevel[] = [
  { min: 0, max: 5, title: "Rekryt", levelUp: "Välkommen, rekryt! Uppdraget har börjat." },
  { min: 6, max: 10, title: "Spanare", levelUp: "Du är nu Spanare! Du ser saker andra missar." },
  { min: 11, max: 15, title: "Kodknäckare", levelUp: "Kodknäckare! Du har knäckt halva kriget." },
  { min: 16, max: 20, title: "Historiemästare", levelUp: "Historiemästare! Du är redo för provet." },
];

export function levelIndex(stars: number): number {
  for (let i = STORY_LEVELS.length - 1; i >= 0; i--) if (stars >= STORY_LEVELS[i].min) return i;
  return 0;
}

export function levelFor(stars: number): StoryLevel {
  return STORY_LEVELS[levelIndex(stars)];
}

/** "X stjärnor till nästa nivå", eller vad som återstår till full pott. */
export function nextLevelText(stars: number): string {
  const i = levelIndex(stars);
  const next = STORY_LEVELS[i + 1];
  if (next) {
    const left = next.min - stars;
    return `${left} ${left === 1 ? "stjärna" : "stjärnor"} till nästa nivå`;
  }
  const left = STORY_MAX_STARS - stars;
  if (left <= 0) return "Alla stjärnor! Full pott.";
  return `${left} ${left === 1 ? "stjärna" : "stjärnor"} till full pott`;
}

/** Den nya nivån om stjärnorna räckte till en ny, annars null. */
export function levelUp(before: number, after: number): StoryLevel | null {
  return levelIndex(after) > levelIndex(before) ? levelFor(after) : null;
}

export type ProgressFlags = {
  listened_done: boolean;
  rhyme_ok: boolean;
  best_quiz_correct: number;
  order_ok: boolean;
  chain_ok: boolean;
};

export const EMPTY_PROGRESS: ProgressFlags = {
  listened_done: false,
  rhyme_ok: false,
  best_quiz_correct: 0,
  order_ok: false,
  chain_ok: false,
};

/**
 * Kapitel: lyssnat klart (eller läst texten), ramsfrågan rätt och minst
 * två av tre snabbfrågor rätt. Slutbossen: ordningen och orsakskedjan.
 */
export function starsFor(kind: "chapter" | "boss", p: ProgressFlags | null | undefined): number {
  if (!p) return 0;
  if (kind === "boss") return Number(p.order_ok) + Number(p.chain_ok);
  return Number(p.listened_done) + Number(p.rhyme_ok) + Number(p.best_quiz_correct >= 2);
}

/** Föremålens ikoner på tidslinjen och i Hållhaken. */
const HOOK_ICONS: Record<string, string> = {
  matlada: "🥡",
  knapp: "🔵",
  radio: "📻",
  brev: "✉️",
  bat: "⛵",
  "tva-knappar": "🔵🔵",
  boss: "🏆",
};

export function hookIcon(key: string | null | undefined): string {
  return (key && HOOK_ICONS[key]) || "⭐";
}
