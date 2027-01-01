import { useEffect, useState } from "react";
import { gsap } from "gsap";

export function MotionToggle() {
  const [on, setOn] = useState(() => document.documentElement.classList.contains("motion"));

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("motion", on);
    try {
      localStorage.setItem("outpost-motion", on ? "on" : "off");
    } catch {
      /* storage unavailable */
    }
    if (on) gsap.globalTimeline.resume();
    else gsap.globalTimeline.pause();
  }, [on]);

  return (
    <button
      type="button"
      onClick={() => setOn((v) => !v)}
      aria-pressed={!on}
      className="fixed bottom-5 right-5 z-50 inline-flex h-10 items-center gap-2 rounded-full border border-line-strong bg-surface/80 px-4 text-[13px] text-soft backdrop-blur-md transition-colors hover:border-accent hover:text-text"
    >
      <span aria-hidden="true" className="relative inline-flex h-3 w-3 items-center justify-center">
        {on ? (
          <svg viewBox="0 0 12 12" className="h-3 w-3" fill="currentColor">
            <rect x="2" y="1.5" width="2.6" height="9" rx="0.8" />
            <rect x="7.4" y="1.5" width="2.6" height="9" rx="0.8" />
          </svg>
        ) : (
          <svg viewBox="0 0 12 12" className="h-3 w-3" fill="currentColor">
            <path d="M3 1.6v8.8l7.4-4.4z" />
          </svg>
        )}
      </span>
      {on ? "Pause motion" : "Play motion"}
    </button>
  );
}
