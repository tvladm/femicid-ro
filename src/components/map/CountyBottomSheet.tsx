"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { CountyCasesPanel, type CountyCasesPanelProps } from "./CountyCasesPanel";

interface CountyBottomSheetProps extends Omit<CountyCasesPanelProps, "titleId" | "onClose"> {
  onClose: () => void;
}

const DISMISS_DISTANCE = 90;

/**
 * Mobile replacement for the anchored popover: an accessible dialog sliding
 * up from the bottom. Dismiss with the close button, Escape, a tap on the
 * dimmed area above, or by dragging the handle down. Respects safe areas.
 */
export function CountyBottomSheet({ onClose, ...panel }: CountyBottomSheetProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef<number | null>(null);
  const [dragOffset, setDragOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [entered, setEntered] = useState(false);
  const titleId = `county-sheet-title-${panel.county.code}`;

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | SVGElement | null;
    const frame = requestAnimationFrame(() => {
      setEntered(true);
      headingRef.current?.focus({ preventScroll: true });
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab") trapFocus(e, sheetRef.current);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKey);
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, [onClose]);

  // Move focus to the new heading when the county changes.
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [panel.county.code]);

  const onDragStart = (e: PointerEvent<HTMLDivElement>) => {
    dragStart.current = e.clientY;
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onDragMove = (e: PointerEvent<HTMLDivElement>) => {
    if (dragStart.current === null) return;
    setDragOffset(Math.max(0, e.clientY - dragStart.current));
  };
  const onDragEnd = () => {
    if (dragStart.current === null) return;
    dragStart.current = null;
    setDragging(false);
    if (dragOffset > DISMISS_DISTANCE) onClose();
    else setDragOffset(0);
  };

  return createPortal(
    <div className="fixed inset-0 z-50">
      <div
        className={`absolute inset-0 bg-ink/15 transition-opacity duration-200 ${entered ? "opacity-100" : "opacity-0"}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="absolute inset-x-0 bottom-0 flex max-h-[min(78svh,640px)] flex-col rounded-t-[10px] border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] shadow-[var(--shadow-sheet)] transition-transform duration-200 ease-out"
        style={{
          transform: entered ? `translateY(${dragOffset}px)` : "translateY(100%)",
          transitionDuration: dragging ? "0ms" : undefined,
        }}
      >
        <div
          className="flex h-6 shrink-0 cursor-grab touch-none items-center justify-center"
          onPointerDown={onDragStart}
          onPointerMove={onDragMove}
          onPointerUp={onDragEnd}
          onPointerCancel={onDragEnd}
          aria-hidden="true"
        >
          <span className="h-1 w-10 rounded-full bg-line-strong" />
        </div>
        <CountyCasesPanel ref={headingRef} titleId={titleId} onClose={onClose} {...panel} />
      </div>
    </div>,
    document.body,
  );
}

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"]), summary';

/** Keeps Tab / Shift+Tab focus inside the modal sheet. */
function trapFocus(e: KeyboardEvent, container: HTMLElement | null) {
  if (!container) return;
  const items = [...container.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => !el.closest("[hidden]"));
  if (items.length === 0) return;
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  if (e.shiftKey && (active === first || !container.contains(active))) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (active === last || !container.contains(active))) {
    e.preventDefault();
    first.focus();
  }
}
