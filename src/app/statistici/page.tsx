import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { StatisticsExplorer } from "@/components/statistics/StatisticsExplorer";
import { Container } from "@/components/ui/Container";
import { isDemoMode } from "@/lib/config/site";
import { getPublishedData } from "@/lib/data/published";
import { formatRomanianDate } from "@/lib/formatting/dates";

export const metadata: Metadata = {
  title: "Statistici",
  description:
    "Statistici despre cazurile de femicid documentate în România: evoluție în timp, distribuție pe județe, vârsta victimelor și relația cu autorul, cu limitele datelor explicate.",
};

export default async function StatisticsPage({ searchParams }: PageProps<"/statistici">) {
  const { meta, cases, years, range, today, currentYear } = await getPublishedData();
  // Data are complete up to the last update, never beyond today.
  const cutoff = meta.lastUpdated && meta.lastUpdated < today ? meta.lastUpdated : today;

  return (
    <main>
      <Container className="pt-12 pb-20 sm:pt-16">
        <header className="max-w-[46rem]">
          <h1 className="font-serif text-[2.5rem] leading-[1.1] font-normal tracking-[-0.02em] text-ink sm:text-[3rem]">Statistici</h1>
          <p className="mt-4 text-[1.0625rem] leading-relaxed text-ink-2 sm:text-[1.125rem]">
            O privire de ansamblu asupra cazurilor documentate: cum au evoluat în timp, unde au avut loc și ce se știe despre victime și
            autori. Cifrele includ doar cazurile documentate din surse publice și nu reprezintă numărul total al femicidelor din România.
          </p>
          <p className="mt-3 text-[0.875rem] text-muted">
            Date până la <time dateTime={cutoff}>{formatRomanianDate(cutoff)}</time>
          </p>
        </header>

        <div className="mt-10 sm:mt-12">
          <Suspense fallback={<p className="text-[0.9375rem] text-ink-2">Se încarcă statisticile…</p>}>
            <RequestTime searchParams={searchParams}>
              <StatisticsExplorer
                cases={cases}
                years={years}
                range={range}
                currentYear={currentYear}
                coverageStart={meta.coverageStart}
                coverageGaps={meta.coverageGaps}
                cutoff={cutoff}
                isDemo={isDemoMode()}
              />
            </RequestTime>
          </Suspense>
        </div>
      </Container>
    </main>
  );
}

/** Renders the explorer per request so the server HTML matches the URL filters. */
async function RequestTime({ searchParams, children }: { searchParams: PageProps<"/statistici">["searchParams"]; children: ReactNode }) {
  await searchParams;
  return children;
}
