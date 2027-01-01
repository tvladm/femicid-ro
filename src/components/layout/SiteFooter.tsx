import { Container } from "@/components/ui/Container";
import { SiteLink } from "@/components/ui/SiteLink";
import { Wordmark } from "./Wordmark";
import { HELP_NAV } from "./navigation";

const FOOTER_NAV = [
  { href: "/metodologie#surse", label: "Surse și corecturi" },
  { href: "/confidentialitate", label: "Confidențialitate" },
  HELP_NAV,
];

/** One quiet line: the wordmark, what the site is, and the pages that are not in the main menu. */
export function SiteFooter({ demo }: { demo: boolean }) {
  return (
    <footer className="mt-24 sm:mt-28">
      <Container wide className="border-t border-line py-9 sm:py-10">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
            <Wordmark className="text-[1.375rem]" />
            <p className="text-[0.9375rem] text-ink-2">Proiect independent, bazat pe surse publice.</p>
          </div>
          <nav aria-label="Navigație în subsolul paginii">
            <ul className="flex flex-wrap gap-x-8 gap-y-3 text-[0.9375rem]">
              {FOOTER_NAV.map((item) => (
                <li key={item.href}>
                  <SiteLink href={item.href} className="text-ink-2 transition-colors duration-150 hover:text-accent">
                    {item.label}
                  </SiteLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        {demo && (
          <p className="mt-5 text-[0.875rem] text-muted">
            Versiune demonstrativă. Toate cazurile, titlurile și publicațiile afișate sunt fictive.
          </p>
        )}
      </Container>
    </footer>
  );
}
