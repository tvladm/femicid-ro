import { ArrowUpRight } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { PillLink } from "@/components/ui/Pill";
import type { PublicCase } from "@/lib/data/public-case";
import { capitalize } from "@/lib/formatting/text";
import { COUNTRIES, getRegion } from "@/lib/geography/countries";
import { CaseDate, PublishedOn } from "./CaseDate";
import { ExternalLink } from "./ExternalLink";

/** The most recently documented incidents (whole dataset), already sorted newest first. */
export function RecentCases({ cases }: { cases: PublicCase[] }) {
  return (
    <section aria-labelledby="recente-titlu" className="pt-16 pb-16 sm:pt-20 sm:pb-20">
      <Container wide>
        <h2 id="recente-titlu" className="title-section pb-7">
          Cele mai recente cazuri
        </h2>
        {cases.length === 0 ? (
          <p className="border-t border-line pt-6 text-[1.0625rem] text-ink-2">Nu există încă niciun caz documentat.</p>
        ) : (
          <>
            <ol>
              {cases.map((item) => (
                <RecentCase key={item.id} item={item} />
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

/**
 * When and where on the left; on the right the original headline, with its
 * publication below (the owner's arrangement). Both open the source.
 */
function RecentCase({ item }: { item: PublicCase }) {
  const region = item.countyCode ? getRegion(item.countyCode).name : `${COUNTRIES[item.country].noun.one} neidentificat`;
  return (
    <li className="grid gap-x-10 gap-y-2 border-t border-line py-6 md:grid-cols-[minmax(13.5rem,21%)_minmax(0,1fr)]">
      <p className="text-[0.9375rem] leading-6 text-ink-2 md:pt-1">
        {item.referenceIsIncidentDate ? <CaseDate item={item} /> : <PublishedOn date={item.primarySource.publishedOn} startsLine />}
        <span aria-hidden className="md:hidden">
          {" · "}
        </span>
        <span className="text-muted md:block">{capitalize(item.locality ? `${item.locality}, ${region}` : region)}</span>
      </p>
      <ExternalLink href={item.primarySource.url} className="group w-fit min-w-0">
        <h3 className="font-display text-[1.25rem] leading-[1.4] text-pretty transition-colors duration-150 group-hover:text-accent md:text-[1.375rem]">
          {item.title}
        </h3>
        <p className="mt-2 text-[0.9375rem] leading-6 text-ink-2">
          {item.primarySource.publicationName}
          <ArrowUpRight
            aria-hidden
            strokeWidth={1.75}
            className="ml-1 inline-block size-[1.125rem] -translate-y-px text-accent opacity-70 group-hover:opacity-100"
          />
        </p>
      </ExternalLink>
    </li>
  );
}
