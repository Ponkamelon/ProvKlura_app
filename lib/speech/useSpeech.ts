"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SpeechPart } from "@/lib/speech/text";

/**
 * Uppläsning med webbläsarens inbyggda talmotor (Web Speech API).
 * Gratis och utan nyckel. Används av quizvyn och senare av Mattegrunden
 * och Bilplugg. Aldrig två uppläsningar samtidigt: varje ny uppläsning
 * avbryter den förra.
 */

// Har en uppläsning startat på sidan? Safari på iPhone spelar inget
// ljud förrän användaren har tryckt en gång. Lever kvar mellan
// sidbyten i appen, så att det räcker med ett tryck per besök.
let unlockedOnce = false;

function pickSwedishVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang === "sv-SE") ??
    voices.find((v) => v.lang?.toLowerCase().replace("_", "-").startsWith("sv")) ??
    null
  );
}

export type SpeakOptions = {
  /** Anropas när en textdel börjar läsas, med dess plats i listan. */
  onPart?: (index: number) => void;
  /** Anropas när hela uppläsningen är klar (inte när den avbryts). */
  onDone?: () => void;
};

export function useSpeech(rate = 1) {
  const [isSupported, setSupported] = useState(false);
  const [isSpeaking, setSpeaking] = useState(false);
  const [unlocked, setUnlocked] = useState(unlockedOnce);
  const voiceRef = useRef<SpeechSynthesisVoice | null>(null);
  const generation = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rateRef = useRef(rate);
  rateRef.current = rate;

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    setSupported(true);
    // Rösterna laddas asynkront.
    const loadVoice = () => {
      voiceRef.current = pickSwedishVoice();
    };
    loadVoice();
    window.speechSynthesis.addEventListener?.("voiceschanged", loadVoice);
    return () => window.speechSynthesis.removeEventListener?.("voiceschanged", loadVoice);
  }, []);

  const stop = useCallback(() => {
    generation.current += 1;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    setSpeaking(false);
  }, []);

  const speak = useCallback(
    (input: string | SpeechPart[], options?: SpeakOptions) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      const parts = typeof input === "string" ? [input] : input;
      const synth = window.speechSynthesis;
      generation.current += 1;
      const gen = generation.current;
      if (timer.current) clearTimeout(timer.current);
      synth.cancel();
      if (!parts.length) return;
      setSpeaking(true);

      const next = (i: number) => {
        if (gen !== generation.current) return;
        if (i >= parts.length) {
          setSpeaking(false);
          options?.onDone?.();
          return;
        }
        const part = parts[i];
        if (typeof part !== "string") {
          timer.current = setTimeout(() => next(i + 1), part.pause);
          return;
        }
        const utterance = new SpeechSynthesisUtterance(part);
        utterance.lang = "sv-SE";
        if (!voiceRef.current) voiceRef.current = pickSwedishVoice();
        if (voiceRef.current) utterance.voice = voiceRef.current;
        utterance.rate = rateRef.current;
        utterance.onstart = () => {
          unlockedOnce = true;
          setUnlocked(true);
        };
        utterance.onend = () => next(i + 1);
        options?.onPart?.(i);
        utterance.onerror = (e) => {
          if (gen !== generation.current) return;
          // Blockerat (inget tryck än på iPhone) eller annat fel: avsluta tyst.
          if (e.error === "not-allowed") {
            setSpeaking(false);
            return;
          }
          if (e.error === "interrupted" || e.error === "canceled") return;
          next(i + 1);
        };
        synth.speak(utterance);
      };
      next(0);
    },
    [],
  );

  // Tystna när komponenten försvinner eller sidan lämnas.
  useEffect(() => {
    const onHide = () => stop();
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      stop();
    };
  }, [stop]);

  return { isSupported, isSpeaking, unlocked, speak, stop };
}
