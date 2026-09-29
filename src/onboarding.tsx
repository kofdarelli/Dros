import { useEffect, useLayoutEffect, useRef } from "react";
import { driver } from "driver.js";
import "driver.js/dist/driver.css";

// SECTION: Versioned, browser-local onboarding preferences
// Storage failures should never stop someone from studying.
export function readLocal<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) || "null") ?? fallback; } catch { return fallback; }
}
export function writeLocal(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Keep working in memory. */ }
}
export type GuideStatus = "new" | "active" | "paused" | "dismissed" | "completed";
export const guideKey = "dros:guide:v1";

// SECTION: Action-driven spotlight
// React owns progress; Driver only highlights. No next arrow can bypass a required action.
export function useSpotlight(enabled: boolean, target: string, title: string, description: string, onPause: () => void) {
  const pauseRef = useRef(onPause);
  pauseRef.current = onPause;
  useLayoutEffect(() => {
    if (!enabled) return;
    const instance = driver({
      animate: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      overlayColor: "#102f2c", overlayOpacity: 0.55, stageRadius: 16,
      stagePadding: 8, popoverClass: "dros-tour", allowKeyboardControl: false,
      showButtons: ["close"], overlayClickBehavior: () => {},
      onCloseClick: () => pauseRef.current(),
      onPopoverRender: (popover) => {
        popover.closeButton.style.display = "block";
        popover.closeButton.setAttribute("aria-label", "Pause walkthrough");
        popover.closeButton.title = "Pause walkthrough";
      },
    });
    if (document.querySelector(target)) instance.highlight({ element: target, popover: { title, description, showButtons: ["close"], side: "bottom", align: "start" } });
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") pauseRef.current(); };
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("keydown", escape); instance.destroy(); };
  }, [enabled, target, title, description]);
}

export function Welcome({ onChoose }: { onChoose: (status: GuideStatus) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="welcome-dialog" aria-labelledby="welcome-title" onCancel={(event) => { event.preventDefault(); onChoose("dismissed"); }}>
    <div className="welcome-body">
      <h2 id="welcome-title">Familiar with how Dros works?</h2>
      <p>Turn your learning material into a question bank, practice, and revisit what needs work.</p>
      <button autoFocus className="button primary full-width" onClick={() => onChoose("active")}>No, walk me through it <span aria-hidden="true">→</span></button>
      <button className="button secondary full-width" onClick={() => onChoose("dismissed")}>Yes, I’ll take it from here</button>
      <small>A hands-on guide. Pause anytime. Find it again in the sidebar.<br />Your study data stays on your device.</small>
    </div>
  </dialog>;
}
