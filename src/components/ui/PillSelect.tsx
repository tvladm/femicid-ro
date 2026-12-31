import { ChevronDown } from "lucide-react";
import type { ComponentPropsWithoutRef } from "react";

interface PillSelectProps extends ComponentPropsWithoutRef<"select"> {
  /** Text shown for the current value. */
  text: string;
  /** "outline": a full-width field. "plain": just the text and an arrow. */
  look?: "outline" | "plain";
}

/**
 * Native select (best on phones and for assistive technology) drawn as a
 * pill. The visible text is separate, so a plain select is exactly as wide as
 * its current value. Name it with `aria-label` or a <label htmlFor>.
 */
export function PillSelect({ text, look = "outline", className = "", children, ...select }: PillSelectProps) {
  return (
    <span
      className={`relative inline-flex items-center text-wine transition-colors duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-3 has-[:focus-visible]:outline-accent ${
        look === "outline"
          ? "h-[3.125rem] w-full justify-between gap-3 rounded-full border border-line-strong bg-surface pr-6 pl-6 hover:border-accent/60"
          : "h-11 gap-3 rounded-sm hover:text-accent"
      } ${className}`}
    >
      <span aria-hidden className="truncate text-[1rem]">
        {text}
      </span>
      <ChevronDown aria-hidden strokeWidth={2.25} className="size-3.5 shrink-0" />
      <select className="absolute inset-0 size-full cursor-pointer appearance-none rounded-full text-[1rem] opacity-0" {...select}>
        {children}
      </select>
    </span>
  );
}
