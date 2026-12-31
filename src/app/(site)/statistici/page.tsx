import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { MethodologyNote } from "@/components/cases/MethodologyNote";
import { StatisticsExplorer } from "@/components/statistics/StatisticsExplorer";
import { Container } from "@/components/ui/Container";
import { isDemoMode } from "@/lib/config/site";
import { getPublishedData } from "@/lib/data/published";

export const metadata: Metadata = {
  title: "Statistici",
  description:
    "Statistici despre cazurile de femicid documentate în România: pe luni, pe județe, vârsta victimelor și relația cu autorul, cu limitele datelor explicate.",
};

export default async function StatisticsPage({ searchParams }: PageProps<"/statistici">) {
  const { meta, cases, years, range, today, currentYear } = await getPublishedData();
  // Data are complete up to the last update, never beyond today.
  const cutoff = meta.lastUpdated && meta.lastUpdated < today ? meta.lastUpdated : today;

  return (
    <main>
      <Container className="pt-7 pb-14 md:pt-14 md:pb-[2.875rem]">
        <p className="eyebrow mb-2.5">Statistici</p>
        <Suspense
          fallback={
            <div className="min-h-[42rem]">
              <p className="sr-only">Se încarcă statisticile…</p>
            </div>
          }
        >
          <RequestTime searchParams={searchParams}>
            <StatisticsExplorer
              data={{ cases, range, coverageStart: meta.coverageStart, coverageGaps: meta.coverageGaps, cutoff }}
              years={years}
              currentYear={currentYear}
              isDemo={isDemoMode()}
            />
          </RequestTime>
        </Suspense>
      </Container>
      <MethodologyNote />
    </main>
  );
}

/** Renders the explorer per request so the server HTML matches the address. */
async function RequestTime({ searchParams, children }: { searchParams: PageProps<"/statistici">["searchParams"]; children: ReactNode }) {
  await searchParams;
  return children;
}
