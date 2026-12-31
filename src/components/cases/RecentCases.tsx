import { Container } from "@/components/ui/Container";
import { PillLink } from "@/components/ui/Pill";
import type { PublicCase } from "@/lib/data/public-case";
import { formatRomanianDate } from "@/lib/formatting/dates";
import { CaseRow } from "./CaseRow";

interface RecentCasesProps {
  /** Already sorted newest first. */
  cases: PublicCase[];
  lastUpdated: string | null;
}

/** The most recently documented incidents (whole dataset). */
export function RecentCases({ cases, lastUpdated }: RecentCasesProps) {
  return (
    <section aria-labelledby="recente-titlu" className="pt-16 pb-16 sm:pt-20 sm:pb-20">
      <Container wide>
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-1 pb-7">
          <h2 id="recente-titlu" className="title-section">
            Cele mai recente cazuri
          </h2>
          {lastUpdated && (
            <p className="text-[0.9375rem] leading-7 text-muted">
              Actualizat la <time dateTime={lastUpdated}>{formatRomanianDate(lastUpdated)}</time>
            </p>
          )}
        </div>
        {cases.length === 0 ? (
          <p className="border-t border-line pt-6 text-[1.0625rem] text-ink-2">Nu există încă niciun caz documentat.</p>
        ) : (
          <>
            <ol>
              {cases.map((item) => (
                <CaseRow key={item.id} item={item} headingLevel="h3" />
              ))}
            </ol>
            <p className="border-t border-line pt-8">
              <PillLink href="/cazuri">Vezi toate cazurile</PillLink>
            </p>
          </>
        )}
      </Container>
    </section>
  );
}
