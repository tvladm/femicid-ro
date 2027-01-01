import { ArrowRight } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { SiteLink } from "./SiteLink";

/** Quiet pink button (also used on <button> elements). */
export const QUIET_PILL =
  "inline-flex min-h-12 items-center justify-center gap-3 rounded-full bg-tint px-[1.4375rem] text-[1rem] whitespace-nowrap text-wine transition-colors duration-150 hover:bg-tint-strong";

/** Filled button: "Ai nevoie de ajutor?" in the header, and the one that sends a form. Its size is set where it is used. */
export const FILLED_PILL =
  "inline-flex items-center justify-center rounded-full bg-accent-dark whitespace-nowrap text-white transition-colors duration-150 hover:bg-accent-deep focus-visible:rounded-full";

/** Pink pill link with an arrow, e.g. "Vezi metodologia →". */
export function PillLink({ children, className = "", ...rest }: ComponentProps<typeof SiteLink> & { children: ReactNode }) {
  return (
    <SiteLink className={`group ${QUIET_PILL} ${className}`} {...rest}>
      {children}
      <ArrowRight aria-hidden strokeWidth={2} className="size-4 transition-transform duration-150 group-hover:translate-x-0.5" />
    </SiteLink>
  );
}
