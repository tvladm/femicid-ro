import Link from "next/link";

interface WordmarkProps {
  className?: string;
  /** Rendered as a link to the homepage (default) or as plain text. */
  asLink?: boolean;
}

/**
 * Typographic wordmark: "femicid" in charcoal, ".ro" in burgundy.
 * Set in the editorial serif with tight tracking; no accompanying icon.
 */
export function Wordmark({ className = "", asLink = true }: WordmarkProps) {
  const mark = (
    <span className={`font-serif text-[1.625rem] leading-none font-semibold tracking-[-0.035em] ${className}`}>
      <span className="text-ink">femicid</span>
      <span className="text-burgundy">.ro</span>
    </span>
  );
  if (!asLink) return mark;
  return (
    <Link href="/" aria-label="femicid.ro — pagina principală" className="inline-flex items-center rounded-xs">
      {mark}
    </Link>
  );
}
