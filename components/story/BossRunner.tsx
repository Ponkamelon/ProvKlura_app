"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { StoryMeter } from "@/components/story/StoryMeter";
import { StarRow } from "@/components/story/StoryTimeline";
import { Confetti } from "@/components/story/Confetti";
import { useSpeech } from "@/lib/speech/useSpeech";
import { RATE_VALUE, toSpeechText, type SpeechRate } from "@/lib/speech/text";
import { hookIcon, levelUp, type StoryLevel } from "@/lib/story/levels";
import { checkBossChainAction, checkBossOrderAction } from "@/app/actions/story";

export type BossItem = { id: string; label: string; icon: string | null };
export type RevealRow = { chapter: number; label: string; year: string; meaning: string };

type Totals = { totalBefore: number; totalAfter: number };

/** Flyttar ett element i en lista. */
function move<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/**
 * Utmaning 1: sex föremål i rätt ordning. Raden dras med fingret eller
 * musen och byter plats när den passerar en annan rad. Pilknapparna är
 * ett alternativ för den som inte vill dra.
 */
function OrderChallenge({
  bossId,
  items,
  solved,
  reveal,
  onSolved,
}: {
  bossId: string;
  items: BossItem[];
  solved: boolean;
  reveal: RevealRow[] | null;
  onSolved: (totals: Totals | null, reveal: RevealRow[]) => void;
}) {
  const [order, setOrder] = useState(items);
  const [marks, setMarks] = useState<boolean[] | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const rowRefs = useRef(new Map<string, HTMLLIElement>());
  const orderRef = useRef(order);
  orderRef.current = order;

  const reorder = (next: BossItem[]) => {
    setOrder(next);
    setMarks(null);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLLIElement>, id: string) => {
    if (solved || (e.target as HTMLElement).closest("button")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragId(id);
    setMarks(null);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLLIElement>) => {
    if (!dragId) return;
    const list = orderRef.current;
    const i = list.findIndex((it) => it.id === dragId);
    const prev = list[i - 1] && rowRefs.current.get(list[i - 1].id)?.getBoundingClientRect();
    const next = list[i + 1] && rowRefs.current.get(list[i + 1].id)?.getBoundingClientRect();
    if (prev && e.clientY < prev.top + prev.height / 2) setOrder(move(list, i, i - 1));
    else if (next && e.clientY > next.top + next.height / 2) setOrder(move(list, i, i + 1));
  };

  const endDrag = () => setDragId(null);

  const check = async () => {
    setBusy(true);
    try {
      const r = await checkBossOrderAction({ bossId, order: order.map((o) => o.id) });
      setMarks(r.correctAt);
      if (r.allCorrect) onSolved(r.totals, r.reveal ?? []);
    } finally {
      setBusy(false);
    }
  };

  const wrong = marks ? marks.filter((m) => !m).length : 0;

  return (
    <section className="notebook-card p-5" aria-labelledby="utmaning-1">
      <p className="text-xs font-semibold uppercase tracking-wide text-coral">Utmaning 1</p>
      <h2 id="utmaning-1" className="font-display text-xl font-semibold text-navy">
        Lägg sakerna i rätt ordning
      </h2>
      {!solved && (
        <p className="mt-1 text-navy/70">Dra sakerna med fingret. Det som hände först ska ligga överst.</p>
      )}

      {solved && reveal ? (
        <ol className="mt-4 space-y-2">
          {reveal.map((r) => (
            <li key={r.chapter} className="flex items-center gap-3 rounded-2xl border-2 border-turquoise bg-seafoam px-3 py-3">
              <span className="text-2xl" aria-hidden>
                {hookIcon(items.find((it) => it.label === r.label)?.icon)}
              </span>
              <span className="flex-1">
                <span className="block font-medium text-navy">{r.label}</span>
                <span className="block text-sm text-navy/70">{r.meaning}</span>
              </span>
              <span className="font-mono font-semibold text-ocean">{r.year}</span>
            </li>
          ))}
        </ol>
      ) : (
        <ol className="mt-4 space-y-2" aria-label="Sakerna i din ordning">
          {order.map((it, i) => {
            const mark = marks?.[i];
            return (
              <li
                key={it.id}
                ref={(el) => {
                  if (el) rowRefs.current.set(it.id, el);
                  else rowRefs.current.delete(it.id);
                }}
                onPointerDown={(e) => onPointerDown(e, it.id)}
                onPointerMove={onPointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                style={{ touchAction: "none" }}
                className={
                  "flex select-none items-center gap-3 rounded-2xl border-2 px-3 py-3 transition-shadow " +
                  (dragId === it.id
                    ? "z-10 scale-[1.02] cursor-grabbing border-ocean bg-white shadow-lg"
                    : mark === true
                      ? "cursor-grab border-turquoise bg-seafoam"
                      : mark === false
                        ? "cursor-grab border-coral bg-coral/10"
                        : "cursor-grab border-sand-deep bg-white")
                }
              >
                <span className="w-5 text-center font-mono text-sm text-navy/50">{i + 1}</span>
                <span className="text-2xl" aria-hidden>
                  {hookIcon(it.icon)}
                </span>
                <span className="flex-1 font-medium text-navy">{it.label}</span>
                <span className="flex flex-col gap-1">
                  <button
                    type="button"
                    className="icon-btn h-9 w-9 text-sm"
                    aria-label={`Flytta upp ${it.label}`}
                    disabled={i === 0}
                    onClick={() => reorder(move(order, i, i - 1))}
                  >
                    ▲
                  </button>
                  <button
                    type="button"
                    className="icon-btn h-9 w-9 text-sm"
                    aria-label={`Flytta ner ${it.label}`}
                    disabled={i === order.length - 1}
                    onClick={() => reorder(move(order, i, i + 1))}
                  >
                    ▼
                  </button>
                </span>
              </li>
            );
          })}
        </ol>
      )}

      {marks && wrong > 0 && (
        <p className="mt-3 rounded-xl bg-coral/10 p-3 text-coral-dark" role="status">
          {6 - wrong} av 6 ligger rätt. Flytta de röda och försök igen.
        </p>
      )}
      {!solved && (
        <button type="button" className="btn-primary mt-5 w-full py-4 text-lg" onClick={check} disabled={busy}>
          Kolla ordningen
        </button>
      )}
    </section>
  );
}

/**
 * Utmaning 2: orsakskedjan. Händelserna dras (eller trycks) till rätt
 * meningsstart. Fel placeringar visas i rött.
 */
function ChainChallenge({
  bossId,
  starters,
  events,
  solved,
  solution,
  opinionStarter,
  onSolved,
}: {
  bossId: string;
  starters: string[];
  events: string[];
  solved: boolean;
  /** Rätt kedja, bara när utmaningen redan är klar. */
  solution: string[] | null;
  opinionStarter: string;
  onSolved: (totals: Totals | null) => void;
}) {
  const [slots, setSlots] = useState<(string | null)[]>(solution ?? starters.map(() => null));
  const [selected, setSelected] = useState<string | null>(null);
  const [marks, setMarks] = useState<boolean[] | null>(solution ? starters.map(() => true) : null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState<{ event: string; x: number; y: number; moved: boolean } | null>(null);
  const startPoint = useRef<{ x: number; y: number } | null>(null);
  const [opinion, setOpinion] = useState<string | null>(null);

  const pool = events.filter((e) => !slots.includes(e));

  const place = (event: string, slotIndex: number | null) => {
    setSlots((prev) => {
      const next = prev.map((s) => (s === event ? null : s));
      if (slotIndex !== null) next[slotIndex] = event;
      return next;
    });
    setSelected(null);
    setMarks(null);
  };

  const tapSlot = (i: number) => {
    if (solved) return;
    if (selected) place(selected, i);
    else if (slots[i]) place(slots[i]!, null);
  };

  const onChipDown = (e: React.PointerEvent<HTMLElement>, event: string) => {
    if (solved) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    startPoint.current = { x: e.clientX, y: e.clientY };
    setDrag({ event, x: e.clientX, y: e.clientY, moved: false });
  };

  const onChipMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!drag || !startPoint.current) return;
    const moved = drag.moved || Math.hypot(e.clientX - startPoint.current.x, e.clientY - startPoint.current.y) > 8;
    setDrag({ ...drag, x: e.clientX, y: e.clientY, moved });
  };

  const onChipUp = (e: React.PointerEvent<HTMLElement>, fromSlot: number | null) => {
    if (!drag) return;
    const event = drag.event;
    const wasDrag = drag.moved;
    setDrag(null);
    if (!wasDrag) {
      // Ett tryck: välj händelsen, eller lägg tillbaka den från en ruta.
      if (fromSlot !== null) tapSlot(fromSlot);
      else setSelected((cur) => (cur === event ? null : event));
      return;
    }
    const target = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-slot],[data-pool]") as HTMLElement | null;
    if (!target) return;
    if (target.dataset.slot !== undefined) place(event, Number(target.dataset.slot));
    else place(event, null);
  };

  const check = async () => {
    setBusy(true);
    try {
      const r = await checkBossChainAction({ bossId, events: slots.map((s) => s ?? "") });
      setMarks(r.correctAt);
      if (r.allCorrect) onSolved(r.totals);
    } finally {
      setBusy(false);
    }
  };

  const chipClass = (event: string) =>
    "block w-full select-none rounded-xl border-2 px-3 py-3 text-left text-base " +
    (selected === event ? "border-ocean bg-ocean/10" : "border-sand-deep bg-white") +
    (drag?.event === event && drag.moved ? " opacity-40" : "");

  const wrong = marks ? marks.filter((m) => !m).length : 0;

  return (
    <section className="notebook-card p-5" aria-labelledby="utmaning-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-coral">Utmaning 2</p>
      <h2 id="utmaning-2" className="font-display text-xl font-semibold text-navy">
        Bygg orsakskedjan
      </h2>
      {!solved && (
        <p className="mt-1 text-navy/70">Varför blev det krig? Dra varje händelse till rätt meningsstart, eller tryck på händelsen och sedan på rutan.</p>
      )}

      <ol className="mt-4 space-y-3">
        {starters.map((starter, i) => {
          const event = slots[i];
          const mark = marks?.[i];
          return (
            <li key={starter}>
              <p className="font-semibold text-navy">{starter}</p>
              <div
                data-slot={i}
                role="button"
                tabIndex={0}
                onClick={() => !event && tapSlot(i)}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && tapSlot(i)}
                aria-label={event ? `${starter} ${event}` : `${starter} tom ruta`}
                className={
                  "mt-1 min-h-[3.5rem] rounded-xl border-2 border-dashed p-1 transition-colors " +
                  (mark === true
                    ? "border-turquoise bg-seafoam"
                    : mark === false
                      ? "border-coral bg-coral/10"
                      : selected && !event
                        ? "border-ocean bg-ocean/5"
                        : "border-sand-deep bg-white/50")
                }
              >
                {event ? (
                  <span
                    style={{ touchAction: "none" }}
                    onPointerDown={(e) => onChipDown(e, event)}
                    onPointerMove={onChipMove}
                    onPointerUp={(e) => onChipUp(e, i)}
                    onPointerCancel={() => setDrag(null)}
                    className={chipClass(event) + " border-transparent bg-transparent"}
                  >
                    {event}
                  </span>
                ) : (
                  <span className="block px-3 py-3 text-sm text-navy/40">{selected ? "Tryck här för att lägga den" : "Dra hit"}</span>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {!solved && (
        <div data-pool className="mt-5 min-h-[3rem] space-y-2 rounded-2xl bg-sand/50 p-2">
          {pool.length === 0 ? (
            <p className="px-2 py-2 text-sm text-navy/50">Alla händelser är utlagda.</p>
          ) : (
            pool.map((event) => (
              <span
                key={event}
                style={{ touchAction: "none" }}
                onPointerDown={(e) => onChipDown(e, event)}
                onPointerMove={onChipMove}
                onPointerUp={(e) => onChipUp(e, null)}
                onPointerCancel={() => setDrag(null)}
                className={chipClass(event) + " cursor-grab"}
              >
                {event}
              </span>
            ))
          )}
        </div>
      )}

      {/* Händelsen följer fingret medan den dras. */}
      {drag?.moved && (
        <div
          aria-hidden
          className="pointer-events-none fixed z-50 max-w-xs -translate-x-1/2 -translate-y-1/2 rounded-xl border-2 border-ocean bg-white px-3 py-2 text-sm shadow-lg"
          style={{ left: drag.x, top: drag.y }}
        >
          {drag.event}
        </div>
      )}

      {marks && wrong > 0 && (
        <p className="mt-3 rounded-xl bg-coral/10 p-3 text-coral-dark" role="status">
          {4 - wrong} av 4 är rätt. Flytta de röda och försök igen.
        </p>
      )}
      {!solved && (
        <button
          type="button"
          className="btn-primary mt-5 w-full py-4 text-lg disabled:opacity-40"
          onClick={check}
          disabled={busy || slots.some((s) => !s)}
        >
          Kolla kedjan
        </button>
      )}

      {solved && (
        <div className="mt-6">
          <p className="font-semibold text-navy">{opinionStarter}</p>
          <p className="text-sm text-navy/60">Välj det du tycker. Här finns inget fel svar.</p>
          <div className="mt-2 space-y-2">
            {events.map((event) => (
              <button
                key={event}
                type="button"
                onClick={() => setOpinion(event)}
                className={
                  "w-full rounded-xl border-2 px-3 py-3 text-left " +
                  (opinion === event ? "border-ocean bg-ocean/10" : "border-sand-deep bg-white hover:border-ocean")
                }
              >
                {event}
              </button>
            ))}
          </div>
          {opinion && (
            <p className="mt-3 rounded-xl bg-seafoam p-3 text-ocean-dark" role="status">
              Bra tänkt! På provet ger det poäng att också förklara varför du tror så.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

export function BossRunner({
  storyId,
  bossId,
  items,
  starters,
  events,
  opinionStarter,
  orderOk,
  chainOk,
  reveal,
  solution,
  totalStars,
  speech,
  calm,
}: {
  storyId: string;
  bossId: string;
  items: BossItem[];
  starters: string[];
  events: string[];
  opinionStarter: string;
  orderOk: boolean;
  chainOk: boolean;
  reveal: RevealRow[] | null;
  solution: string[] | null;
  totalStars: number;
  speech: { autoRead: boolean; rate: SpeechRate };
  calm: boolean;
}) {
  const [orderSolved, setOrderSolved] = useState(orderOk);
  const [chainSolved, setChainSolved] = useState(chainOk);
  const [revealRows, setRevealRows] = useState(reveal);
  const [meter, setMeter] = useState<{ from?: number; stars: number }>({ stars: totalStars });
  const [newLevel, setNewLevel] = useState<StoryLevel | null>(null);
  const [celebrate, setCelebrate] = useState(0);
  const { isSupported: canSpeak, speak, stop } = useSpeech(RATE_VALUE[speech.rate]);

  const applyTotals = (totals: Totals | null) => {
    if (!totals) return;
    setMeter({ from: totals.totalBefore, stars: totals.totalAfter });
    const up = levelUp(totals.totalBefore, totals.totalAfter);
    if (up) {
      setNewLevel(up);
      setCelebrate((n) => n + 1);
    }
  };

  useEffect(() => {
    if (!celebrate || !newLevel || !canSpeak) return;
    const t = setTimeout(() => speak([toSpeechText(newLevel.levelUp)]), calm ? 600 : 2000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [celebrate]);

  const bossStars = Number(orderSolved) + Number(chainSolved);

  return (
    <div>
      <Link href={`/elev/berattelse/${storyId}`} className="link-back" onClick={() => stop()}>
        <Icon name="tillbaka" size={16} />
        Tidslinjen
      </Link>
      {!calm && <Confetti key={celebrate} show={celebrate > 0} />}

      <div className="mt-4 text-center">
        <p className="text-5xl" aria-hidden>
          {hookIcon("boss")}
        </p>
        <h1 className="mt-2 font-display text-2xl font-semibold text-navy">Slutbossen</h1>
        <p className="mt-1 text-navy/70">Två utmaningar, två stjärnor.</p>
        <p className="mt-2">
          <StarRow stars={bossStars} max={2} size="text-4xl" />
        </p>
      </div>

      <div className="notebook-card mt-4 p-4">
        <StoryMeter stars={meter.stars} from={meter.from} />
      </div>

      {newLevel && (
        <div
          className={"mt-4 rounded-2xl border-2 p-4 text-center " + (calm ? "border-sand-deep bg-white" : "story-pop border-sun bg-sun/15")}
          role="status"
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-navy/60">Ny nivå</p>
          <p className="font-display text-xl font-semibold text-navy">{newLevel.title}</p>
          <p className="text-navy/80">{newLevel.levelUp}</p>
        </div>
      )}

      <div className="mt-6 space-y-6">
        <OrderChallenge
          bossId={bossId}
          items={items}
          solved={orderSolved}
          reveal={revealRows}
          onSolved={(totals, rows) => {
            setOrderSolved(true);
            setRevealRows(rows);
            applyTotals(totals);
          }}
        />
        <ChainChallenge
          bossId={bossId}
          starters={starters}
          events={events}
          solved={chainSolved}
          solution={solution}
          opinionStarter={opinionStarter}
          onSolved={(totals) => {
            setChainSolved(true);
            applyTotals(totals);
          }}
        />
      </div>

      {orderSolved && chainSolved && (
        <div className="notebook-card mt-6 p-5 text-center">
          <p className="text-4xl" aria-hidden>
            🔵🔵
          </p>
          <p className="mt-2 font-display text-xl font-semibold text-navy">Du har klarat Den blå knappen!</p>
          <p className="mt-1 text-navy/70">Gör om ett kapitel om du vill samla fler stjärnor.</p>
          <Link href={`/elev/berattelse/${storyId}`} className="btn-primary mt-4 w-full">
            Till tidslinjen
          </Link>
        </div>
      )}
    </div>
  );
}
