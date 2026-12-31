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
      <Container className="pt-7 pb-6 md:pt-14 md:pb-8">
        <p className="eyebrow">Cazuri</p>
        <h1 className="title-page mt-2.5">Toate cazurile</h1>
        <p className="mt-4 max-w-[39rem] text-[1.0625rem] leading-7 text-ink-2 md:mt-6 md:text-[1.125rem]">
          Fiecare rând este un incident. Titlul deschide articolul original.
          {meta.lastUpdated && (
            <span className="block">
              Actualizat la <time dateTime={meta.lastUpdated}>{formatRomanianDate(meta.lastUpdated)}</time>.
            </span>
          )}
        </p>

        <div className="mt-8 min-h-[60vh] md:mt-11">
          <Suspense fallback={<p className="text-[1.0625rem] text-ink-2">Se încarcă arhiva…</p>}>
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
