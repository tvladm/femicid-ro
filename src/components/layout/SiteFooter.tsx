import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { SITE_DESCRIPTION } from "@/lib/config/site";
import { Wordmark } from "./Wordmark";
import { HELP_NAV, PRIMARY_NAV } from "./navigation";

const FOOTER_NAV = [
  ...PRIMARY_NAV,
  { href: "/despre#metodologie", label: "Metodologie" },
  { href: "/confidentialitate", label: "Confidențialitate" },
  HELP_NAV,
];

interface SiteFooterProps {
  demo: boolean;
}

/**
 * Restrained footer. Phase 1 lists only destinations that exist; reporting,
 * corrections, privacy and contact links are added when implemented.
 */
export function SiteFooter({ demo }: SiteFooterProps) {
  return (
    <footer className="mt-20 border-t-2 border-ink">
      <Container className="grid gap-10 py-12 md:grid-cols-[minmax(0,1fr)_auto] md:gap-16">
        <div className="max-w-sm">
          <Wordmark />
          <p className="mt-4 text-[0.9375rem] leading-relaxed text-ink-2">{SITE_DESCRIPTION}</p>
          <p className="mt-3 text-[0.8125rem] leading-relaxed text-muted">
            Limitele județelor: Natural Earth (domeniu public).
          </p>
          {demo && (
            <p className="mt-3 text-[0.8125rem] leading-relaxed text-muted">
              Versiune demonstrativă. Toate cazurile, titlurile și publicațiile afișate sunt fictive.
            </p>
          )}
        </div>
        <nav aria-label="Navigație în subsolul paginii">
          <ul className="grid grid-cols-2 gap-x-12 gap-y-2.5 text-[0.9375rem] sm:grid-cols-[auto_auto]">
            {FOOTER_NAV.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="text-ink-2 transition-colors hover:text-ink">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </Container>
    </footer>
  );
}
