import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { Container } from "@/components/ui/Container";
import type { PublicCase } from "@/lib/data/public-case";
import { getCounty } from "@/lib/geography/counties";
import { CaseDate, PublishedOn } from "./CaseDate";
import { ExternalLink } from "./ExternalLink";

interface RecentCasesProps {
  /** Already sorted newest first. */
  cases: PublicCase[];
}

/** Editorial list of the most recently documented incidents (whole dataset). */
export function RecentCases({ cases }: RecentCasesProps) {
  return (
    <section aria-labelledby="recente-titlu" className="mt-20 sm:mt-24">
      <Container className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.2fr)] lg:gap-16">
        <header className="lg:pt-1">
          <h2 id="recente-titlu" className="font-serif text-[1.875rem] leading-tight font-normal tracking-[-0.015em] text-ink sm:text-[2.125rem]">
            Cele mai recente cazuri
          </h2>
          <p className="mt-3 max-w-xs text-[0.9375rem] leading-relaxed text-ink-2">
            Ultimele cazuri documentate în întreaga bază de date, indiferent de perioada selectată pe hartă, ordonate după data
            incidentului.
          </p>
        </header>

        <div>
          {cases.length === 0 ? (
            <p className="border-t border-line pt-5 text-ink-2">Nu există încă niciun caz documentat.</p>
          ) : (
            <ol className="border-t border-line">
              {cases.map((item) => (
                <li key={item.id} className="border-b border-line py-5 sm:py-6">
                  <p className="text-[0.8125rem] leading-snug text-muted">
                    <CaseDate item={item} />
                    <span aria-hidden> · </span>
                    {item.countyCode ? getCounty(item.countyCode).name : "Județ neidentificat"}
                  </p>
                  <h3 className="mt-1.5">
                    <ExternalLink
                      href={item.primarySource.url}
                      className="group font-serif text-[1.25rem] leading-snug font-normal text-ink transition-colors hover:text-burgundy sm:text-[1.375rem]"
                    >
                      {item.title}
                      <ArrowUpRight
                        size={17}
                        strokeWidth={1.75}
                        aria-hidden
                        className="ml-1.5 inline-block -translate-y-0.5 text-muted transition-colors group-hover:text-burgundy"
                      />
                    </ExternalLink>
                  </h3>
                  <p className="mt-2 text-[0.8125rem] text-ink-2">
                    {item.primarySource.publicationName}
                    {!item.referenceIsIncidentDate && (
                      <span className="text-muted">
                        <span aria-hidden> · </span>
                        <PublishedOn date={item.primarySource.publishedOn} />
                      </span>
                    )}
                  </p>
                </li>
              ))}
            </ol>
          )}
          <Link
            href="/cazuri"
            className="group mt-6 inline-flex items-center gap-1.5 text-[0.9375rem] font-medium text-burgundy hover:text-burgundy-dark"
          >
            Vezi toate cazurile
            <ArrowRight size={16} strokeWidth={1.75} aria-hidden className="transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
      </Container>
    </section>
  );
}
