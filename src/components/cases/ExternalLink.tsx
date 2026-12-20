import type { ReactNode } from "react";

interface ExternalLinkProps {
  href: string;
  className?: string;
  children: ReactNode;
}

/**
 * Opens an original source in a new tab without exposing `window.opener`
 * or sending the referrer. Announces the new-tab behaviour to screen readers.
 */
export function ExternalLink({ href, className, children }: ExternalLinkProps) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
      <span className="sr-only"> (se deschide într-o filă nouă)</span>
    </a>
  );
}
