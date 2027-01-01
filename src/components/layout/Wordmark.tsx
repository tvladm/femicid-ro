import { SiteLink } from "@/components/ui/SiteLink";

interface WordmarkProps {
  className?: string;
  /** Rendered as a link to the homepage (default) or as plain text. */
  asLink?: boolean;
}

/** Typographic wordmark in bold Lora: "femicid" in ink, ".ro" in crimson. No icon. */
export function Wordmark({ className = "text-[1.46875rem] md:text-[1.875rem]", asLink = true }: WordmarkProps) {
  const mark = (
    <span className={`font-serif leading-none font-bold tracking-[-0.05em] whitespace-nowrap ${className}`}>
      <span className="text-ink">femicid</span>
      <span className="text-accent">.ro</span>
    </span>
  );
  if (!asLink) return mark;
  return (
    <SiteLink href="/" aria-label="femicid.ro — pagina principală" className="inline-flex items-center">
      {mark}
    </SiteLink>
  );
}
