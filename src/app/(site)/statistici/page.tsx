import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { StatisticsExplorer } from "@/components/statistics/StatisticsExplorer";
import { Container } from "@/components/ui/Container";
import { isDemoMode } from "@/lib/config/site";
import { getPublishedData } from "@/lib/data/published";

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
      <Container className="pt-10 pb-8 sm:pt-14">
        <h1 className="font-display text-[2.75rem] leading-none text-ink sm:text-[3.5rem]">Statistici</h1>

        <div className="mt-6 sm:mt-8">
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
