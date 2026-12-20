"use client";

import { useRef } from "react";
import {
  FloatingFocusManager,
  FloatingPortal,
  autoUpdate,
  flip,
  offset,
  shift,
  size,
  useDismiss,
  useFloating,
  useInteractions,
  useRole,
} from "@floating-ui/react";
import { CountyCasesPanel, type CountyCasesPanelProps } from "./CountyCasesPanel";

interface CountyPopoverProps extends Omit<CountyCasesPanelProps, "titleId" | "onClose"> {
  anchor: Element;
  onClose: () => void;
}

const VIEWPORT_PADDING = 12;

/**
 * Floating information window anchored beside the selected county.
 * Placement prefers right/left of the county, flips and shifts to stay in
 * the viewport, and constrains its height to the available space. Rendered
 * in a portal so the SVG never clips it. Non-modal: the map stays usable.
 */
export function CountyPopover({ anchor, onClose, ...panel }: CountyPopoverProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const titleId = `county-popover-title-${panel.county.code}`;

  const { refs, floatingStyles, context } = useFloating({
    open: true,
    onOpenChange: (open) => {
      if (!open) onClose();
    },
    elements: { reference: anchor },
    placement: "right",
    strategy: "fixed",
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(14),
      flip({ fallbackPlacements: ["left", "bottom", "top"], padding: VIEWPORT_PADDING, crossAxis: false }),
      shift({ padding: VIEWPORT_PADDING }),
      size({
        padding: VIEWPORT_PADDING,
        apply({ availableHeight, availableWidth, elements }) {
          elements.floating.style.maxHeight = `${Math.max(220, Math.min(availableHeight, 480))}px`;
          elements.floating.style.maxWidth = `${Math.max(280, availableWidth)}px`;
        },
      }),
    ],
  });

  const dismiss = useDismiss(context, {
    // Clicks on counties are handled by the map (they switch or toggle the
    // selection), so they must not also count as an outside press.
    outsidePress: (event) => !(event.target instanceof Element && event.target.closest("[data-county]")),
  });
  const role = useRole(context, { role: "dialog" });
  const { getFloatingProps } = useInteractions([dismiss, role]);

  return (
    <FloatingPortal>
      <FloatingFocusManager context={context} modal={false} initialFocus={headingRef} returnFocus={false} closeOnFocusOut={false}>
        <div
          // `setFloating` is a stable callback ref, not a ref value read during render.
          // eslint-disable-next-line react-hooks/refs
          ref={refs.setFloating}
          style={floatingStyles}
          aria-labelledby={titleId}
          className="z-40 flex w-[380px] flex-col overflow-hidden rounded-md border border-line bg-surface shadow-[var(--shadow-float)] lg:w-[400px]"
          {...getFloatingProps()}
        >
          <CountyCasesPanel ref={headingRef} titleId={titleId} onClose={onClose} {...panel} />
        </div>
      </FloatingFocusManager>
    </FloatingPortal>
  );
}
