import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { ArchiveExplorer } from "@/components/archive/ArchiveExplorer";
import { Container } from "@/components/ui/Container";
import { getPublishedData } from "@/lib/data/published";
import { formatRomanianDate } from "@/lib/formatting/dates";

export const metadata: Metadata = {
  title: "Cazuri",
  description:
    "Arhiva cazurilor de femicid documentate în România, cu sursele publice originale. Căutare și filtrare după județ, an, lună și alte criterii.",
};

export default async function CasesPage({ searchParams }: PageProps<"/cazuri">) {
  const { meta, cases, years, today } = await getPublishedData();

  return (
    <main>
      <Container className="pt-12 pb-20 sm:pt-16">
        <header className="max-w-[46rem]">
          <h1 className="font-serif text-[2.5rem] leading-[1.1] font-normal tracking-[-0.02em] text-ink sm:text-[3rem]">Cazuri</h1>
          <p className="mt-4 text-[1.0625rem] leading-relaxed text-ink-2 sm:text-[1.125rem]">
            Toate cazurile documentate și publicate pe platformă. Fiecare caz corespunde unui singur incident, indiferent de
            numărul de articole, iar titlurile trimit către sursele publice originale.
          </p>
          {meta.lastUpdated && (
            <p className="mt-3 text-[0.875rem] text-muted">
              Ultima actualizare: <time dateTime={meta.lastUpdated}>{formatRomanianDate(meta.lastUpdated)}</time>
            </p>
          )}
        </header>

        <div className="mt-10 sm:mt-12">
          <Suspense fallback={<p className="text-[0.9375rem] text-ink-2">Se încarcă arhiva…</p>}>
            <RequestTimeArchive searchParams={searchParams}>
              <ArchiveExplorer
                cases={cases}
                years={years}
                coverageGaps={meta.coverageGaps}
                minDate={meta.coverageStart}
                maxDate={today}
              />
            </RequestTimeArchive>
          </Suspense>
        </div>
      </Container>
    </main>
  );
}

/**
 * Reading the query string makes this subtree render per request, so the
 * server HTML already contains the filtered results (shared links, no-JS
 * readers, search engines). The rest of the page stays in the static shell.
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
