import { useEffect } from "react";

// One live region for the whole app (WCAG 4.1.3). Screen readers only read changes in a region
// that was already on the page, so messages go here instead of a role="status" that appears with
// its text. The region is cleared first, so the same message twice is read twice.

let region: HTMLElement | null = null;
let pending: ReturnType<typeof setTimeout> | undefined;

export function Announcer() {
  return (
    <div
      id="announcer"
      className="sr-only"
      role="status"
      aria-live="polite"
      aria-atomic="true"
      ref={(el) => {
        region = el;
      }}
    />
  );
}

export function announce(text: string) {
  if (!region) return;
  clearTimeout(pending);
  region.textContent = "";
  pending = setTimeout(() => {
    if (region) region.textContent = text;
  }, 100);
}

/** Announce `text` whenever it changes (nothing for null or ""). */
export function useAnnounce(text: string | null | undefined) {
  useEffect(() => {
    if (text) announce(text);
  }, [text]);
}
