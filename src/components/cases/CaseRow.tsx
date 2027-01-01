import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import type { PublicCase } from "@/lib/data/public-case";
import { capitalize } from "@/lib/formatting/text";
import { COUNTRIES, getRegion } from "@/lib/geography/countries";
import { CaseDate, PublishedOn } from "./CaseDate";
import { ExternalLink } from "./ExternalLink";

/**
 * One case in a list: when and where on the left, the original headline in
 * the middle, the publication on the right. The headline opens the source.
 */
export function CaseRow({
  item,
  headingLevel: Heading,
  children,
}: {
  item: PublicCase;
  headingLevel: "h3" | "h4";
  /** Extra facts under the headline. */
  children?: ReactNode;
}) {
  return (
    <li className="grid gap-x-10 gap-y-2 border-t border-line py-6 md:grid-cols-[11.5rem_minmax(0,1fr)] lg:grid-cols-[11.5rem_minmax(0,1fr)_11rem]">
      <p className="text-[0.9375rem] leading-6 text-ink-2 md:pt-1">
        <CaseDate item={item} />
        <span aria-hidden className="md:hidden">
          {" · "}
        </span>
        <span className="text-muted md:block">
          {item.countyCode ? getRegion(item.countyCode).name : `${capitalize(COUNTRIES[item.country].noun.one)} neidentificat`}
          {item.locality && `, ${item.locality}`}
        </span>
      </p>
      <div className="min-w-0">
        <Heading className="font-display text-[1.25rem] leading-[1.4] text-pretty md:text-[1.375rem]">
          <ExternalLink href={item.primarySource.url} className="group transition-colors duration-150 hover:text-accent">
            <HeadlineText title={item.title} />
          </ExternalLink>
        </Heading>
        {children}
      </div>
      <p className="text-[0.9375rem] leading-6 text-ink-2 md:col-start-2 lg:col-start-3 lg:pt-1 lg:text-right">
        {item.primarySource.publicationName}
        {!item.referenceIsIncidentDate && (
          <span className="text-muted lg:block">
            <span aria-hidden className="lg:hidden">
              {" · "}
            </span>
            <PublishedOn date={item.primarySource.publishedOn} />
          </span>
        )}
      </p>
    </li>
  );
}

/** Headline with the external-link arrow kept on the line of its last word. */
export function HeadlineText({ title }: { title: string }) {
  const cut = title.lastIndexOf(" ") + 1;
  return (
    <>
      {title.slice(0, cut)}
      <span className="whitespace-nowrap">
        {title.slice(cut)}
        <ArrowUpRight
          aria-hidden
          strokeWidth={1.75}
          className="ml-1 inline-block size-[0.9em] -translate-y-px text-accent opacity-70 group-hover:opacity-100"
        />
      </span>
    </>
  );
}
