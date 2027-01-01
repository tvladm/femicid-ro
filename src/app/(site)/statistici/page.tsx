import { Suspense, type ReactNode } from "react";
import { MethodologyNote } from "@/components/cases/MethodologyNote";
import { StatisticsExplorer } from "@/components/statistics/StatisticsExplorer";
import { Container } from "@/components/ui/Container";
import { pageMetadata } from "@/lib/config/page-metadata";
import { isDemoMode } from "@/lib/config/site";
import { getPublishedData } from "@/lib/data/published";

export const metadata = pageMetadata({
  title: "Statistici",
  description:
    "Statistici despre cazurile de femicid documentate în România: pe luni, pe județe, vârsta victimelor și relația dintre autor și victimă, cu limitele datelor explicate.",
});

export default async function StatisticsPage({ searchParams }: PageProps<"/statistici">) {
  const { meta, cases, today, currentYear, defaultPeriods } = await getPublishedData();
  // Data are complete up to the last update, never beyond today.
  const cutoff = meta.lastUpdated && meta.lastUpdated < today ? meta.lastUpdated : today;

  return (
    <main>
      <Container className="pt-5 pb-14 md:pt-14 md:pb-[2.875rem]">
        <Suspense
          fallback={
            <div className="min-h-[42rem]">
              <p className="sr-only">Se încarcă statisticile…</p>
            </div>
          }
        >
          <RequestTime searchParams={searchParams}>
            <StatisticsExplorer
              cases={cases}
              coverageStart={meta.coverageStart}
              coverageGaps={meta.coverageGaps}
              cutoff={cutoff}
              currentYear={currentYear}
              defaults={defaultPeriods}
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
