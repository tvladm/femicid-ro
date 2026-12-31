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
      className="fixed right-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-30 inline-flex min-h-13 items-center gap-3 rounded-full bg-wine px-6 text-[1.0625rem] font-medium text-white shadow-[var(--shadow-float)] transition-colors duration-150 hover:bg-ink focus-visible:rounded-full sm:right-8 sm:bottom-8"
    >
      <LogOut aria-hidden strokeWidth={1.75} className="size-[1.125rem]" />
      Ieșire rapidă
    </button>
  );
}
