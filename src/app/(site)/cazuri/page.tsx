import { Suspense, type ReactNode } from "react";
import { ArchiveExplorer } from "@/components/archive/ArchiveExplorer";
import { ArchiveHeader } from "@/components/archive/ArchiveHeader";
import { Container } from "@/components/ui/Container";
import { archiveHref } from "@/lib/archive/filters";
import { pageMetadata } from "@/lib/config/page-metadata";
import { getPublishedData } from "@/lib/data/published";

export const metadata = pageMetadata({
  title: "Cazuri",
  description:
    "Arhiva cazurilor de femicid documentate în România, cu sursele publice originale. Căutare și filtrare după județ, an, lună și alte criterii.",
});

export default async function CasesPage({ searchParams }: PageProps<"/cazuri">) {
  const { meta, cases, today } = await getPublishedData();
  const { lastUpdated } = meta;

  return (
    <main>
      <Container className="min-h-[60vh] pt-5 pb-6 md:pt-14 md:pb-8">
        <Suspense
          fallback={
            <>
              <ArchiveHeader
                country="ro"
                pending={false}
                lastUpdated={lastUpdated}
                hrefs={{ ro: archiveHref({}), md: archiveHref({ country: "md" }) }}
              />
              <p className="mt-8 text-[1.0625rem] text-ink-2 md:mt-11">Se încarcă arhiva…</p>
            </>
          }
        >
          <RequestTimeArchive searchParams={searchParams}>
            <ArchiveExplorer
              cases={cases}
              lastUpdated={lastUpdated}
              coverageGaps={meta.coverageGaps}
              minDate={meta.coverageStart}
              maxDate={today}
            />
          </RequestTimeArchive>
        </Suspense>
      </Container>
    </main>
  );
}

/**
 * Reading the query string makes this subtree render per request, so the
 * server HTML already contains the filtered results (shared links, no-JS
 * readers, search engines). The fallback is part of the static shell.
 */
async function RequestTimeArchive({
  searchParams,
  children,
}: {
  searchParams: PageProps<"/cazuri">["searchParams"];
  children: ReactNode;
}) {
  await searchParams;
  return children;
}
