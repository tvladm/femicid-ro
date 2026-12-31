import Link from "next/link";
import { Container } from "@/components/ui/Container";
import type { PublicCase } from "@/lib/data/public-case";
import { CaseRow } from "./CaseRow";

interface RecentCasesProps {
  /** Already sorted newest first. */
  cases: PublicCase[];
}

/** The most recently documented incidents (whole dataset). */
export function RecentCases({ cases }: RecentCasesProps) {
  return (
    <section aria-labelledby="recente-titlu" className="mt-16 sm:mt-20">
      <Container>
        <div className="border-t-2 border-ink pt-4">
          <header className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1 pb-5">
            <h2 id="recente-titlu" className="font-display text-[1.75rem] leading-tight text-ink sm:text-[2rem]">
              Cele mai recente cazuri
            </h2>
            <p className="text-[0.9375rem] text-muted">Din toată arhiva, indiferent de anul ales pe hartă</p>
          </header>
          {cases.length === 0 ? (
            <p className="border-t border-line pt-5 text-ink-2">Nu există încă niciun caz documentat.</p>
          ) : (
            <ol>
              {cases.map((item) => (
                <CaseRow key={item.id} item={item} headingLevel="h3" />
              ))}
            </ol>
          )}
          <p className="border-t border-line pt-5 sm:pl-[12.5rem]">
            <Link href="/cazuri" className="link-underline text-[1rem] font-medium text-ink">
              Vezi toate cazurile
            </Link>
          </p>
        </div>
      </Container>
    </section>
  );
}
