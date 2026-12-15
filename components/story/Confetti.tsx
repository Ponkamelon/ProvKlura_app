"use client";

import { useEffect, useState } from "react";

const COLORS = ["#F26B5B", "#2BB3A6", "#1F6FA8", "#F5B83D", "#7FD1C7"];

/** Konfetti i högst två sekunder. Visas aldrig i lugn profil. */
export function Confetti({ show }: { show: boolean }) {
  const [visible, setVisible] = useState(show);
  useEffect(() => {
    if (!show) return;
    setVisible(true);
    const t = setTimeout(() => setVisible(false), 2000);
    return () => clearTimeout(t);
  }, [show]);
  if (!visible) return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
      {Array.from({ length: 40 }, (_, i) => (
        <span
          key={i}
          className="story-confetti absolute top-0 block h-2.5 w-1.5 rounded-sm"
          style={{
            left: `${(i * 37) % 100}%`,
            backgroundColor: COLORS[i % COLORS.length],
            animationDelay: `${(i % 8) * 0.06}s`,
            animationDuration: `${1.3 + (i % 5) * 0.12}s`,
          }}
        />
      ))}
    </div>
  );
}
