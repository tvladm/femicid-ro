import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import type { PublicCase } from "@/lib/data/public-case";
import { getCounty } from "@/lib/geography/counties";
import { CaseDate, PublishedOn } from "./CaseDate";
import { ExternalLink } from "./ExternalLink";

/**
 * One case in a list: when and where in the margin, the original headline as
 * the main element, the publication below. The headline opens the source.
 */
export function CaseRow({
  item,
  headingLevel: Heading,
  children,
}: {
  item: PublicCase;
  headingLevel: "h3" | "h4";
  /** Extra facts after the publication name. */
  children?: ReactNode;
}) {
  return (
    <li className="grid gap-x-8 gap-y-1.5 border-t border-line py-4 sm:grid-cols-[10.5rem_minmax(0,1fr)] sm:py-[1.125rem]">
      <p className="text-[0.875rem] leading-snug text-ink-2 sm:pt-[0.3rem]">
        <CaseDate item={item} />
        <span aria-hidden className="sm:hidden">
          {" · "}
        </span>
        <span className="text-muted sm:mt-0.5 sm:block">
          {item.countyCode ? getCounty(item.countyCode).name : "Județ neidentificat"}
          {item.locality && `, ${item.locality}`}
        </span>
      </p>
      <div className="min-w-0">
        <Heading className="font-serif text-[1.25rem] leading-[1.3] font-medium tracking-[-0.012em] text-pretty text-ink">
          <ExternalLink href={item.primarySource.url} className="group underline-offset-[0.2em] hover:underline hover:decoration-1">
            <HeadlineText title={item.title} />
          </ExternalLink>
        </Heading>
        <div className="mt-1.5 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[0.875rem] leading-snug text-muted">
          <p>
            <span className="text-ink-2">{item.primarySource.publicationName}</span>
            {!item.referenceIsIncidentDate && (
              <>
                , <PublishedOn date={item.primarySource.publishedOn} />
              </>
            )}
          </p>
          {children}
        </div>
      </div>
    </li>
  );
}

/** Headline with the external-link arrow kept on the line of its last word. */
export function HeadlineText({ title, size = 16 }: { title: string; size?: number }) {
  const cut = title.lastIndexOf(" ") + 1;
  return (
    <>
      {title.slice(0, cut)}
      <span className="whitespace-nowrap">
        {title.slice(cut)}
        <ArrowUpRight size={size} strokeWidth={1.75} aria-hidden className="ml-1 inline-block -translate-y-px text-muted group-hover:text-ink" />
      </span>
    </>
  );
}
