"use client";

import { LogOut } from "lucide-react";

/** Neutral destination for the quick-exit button. */
const NEUTRAL_URL = "https://www.google.com/search?q=vremea";

/**
 * Leaves the page immediately. `location.replace` avoids adding this page to
 * the back-button stack, but it does NOT erase browser history (explained on
 * the page).
 */
export function QuickExit() {
  return (
    <button
      type="button"
      onClick={() => window.location.replace(NEUTRAL_URL)}
      className="fixed right-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-30 inline-flex min-h-11 items-center gap-2 rounded-sm bg-ink px-4 text-[0.9375rem] font-medium text-white shadow-[var(--shadow-float)] transition-colors hover:bg-[#333] sm:right-6 sm:bottom-6"
    >
      <LogOut size={17} strokeWidth={1.75} aria-hidden />
      Ieșire rapidă
    </button>
  );
}
